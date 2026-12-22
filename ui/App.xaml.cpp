#include "App.xaml.h"

namespace winrt::PatternStudio::implementation {

App::App() = default;

void App::OnLaunched(Microsoft::UI::Xaml::LaunchActivatedEventArgs const&) {
    main_window_ = std::make_unique<MainWindow>();
    main_window_->activate();
}

} // namespace winrt::PatternStudio::implementation
