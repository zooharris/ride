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
        // Only the chimes are cleared; a running timer keeps its reminder.
        let old = await center.pendingNotificationRequests().map(\.identifier).filter { $0.hasPrefix("chime.") }
        center.removePendingNotificationRequests(withIdentifiers: old)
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

    private static let timerNotes = ["timer"] + (1...12).map { "timer.\($0)" }

    /// Sets, moves or clears the reminders for the countdown timer: one just after it ends, then one every
    /// ten seconds for two minutes. They are the back-up: when the watch's own alarm rings, they are called off.
    func timer(endsAt end: Date?) async {
        let center = UNUserNotificationCenter.current()
        center.removePendingNotificationRequests(withIdentifiers: Self.timerNotes)
        center.removeDeliveredNotifications(withIdentifiers: Self.timerNotes)
        guard let end, end.timeIntervalSinceNow > 1 else { return }
        guard (try? await center.requestAuthorization(options: [.alert, .sound])) ?? false else { return }
        for (i, id) in Self.timerNotes.enumerated() {
            let note = UNMutableNotificationContent()
            note.title = i == 0 ? "Timer done" : "Timer done, still waiting"
            note.body = "Tap to open Grand Tour and stop it."
            note.sound = .default
            // Three seconds after the end, so the watch's alarm can start first and call these off.
            let wait = end.timeIntervalSinceNow + 3 + Double(i) * 10
            guard wait > 1 else { continue }
            try? await center.add(UNNotificationRequest(identifier: id, content: note, trigger: UNTimeIntervalNotificationTrigger(timeInterval: wait, repeats: false)))
        }
    }

    /// The watch's alarm is ringing, or the app is ringing itself: the follow-up reminders are not needed.
    func quietTimerFollowUps() {
        let center = UNUserNotificationCenter.current()
        center.removePendingNotificationRequests(withIdentifiers: Self.timerNotes)
        center.removeDeliveredNotifications(withIdentifiers: Self.timerNotes)
    }

    /// The timer's finish: a firm double tap, three times.
    func ring() {
        striking?.cancel()
        striking = Task {
            for i in 0..<3 {
                if i > 0 { try? await Task.sleep(for: .milliseconds(900)) }
                if Task.isCancelled { return }
                WKInterfaceDevice.current().play(.notification)
            }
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
        // In the app the timer rings by itself, so its reminders stay quiet here.
        let timer = notification.request.identifier.hasPrefix("timer")
        completionHandler([])
        Task { @MainActor in if !timer { self.strike(count) } }
    }
}
