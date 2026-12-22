#pragma once

#include <winrt/base.h>

#include <cstdint>
#include <filesystem>
#include <optional>

namespace winrt::PatternStudio::implementation {

struct ProjectFileStamp {
    std::uint64_t id{}, modified{}, size{};
    std::uint32_t volume{};
    bool operator==(ProjectFileStamp const&) const = default;
};

struct ProjectFile {
    std::filesystem::path path;
    ProjectFileStamp stamp;
};

struct OpenedProject {
    hstring text;
    ProjectFileStamp stamp;
};

[[nodiscard]] OpenedProject read_project(std::filesystem::path const& path);
// No stamp is returned when the original file has been changed or removed.
[[nodiscard]] std::optional<ProjectFileStamp> write_project(std::filesystem::path const& path,
    hstring const& text, std::optional<ProjectFileStamp> expected);

} // namespace winrt::PatternStudio::implementation
