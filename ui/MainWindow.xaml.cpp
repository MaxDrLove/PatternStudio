#include "MainWindow.xaml.h"

#include <windows.h>
#include <appmodel.h>
#include <shobjidl.h>
#include <microsoft.ui.xaml.window.h>
#include <winrt/Microsoft.UI.Interop.h>
#include <winrt/Microsoft.UI.Windowing.h>
#include <winrt/Microsoft.UI.Dispatching.h>
#include <winrt/Windows.Data.Json.h>
#include <winrt/Windows.Foundation.h>
#include <winrt/Windows.Foundation.Collections.h>
#include <winrt/Windows.Storage.h>

#include <map>
#include <memory>
#include <utility>

namespace winrt::PatternStudio::implementation {
namespace {

using namespace Microsoft::UI::Xaml;
using namespace Microsoft::UI::Xaml::Controls;
using namespace Microsoft::Web::WebView2::Core;
using namespace Windows::Data::Json;

constexpr auto studio_url = L"https://patternstudio.invalid/index.html";

[[nodiscard]] bool packaged() {
    UINT32 length{};
    const auto result = GetCurrentPackageFullName(&length, nullptr);
    if (result == APPMODEL_ERROR_NO_PACKAGE) return false;
    check_hresult(HRESULT_FROM_WIN32(result == ERROR_INSUFFICIENT_BUFFER ? ERROR_SUCCESS : result));
    return true;
}

[[nodiscard]] HWND window_handle(Window const& window) {
    HWND handle{};
    check_hresult(window.as<IWindowNative>()->get_WindowHandle(&handle));
    return handle;
}

} // namespace

MainWindow::MainWindow() : window_(Window()), root_(Grid()) {
    window_.Title(L"PatternStudio");
    window_.Content(root_);
    const auto id = Microsoft::UI::GetWindowIdFromWindow(window_handle(window_));
    Microsoft::UI::Windowing::AppWindow::GetFromWindowId(id).Closing([this](auto const&, auto const& args) {
        if (allow_close_) return;
        if (file_busy_) {
            args.Cancel(true);
            return;
        }
        if (!dirty()) return;
        args.Cancel(true);
        if (!close_prompt_active_) {
            close_prompt_active_ = true;
            confirm_close();
        }
    });
    open_studio();
}

void MainWindow::activate() {
    window_.Activate();
    ShowWindow(window_handle(window_), SW_SHOWMAXIMIZED);
}

hstring MainWindow::label(std::string_view key) const {
    const auto source = to_hstring(key);
    if (!locale_resource_) return source;
    static std::map<int, JsonObject> catalogs;
    auto found = catalogs.find(locale_resource_);
    if (found == catalogs.end()) {
        const auto resource = FindResourceW(nullptr, MAKEINTRESOURCEW(locale_resource_), RT_RCDATA);
        if (!resource) throw_last_error();
        const auto handle = LoadResource(nullptr, resource);
        if (!handle) throw_last_error();
        const auto bytes = static_cast<const char*>(LockResource(handle));
        if (!bytes) throw_hresult(E_FAIL);
        found = catalogs.emplace(locale_resource_,
            JsonObject::Parse(to_hstring(std::string_view(bytes, SizeofResource(nullptr, resource))))).first;
    }
    return found->second.GetNamedString(source, source);
}

void MainWindow::report(std::wstring_view field, hstring const& details) const {
    if (!studio_) return;
    JsonObject response;
    response.SetNamedValue(field, JsonValue::CreateStringValue(details));
    studio_.CoreWebView2().PostWebMessageAsJson(response.Stringify());
}

void MainWindow::refresh_title() {
    hstring title = current_file_ ? hstring{current_file_->path.filename().native()} + L" - PatternStudio"
                                  : hstring{L"PatternStudio"};
    if (dirty()) title = L"* " + title;
    if (window_.Title() != title) window_.Title(title);
}

void MainWindow::show_failure(hstring const& message) {
    if (studio_) {
        studio_.Close();
        studio_ = nullptr;
    }
    root_.Children().Clear();
    TextBlock error;
    error.Text(message);
    error.TextWrapping(TextWrapping::Wrap);
    error.FontSize(18);
    error.Margin(Thickness{32});
    error.VerticalAlignment(VerticalAlignment::Center);
    root_.Children().Append(error);
}

fire_and_forget MainWindow::open_studio() {
    try {
        studio_ = WebView2();
        root_.Children().Append(studio_);
        if (packaged()) {
            const auto cache = Windows::Storage::ApplicationData::Current().LocalCacheFolder().Path();
            const auto environment = co_await CoreWebView2Environment::CreateWithOptionsAsync(L"", cache + L"\\WebView2", nullptr);
            co_await studio_.EnsureCoreWebView2Async(environment);
        } else {
            co_await studio_.EnsureCoreWebView2Async();
        }
        const auto core = studio_.CoreWebView2();
        std::wstring executable(32768, L'\0');
        const auto length = GetModuleFileNameW(nullptr, executable.data(), static_cast<DWORD>(executable.size()));
        if (!length || length >= executable.size()) throw hresult_error(E_FAIL, label("Invalid installation path"));
        executable.resize(length);
        const auto folder = std::filesystem::path(executable).parent_path() / L"studio";
        core.SetVirtualHostNameToFolderMapping(L"patternstudio.invalid", folder.native(), CoreWebView2HostResourceAccessKind::DenyCors);
        core.Settings().AreDevToolsEnabled(false);
        core.Settings().AreDefaultContextMenusEnabled(false);
        core.NavigationStarting([](auto const&, auto const& args) { args.Cancel(args.Uri() != studio_url); });
        core.NewWindowRequested([](auto const&, auto const& args) { args.Handled(true); });
        core.NavigationCompleted([this](auto const&, auto const& args) {
            if (!args.IsSuccess()) show_failure(label("Could not load the local studio."));
        });
        core.WebMessageReceived([this](auto const& source, auto const& args) {
            try { receive(source, args); }
            catch (const hresult_error& error) { report(L"error", error.message()); }
        });
        core.Navigate(studio_url);
    } catch (const hresult_error& error) {
        show_failure(L"WebView2: " + error.message());
    }
}

void MainWindow::receive(CoreWebView2 const& source, CoreWebView2WebMessageReceivedEventArgs const& args) {
    if (args.Source() != studio_url) return;
    const auto payload = args.TryGetWebMessageAsString();
    const std::wstring_view message{payload};
    if (message == L"ready") {
        if (opening_file_) {
            opening_file_.reset();
            file_busy_ = false;
        }
        if (std::exchange(pending_close_save_, false)) close_prompt_active_ = false;
        studio_dirty_ = false;
        ++edit_generation_;
        refresh_title();
        source.PostWebMessageAsString(applied_.empty() ? hstring{L"new-project"} : L"project:" + applied_);
    } else if (message.starts_with(L"locale:")) {
        const auto locale = message.substr(7);
        locale_resource_ = locale == L"fr-FR" ? 102 : locale == L"es-ES" ? 104 : locale == L"de-DE" ? 105 : 0;
    } else if (message.starts_with(L"initial-project:") && applied_.empty()) {
        applied_ = saved_ = hstring{message.substr(16)};
    } else if (message == L"studio-dirty") {
        const bool changed = !studio_dirty_;
        studio_dirty_ = true;
        ++edit_generation_;
        if (changed) refresh_title();
    } else if (message == L"open-project") {
        if (file_busy_ || close_prompt_active_ || !root_.DispatcherQueue().TryEnqueue([this] { open_project(); })) {
            source.PostWebMessageAsString(L"open-finished");
            report(L"error", label("Could not start the file operation."));
        }
    } else if (message.starts_with(L"save-project:") || message.starts_with(L"save-project-as:")) {
        const auto mode = message.starts_with(L"save-project-as:") ? SaveMode::copy : SaveMode::current;
        if (file_busy_ || close_prompt_active_ || !root_.DispatcherQueue().TryEnqueue(
                [this, mode, text = hstring{message.substr(message.find(L':') + 1)}, generation = edit_generation_] {
                    save_project(mode, text, generation);
                })) {
            source.PostWebMessageAsString(L"save-finished");
            report(L"error", label("Could not start the file operation."));
        }
    } else if (message.starts_with(L"opened-document:") && opening_file_) {
        applied_ = saved_ = hstring{message.substr(16)};
        studio_dirty_ = file_busy_ = false;
        current_file_ = std::exchange(opening_file_, std::nullopt);
        refresh_title();
        report(L"notice", label("Opened") + L": " + hstring{current_file_->path.filename().native()});
    } else if (message == L"open-rejected" && opening_file_) {
        opening_file_.reset();
        file_busy_ = false;
    } else if (message == L"discard-changes") {
        if (studio_dirty_ && !file_busy_) {
            studio_dirty_ = false;
            source.Navigate(studio_url);
        } else if (!file_busy_) report(L"notice", label("There are no unapplied changes to discard."));
    } else if (message == L"print-pattern") {
        try { source.ShowPrintUI(CoreWebView2PrintDialogKind::System); }
        catch (const hresult_error& error) {
            report(L"printError", label("Could not open Windows printing.") + L" " + error.message());
        }
    } else if (message == L"close-save-rejected") {
        pending_close_save_ = close_prompt_active_ = false;
    } else if (message.starts_with(L"close-save:") && pending_close_save_) {
        pending_close_save_ = false;
        if (!root_.DispatcherQueue().TryEnqueue(
                [this, text = hstring{message.substr(11)}, generation = edit_generation_] {
                    save_project(SaveMode::close, text, generation);
                })) {
            close_prompt_active_ = false;
            report(L"error", label("Could not start the file operation."));
        }
    } else if (message.starts_with(L"{")) {
        applied_ = payload;
        studio_dirty_ = false;
        ++edit_generation_;
        ++apply_generation_;
        refresh_title();
    }
}

std::optional<std::filesystem::path> MainWindow::file_path(bool open, bool copy) {
    com_ptr<::IFileDialog> dialog;
    check_hresult(CoCreateInstance(open ? CLSID_FileOpenDialog : CLSID_FileSaveDialog,
        nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(dialog.put())));
    FILEOPENDIALOGOPTIONS flags{};
    check_hresult(dialog->GetOptions(&flags));
    check_hresult(dialog->SetOptions(flags | FOS_FORCEFILESYSTEM | FOS_STRICTFILETYPES |
        FOS_NOCHANGEDIR | FOS_DONTADDTORECENT | (open ? FOS_FILEMUSTEXIST : FOS_OVERWRITEPROMPT)));
    const COMDLG_FILTERSPEC filter{L"PatternStudio (*.patproj)", L"*.patproj"};
    check_hresult(dialog->SetTitle(label(open ? "Open project" : copy ? "Save project as" : "Save project").c_str()));
    check_hresult(dialog->SetFileTypes(1, &filter));
    check_hresult(dialog->SetDefaultExtension(L"patproj"));
    if (!open) check_hresult(dialog->SetFileName(current_file_ ? current_file_->path.filename().c_str() : L"PatternStudio.patproj"));
    const auto result = dialog->Show(window_handle(window_));
    if (result == HRESULT_FROM_WIN32(ERROR_CANCELLED)) return std::nullopt;
    check_hresult(result);
    com_ptr<IShellItem> item;
    check_hresult(dialog->GetResult(item.put()));
    PWSTR raw{};
    check_hresult(item->GetDisplayName(SIGDN_FILESYSPATH, &raw));
    const std::unique_ptr<wchar_t, decltype(&CoTaskMemFree)> path(raw, CoTaskMemFree);
    return std::filesystem::path(path.get());
}

fire_and_forget MainWindow::open_project() {
    if (file_busy_ || close_prompt_active_) {
        studio_.CoreWebView2().PostWebMessageAsString(L"open-finished");
        report(L"error", label("Could not start the file operation."));
        co_return;
    }
    file_busy_ = true;
    hstring error;
    try {
        const auto path = file_path(true);
        if (path && (!dirty() || MessageBoxW(window_handle(window_),
                label("Opening another project will discard unsaved changes. Continue?").c_str(),
                label("Unsaved changes").c_str(), MB_YESNO | MB_ICONWARNING | MB_DEFBUTTON2) == IDYES)) {
            const auto generation = edit_generation_;
            apartment_context ui;
            co_await resume_background();
            OpenedProject document;
            try { document = read_project(*path); }
            catch (const hresult_error& failure) { error = failure.message(); }
            co_await ui;
            if (error.empty() && generation == edit_generation_) {
                opening_file_ = ProjectFile{*path, document.stamp};
                studio_.CoreWebView2().PostWebMessageAsString(L"open-document:" + document.text);
                co_return;
            }
            if (error.empty()) error = label("Project changed since the request");
        }
    } catch (const hresult_error& failure) { error = failure.message(); }
    opening_file_.reset();
    file_busy_ = false;
    studio_.CoreWebView2().PostWebMessageAsString(L"open-finished");
    if (!error.empty()) report(L"error", label("Open project") + L": " + error);
}

fire_and_forget MainWindow::save_project(SaveMode mode, hstring document, std::uint64_t generation) {
    if (file_busy_) {
        studio_.CoreWebView2().PostWebMessageAsString(L"save-finished");
        if (mode == SaveMode::close) close_prompt_active_ = false;
        report(L"error", label("Could not start the file operation."));
        co_return;
    }
    file_busy_ = true;
    hstring error;
    try {
        if (document.empty() || generation != edit_generation_)
            throw hresult_error(E_FAIL, label("Project changed since the request"));
        const auto apply_generation = apply_generation_;
        const bool reuse = current_file_ && mode != SaveMode::copy;
        const auto path = reuse ? std::optional{current_file_->path} : file_path(false, mode == SaveMode::copy);
        if (path) {
            const auto expected = reuse ? std::optional{current_file_->stamp} : std::nullopt;
            apartment_context ui;
            co_await resume_background();
            std::optional<ProjectFileStamp> written;
            try { written = write_project(*path, document, expected); }
            catch (const hresult_error& failure) { error = failure.message(); }
            co_await ui;
            if (error.empty() && !written)
                error = label("The project file changed outside PatternStudio. Use Save project as to keep your work.");
            if (written) {
                saved_ = document;
                current_file_ = ProjectFile{*path, *written};
                if (apply_generation == apply_generation_) applied_ = document;
                if (generation == edit_generation_) studio_dirty_ = false;
                refresh_title();
                report(L"notice", label("Saved") + L": " + hstring{path->filename().native()});
                if (mode == SaveMode::close && !dirty()) {
                    file_busy_ = close_prompt_active_ = false;
                    allow_close_ = true;
                    window_.Close();
                    co_return;
                }
            }
        }
    } catch (const hresult_error& failure) { error = failure.message(); }
    file_busy_ = close_prompt_active_ = false;
    studio_.CoreWebView2().PostWebMessageAsString(L"save-finished");
    if (!error.empty()) report(L"error", label("Save project") + L": " + error);
}

fire_and_forget MainWindow::confirm_close() {
    try {
        ContentDialog dialog;
        dialog.XamlRoot(root_.XamlRoot());
        dialog.Title(box_value(label("Unsaved changes")));
        dialog.Content(box_value(label("Save changes before closing?")));
        dialog.PrimaryButtonText(label("Save and close"));
        dialog.SecondaryButtonText(label("Discard changes"));
        dialog.CloseButtonText(label("Cancel"));
        const auto result = co_await dialog.ShowAsync();
        if (result == ContentDialogResult::Primary) {
            if (studio_dirty_) {
                pending_close_save_ = true;
                studio_.CoreWebView2().PostWebMessageAsString(L"prepare-close-save");
            } else save_project(SaveMode::close, applied_, edit_generation_);
            co_return;
        }
        if (result == ContentDialogResult::Secondary) {
            close_prompt_active_ = false;
            allow_close_ = true;
            window_.Close();
            co_return;
        }
    } catch (const hresult_error& error) {
        pending_close_save_ = false;
        report(L"error", error.message());
    }
    close_prompt_active_ = false;
}

} // namespace winrt::PatternStudio::implementation
