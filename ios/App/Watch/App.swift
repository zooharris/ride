import SwiftUI
import WatchKit
import HealthKit

@main
struct CockpitWatchApp: App {
    @WKApplicationDelegateAdaptor(WatchDelegate.self) var delegate
    @ObservedObject private var model = RideModel.shared

    var body: some Scene {
        WindowGroup {
            RootView().environmentObject(model)
        }
    }
}

final class WatchDelegate: NSObject, WKApplicationDelegate {
    func applicationDidFinishLaunching() {
        // The pictures mode (Pictures.swift) starts no link to the phone.
        if Pictures.request != nil { return }
        PhoneLink.shared.start()
    }

    /// Cockpit on the iPhone started a ride and opened this app for it (Apple's way for a workout app).
    func handle(_ workoutConfiguration: HKWorkoutConfiguration) {
        Task { @MainActor in RideModel.shared.openedByPhone() }
    }
}
