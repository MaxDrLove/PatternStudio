#pragma once

#include "MainWindow.xaml.h"

#include <winrt/Microsoft.UI.Xaml.h>

#include <memory>

namespace winrt::PatternStudio::implementation {

struct App : Microsoft::UI::Xaml::ApplicationT<App> {
    App();
    void OnLaunched(Microsoft::UI::Xaml::LaunchActivatedEventArgs const& args);

private:
    std::unique_ptr<MainWindow> main_window_;
};

} // namespace winrt::PatternStudio::implementation
