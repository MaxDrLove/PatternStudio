#pragma once

#include "ProjectFile.h"

#include <winrt/Microsoft.UI.Xaml.Controls.h>
#include <winrt/Microsoft.UI.Xaml.h>
#include <winrt/Microsoft.Web.WebView2.Core.h>

#include <cstdint>
#include <filesystem>
#include <optional>
#include <string_view>

namespace winrt::PatternStudio::implementation {

class MainWindow {
public:
    MainWindow();
    void activate();

private:
    enum class SaveMode { current, copy, close };
    winrt::fire_and_forget open_studio();
    winrt::fire_and_forget open_project();
    winrt::fire_and_forget save_project(SaveMode mode, hstring document, std::uint64_t generation);
    winrt::fire_and_forget confirm_close();
    void receive(Microsoft::Web::WebView2::Core::CoreWebView2 const& source,
        Microsoft::Web::WebView2::Core::CoreWebView2WebMessageReceivedEventArgs const& args);
    [[nodiscard]] std::optional<std::filesystem::path> file_path(bool open, bool copy = false);
    [[nodiscard]] hstring label(std::string_view key) const;
    [[nodiscard]] bool dirty() const { return studio_dirty_ || applied_ != saved_; }
    void report(std::wstring_view field, hstring const& details) const;
    void refresh_title();
    void show_failure(hstring const& message);

    Microsoft::UI::Xaml::Window window_{nullptr};
    Microsoft::UI::Xaml::Controls::Grid root_{nullptr};
    Microsoft::UI::Xaml::Controls::WebView2 studio_{nullptr};
    hstring applied_, saved_;
    std::optional<ProjectFile> current_file_, opening_file_;
    std::uint64_t edit_generation_{}, apply_generation_{};
    int locale_resource_{};
    bool studio_dirty_{};
    bool close_prompt_active_{};
    bool pending_close_save_{};
    bool allow_close_{};
    bool file_busy_{};
};

} // namespace winrt::PatternStudio::implementation
