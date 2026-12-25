import Foundation
import Observation
import WatchKit

/// Rings the wrist when the countdown timer ends, and keeps ringing until it is stopped.
/// It uses the watch's alarm session, the one way an app can keep tapping while it is not on screen.
/// Apple ends the ringing by itself after 30 minutes. With Grand Tour in the background, Apple shows
/// its own alert with Open and Stop.
@MainActor
@Observable
final class TimerAlarm: NSObject, WKExtendedRuntimeSessionDelegate {
    static let shared = TimerAlarm()

    /// The time is up and the wrist is being tapped.
    private(set) var ringing = false
    /// An alarm is booked or ringing, so nothing else needs to announce the timer's end.
    var armed: Bool { session != nil }
    /// Called when the ringing is stopped from outside the app's own buttons (Apple's alert, or its 30-minute limit).
    @ObservationIgnored var stopped: (() -> Void)?
    /// Called when the watch's alarm has begun to ring.
    @ObservationIgnored var began: (() -> Void)?
    /// What the watch last said about the alarm, shown on the timer screen so a fault can be reported.
    private(set) var note = "not booked"
    @ObservationIgnored private var session: WKExtendedRuntimeSession?

    /// Books the alarm for the moment the timer ends, replacing any earlier one. Nil clears it.
    func book(for end: Date?) {
        let old = session
        session = nil
        ringing = false
        old?.invalidate()
        guard let end, end.timeIntervalSinceNow > 1 else { note = "not booked"; return }
        let next = WKExtendedRuntimeSession()
        next.delegate = self
        session = next
        note = "asked"
        next.start(at: end)
        if note == "asked" { note = "booked, state \(next.state.rawValue)" }
    }

    /// The watch hands back a booked alarm when it has had to start the app again.
    func adopt(_ returned: WKExtendedRuntimeSession) {
        returned.delegate = self
        session = returned
        note = "handed back, state \(returned.state.rawValue)"
        if returned.state == .running { Self.ring(returned); ringing = true; began?() }
    }

    /// Steady for twenty seconds, then closer together.
    private nonisolated static func ring(_ session: WKExtendedRuntimeSession) {
        let began = Date()
        session.notifyUser(hapticType: .notification) { next in
            next.pointee = .notification
            return Date().timeIntervalSince(began) < 20 ? 2.2 : 1.2
        }
    }

    nonisolated func extendedRuntimeSessionDidStart(_ extendedRuntimeSession: WKExtendedRuntimeSession) {
        Self.ring(extendedRuntimeSession)
        Task { @MainActor in self.ringing = true; self.note = "ringing"; self.began?() }
    }

    nonisolated func extendedRuntimeSessionWillExpire(_ extendedRuntimeSession: WKExtendedRuntimeSession) {
        Task { @MainActor in self.note = "about to expire" }
    }

    nonisolated func extendedRuntimeSession(_ extendedRuntimeSession: WKExtendedRuntimeSession,
                                            didInvalidateWith reason: WKExtendedRuntimeSessionInvalidationReason, error: Error?) {
        let ended = ObjectIdentifier(extendedRuntimeSession)
        let e = error as NSError?
        let why = "ended, reason \(reason.rawValue)" + (e.map { ": \($0.domain) \($0.code) \($0.localizedDescription)" } ?? "")
        Task { @MainActor in
            self.note = String(why.prefix(200))
            // Only the alarm in hand counts; one replaced by a newer booking ends quietly.
            guard let current = self.session, ObjectIdentifier(current) == ended else { return }
            let wasRinging = self.ringing
            self.session = nil
            self.ringing = false
            if wasRinging { self.stopped?() }
        }
    }
}

/// Lets the watch return a booked alarm to the app.
final class AppDelegate: NSObject, WKApplicationDelegate {
    func handle(_ extendedRuntimeSession: WKExtendedRuntimeSession) {
        // Straight away, on the main thread it is called on, so the alarm has its owner before it starts.
        MainActor.assumeIsolated { TimerAlarm.shared.adopt(extendedRuntimeSession) }
    }
}
