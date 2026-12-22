#include "ProjectFile.h"

#include <windows.h>

#include <atomic>
#include <string>
#include <string_view>

namespace winrt::PatternStudio::implementation {
namespace {

constexpr std::int64_t max_project_bytes = 128 * 1024 * 1024;

struct FileHandle {
    HANDLE value;
    ~FileHandle() { if (value != INVALID_HANDLE_VALUE) CloseHandle(value); }
    void close() {
        const auto opened = value;
        value = INVALID_HANDLE_VALUE;
        check_bool(CloseHandle(opened));
    }
};

constexpr std::uint64_t combine(DWORD high, DWORD low) {
    return (static_cast<std::uint64_t>(high) << 32) | low;
}

ProjectFileStamp stamp(HANDLE file) {
    BY_HANDLE_FILE_INFORMATION info{};
    check_bool(GetFileInformationByHandle(file, &info));
    return {combine(info.nFileIndexHigh, info.nFileIndexLow),
        combine(info.ftLastWriteTime.dwHighDateTime, info.ftLastWriteTime.dwLowDateTime),
        combine(info.nFileSizeHigh, info.nFileSizeLow), info.dwVolumeSerialNumber};
}

std::optional<ProjectFileStamp> current_stamp(std::filesystem::path const& path) {
    const FileHandle file{CreateFileW(path.c_str(), FILE_READ_ATTRIBUTES,
        FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, nullptr, OPEN_EXISTING, 0, nullptr)};
    if (file.value != INVALID_HANDLE_VALUE) return stamp(file.value);
    const auto error = GetLastError();
    if (error == ERROR_FILE_NOT_FOUND || error == ERROR_PATH_NOT_FOUND) return std::nullopt;
    throw_hresult(HRESULT_FROM_WIN32(error));
}

} // namespace

OpenedProject read_project(std::filesystem::path const& path) {
    const FileHandle input{CreateFileW(path.c_str(), GENERIC_READ, FILE_SHARE_READ, nullptr,
        OPEN_EXISTING, FILE_FLAG_SEQUENTIAL_SCAN, nullptr)};
    if (input.value == INVALID_HANDLE_VALUE) throw_last_error();
    const auto original = stamp(input.value);
    if (!original.size || original.size > max_project_bytes) throw_hresult(HRESULT_FROM_WIN32(ERROR_BAD_LENGTH));
    std::string bytes(static_cast<std::size_t>(original.size), '\0');
    DWORD read{};
    check_bool(ReadFile(input.value, bytes.data(), static_cast<DWORD>(bytes.size()), &read, nullptr));
    if (read != bytes.size()) throw_hresult(HRESULT_FROM_WIN32(ERROR_HANDLE_EOF));
    std::string_view utf8{bytes};
    if (utf8.starts_with("\xEF\xBB\xBF")) utf8.remove_prefix(3);
    if (utf8.empty()) throw_hresult(HRESULT_FROM_WIN32(ERROR_BAD_LENGTH));
    const auto count = MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, utf8.data(), static_cast<int>(utf8.size()), nullptr, 0);
    if (!count) throw_last_error();
    std::wstring text(static_cast<std::size_t>(count), L'\0');
    if (!MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, utf8.data(), static_cast<int>(utf8.size()), text.data(), count))
        throw_last_error();
    return {hstring{text}, original};
}

std::optional<ProjectFileStamp> write_project(std::filesystem::path const& path,
    hstring const& text, std::optional<ProjectFileStamp> expected) {
    auto bytes = to_string(text);
    bytes.push_back('\n');
    if (bytes.size() > static_cast<std::size_t>(max_project_bytes)) throw_hresult(HRESULT_FROM_WIN32(ERROR_BAD_LENGTH));
    static std::atomic_uint64_t sequence{};
    auto temp = path;
    temp += L".tmp." + std::to_wstring(GetCurrentProcessId()) + L"." + std::to_wstring(sequence.fetch_add(1));
    bool created{};
    try {
        FileHandle output{CreateFileW(temp.c_str(), GENERIC_WRITE, 0, nullptr, CREATE_NEW, FILE_ATTRIBUTE_NORMAL, nullptr)};
        if (output.value == INVALID_HANDLE_VALUE) throw_last_error();
        created = true;
        DWORD written{};
        check_bool(WriteFile(output.value, bytes.data(), static_cast<DWORD>(bytes.size()), &written, nullptr));
        if (written != bytes.size()) throw_hresult(HRESULT_FROM_WIN32(ERROR_WRITE_FAULT));
        check_bool(FlushFileBuffers(output.value));
        output.close();
        const auto written_stamp = current_stamp(temp);
        if (!written_stamp) throw_hresult(HRESULT_FROM_WIN32(ERROR_FILE_NOT_FOUND));
        if (expected && current_stamp(path) != expected) {
            check_bool(DeleteFileW(temp.c_str()));
            return std::nullopt;
        }
        check_bool(MoveFileExW(temp.c_str(), path.c_str(), MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH));
        return written_stamp;
    } catch (const hresult_error& error) {
        if (created && !DeleteFileW(temp.c_str()))
            throw hresult_error(error.code(), error.message() + L" (" + hstring{temp.native()} + L")");
        throw;
    }
}

} // namespace winrt::PatternStudio::implementation
