import Foundation
import Observation
import UserNotifications
import WatchKit

/// Taps the wrist on the hour. While Grand Tour is the app in front, Apple hands the reminder to us
/// instead of showing it, and we answer with taps. If Apple's face has come back, the reminder shows
/// instead, and touching it reopens Grand Tour.
@MainActor
@Observable
final class ChimeService: NSObject, UNUserNotificationCenterDelegate {
    var chime: Chime { didSet { save() } }
    var firstHour: Int { didSet { save() } }
    var lastHour: Int { didSet { save() } }
    private(set) var blocked = false
    @ObservationIgnored private var striking: Task<Void, Never>?
    @ObservationIgnored private var ready = false

    override init() {
        let d = UserDefaults.standard
        chime = Chime(rawValue: d.string(forKey: "chime") ?? "") ?? .halves
        firstHour = d.object(forKey: "chimeFirst") as? Int ?? 7
        lastHour = d.object(forKey: "chimeLast") as? Int ?? 22
        super.init()
        ready = true
        UNUserNotificationCenter.current().delegate = self
    }

    private func save() {
        guard ready else { return }
        let d = UserDefaults.standard
        d.set(chime.rawValue, forKey: "chime")
        d.set(firstHour, forKey: "chimeFirst")
        d.set(lastHour, forKey: "chimeLast")
        Task { await schedule() }
    }

    func schedule() async {
        let center = UNUserNotificationCenter.current()
        center.removeAllPendingNotificationRequests()
        guard chime != .off else { blocked = false; return }
        let allowed = (try? await center.requestAuthorization(options: [.alert, .sound])) ?? false
        blocked = !allowed
        guard allowed else { return }
        for time in chime.times(from: firstHour, through: lastHour) {
            let h = time.hour ?? 0, m = time.minute ?? 0
            let note = UNMutableNotificationContent()
            note.title = String(format: "%d:%02d", h % 12 == 0 ? 12 : h % 12, m)
            note.body = "Tap to bring back Grand Tour."
            note.sound = .default
            let trigger = UNCalendarNotificationTrigger(dateMatching: time, repeats: true)
            try? await center.add(UNNotificationRequest(identifier: "chime.\(h).\(m)", content: note, trigger: trigger))
        }
    }

    /// Strikes now, so the feel can be tried from the settings.
    func strike(_ count: Int) {
        striking?.cancel()
        striking = Task {
            for i in 0..<count {
                if i > 0 { try? await Task.sleep(for: .milliseconds(620)) }
                if Task.isCancelled { return }
                WKInterfaceDevice.current().play(.start)
            }
        }
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                            withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        let t = Calendar.current.dateComponents([.hour, .minute], from: notification.date)
        let count = Chime.taps(hour: t.hour ?? 0, minute: t.minute ?? 0)
        completionHandler([])
        Task { @MainActor in self.strike(count) }
    }
}
