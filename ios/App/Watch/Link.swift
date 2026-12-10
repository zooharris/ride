import Foundation
import WatchConnectivity

/*
 The watch's side of the phone-to-watch link (Apple's Watch Connectivity). Frames come from Cockpit on the iPhone (the
 quick way while both can be reached, else as the latest "application context"); commands and the watch's heart rate go
 back. A command the phone cannot take at once (pause, resume, lap, end) is also queued the sure way, which Apple
 delivers when it can; the phone acts on each command once (src/watch/link.ts).
 */
final class PhoneLink: NSObject, WCSessionDelegate {
    static let shared = PhoneLink()

    var onFrame: ((Frame) -> Void)?
    var onReach: ((Bool) -> Void)?

    private var started = false

    func start() {
        guard WCSession.isSupported(), !started else { return }
        started = true
        let s = WCSession.default
        s.delegate = self
        s.activate()
    }

    private var active: Bool { WCSession.isSupported() && WCSession.default.activationState == .activated }
    var reachable: Bool { active && WCSession.default.isReachable }

    /// A button pressed on the watch. With `queueIfAway`, a command the phone cannot be reached for now is delivered later.
    func command(_ c: String, queueIfAway: Bool) {
        guard active else { return }
        let s = WCSession.default
        let msg: [String: Any] = ["c": c, "id": UUID().uuidString, "t": Date().timeIntervalSince1970 * 1000]
        if s.isReachable {
            s.sendMessage(msg, replyHandler: nil) { _ in if queueIfAway { s.transferUserInfo(msg) } }
        } else if queueIfAway {
            s.transferUserInfo(msg)
        }
    }

    /// The watch's heart rate, offered to the phone. Never queued: an old heart rate is of no use.
    func heart(_ bpm: Double) {
        guard reachable else { return }
        WCSession.default.sendMessage(["hr": bpm, "t": Date().timeIntervalSince1970 * 1000], replyHandler: nil, errorHandler: nil)
    }

    /// For the button check: does Cockpit on the iPhone answer?
    func ping(_ done: @escaping (Bool) -> Void) {
        guard reachable else { done(false); return }
        WCSession.default.sendMessage(["c": "ping", "id": UUID().uuidString], replyHandler: { _ in done(true) }, errorHandler: { _ in done(false) })
    }

    private func read(_ m: [String: Any]) {
        if let text = m["f"] as? String, let f = Frame.read(text) { onFrame?(f) }
    }

    // MARK: WCSessionDelegate

    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        read(session.receivedApplicationContext)
        onReach?(session.isReachable)
    }
    func sessionReachabilityDidChange(_ session: WCSession) { onReach?(session.isReachable) }
    func session(_ session: WCSession, didReceiveMessage message: [String: Any]) { read(message) }
    func session(_ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) {
        read(message)
        replyHandler([:])
    }
    func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) { read(applicationContext) }
}
