import Foundation
import WatchConnectivity
#if os(watchOS)
import WatchKit
#endif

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
    var onMusic: ((Frame.Music) -> Void)?
    var onRoute: ((String, [[Double]], [[Double]]) -> Void)?
    var onRoads: ((RoadSet) -> Void)?
    var onCards: ((ReadyCards) -> Void)?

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

    /// What came back for a button: whether it reached Cockpit on the phone, whether Cockpit could act on it there
    /// (it has not been closed), how long the round trip took, and whether its screens are awake.
    struct Reply { var reached: Bool; var ok: Bool; var ms: Int; var awake = true }

    /// A button pressed on the watch. With `queueIfAway`, a command the phone cannot be reached for now is delivered later.
    func command(_ c: String, queueIfAway: Bool, done: @escaping (Reply) -> Void) {
        guard active else { done(Reply(reached: false, ok: false, ms: 0)); return }
        let s = WCSession.default
        let sent = Date()
        let msg: [String: Any] = ["c": c, "id": UUID().uuidString, "t": sent.timeIntervalSince1970 * 1000]
        let ms = { Int(Date().timeIntervalSince(sent) * 1000) }
        if s.isReachable {
            s.sendMessage(msg, replyHandler: { r in
                DispatchQueue.main.async { done(Reply(reached: true, ok: (r["ok"] as? Bool) ?? true, ms: ms(), awake: (r["awake"] as? Bool) ?? true)) }
            }, errorHandler: { _ in
                if queueIfAway { s.transferUserInfo(msg) }
                DispatchQueue.main.async { done(Reply(reached: false, ok: false, ms: ms())) }
            })
        } else {
            if queueIfAway { s.transferUserInfo(msg) }
            done(Reply(reached: false, ok: false, ms: 0))
        }
    }

    /// The watch's heart rate, offered to the phone. Never queued: an old heart rate is of no use.
    func heart(_ bpm: Double) {
        guard reachable else { return }
        WCSession.default.sendMessage(["hr": bpm, "t": Date().timeIntervalSince1970 * 1000], replyHandler: nil, errorHandler: nil)
    }

    /// What this watch has found it can send to the phone (15 Dec): "hr" once its own workout has given a heart rate.
    /// Set on the main queue; told to the phone whenever it changes and each time the link is made.
    var gives: [String] = [] { didSet { if gives != oldValue { introduce() } } }

    /// Who this watch is, for Cockpit's Sensors tab (15 Dec): the watch's own name and its model, as watchOS reports
    /// them, and what it has found it can send. Sent as the latest "application context", which the phone reads when it
    /// can; nothing here is made up on the phone.
    func introduce() {
        guard active else { return }
        var me: [String: Any] = ["g": gives]
        #if os(watchOS)
        let d = WKInterfaceDevice.current()
        me["n"] = d.name
        me["m"] = d.model
        #endif
        guard let data = try? JSONSerialization.data(withJSONObject: me), let text = String(data: data, encoding: .utf8) else { return }
        try? WCSession.default.updateApplicationContext(["me": text])
    }

    /// For the button check: does Cockpit on the iPhone answer?
    func ping(_ done: @escaping (Bool) -> Void) {
        guard reachable else { done(false); return }
        WCSession.default.sendMessage(["c": "ping", "id": UUID().uuidString], replyHandler: { _ in done(true) }, errorHandler: { _ in done(false) })
    }

    private func read(_ m: [String: Any]) {
        if let text = m["f"] as? String, let f = Frame.read(text) { onFrame?(f) }
        // The route's outline and the road ridden so far, and the roads round the rider (board 9).
        if let text = m["r"] as? String, let data = text.data(using: .utf8) {
            struct R: Decodable { var id: String; var pts: [[Double]]; var tr: [[Double]] }
            if let r = try? JSONDecoder().decode(R.self, from: data) { onRoute?(r.id, r.pts, r.tr) }
        }
        if let text = m["g"] as? String, let data = text.data(using: .utf8) {
            if let g = try? JSONDecoder().decode(RoadSet.self, from: data) { onRoads?(g) }
        }
        // Ready's cards (11 Dec), whenever they change on the phone with no ride on.
        if let text = m["c"] as? String, let data = text.data(using: .utf8), let c = try? JSONDecoder().decode(ReadyCards.self, from: data) { onCards?(c) }
        // The music, just after a music button (board 7).
        if let text = m["m"] as? String, let data = text.data(using: .utf8) {
            struct Only: Decodable { var mu: Frame.Music }
            if let o = try? JSONDecoder().decode(Only.self, from: data) { onMusic?(o.mu) }
        }
    }

    // MARK: WCSessionDelegate

    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        DispatchQueue.main.async { self.introduce() }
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
    func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) { read(userInfo) }
    #if os(iOS)
    // Required of an iPhone delegate; the phone's picture of the watch never starts this link.
    func sessionDidBecomeInactive(_ session: WCSession) {}
    func sessionDidDeactivate(_ session: WCSession) {}
    #endif
}
