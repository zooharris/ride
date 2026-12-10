import Foundation
import Capacitor
import WatchConnectivity
import HealthKit

/*
 The Apple Watch app, step one (10 Dec 2026): the iPhone's side of the phone-to-watch link (src/watch/link.ts).

 - watchTake: whether a watch is paired, has Cockpit's watch app, and can be reached now; and what the watch sent
   since the last ask (its buttons, its heart rate). Kept apart from the ride's own queue, so a practice ride (which
   does not read that queue) still hears the watch.
 - watchSend: one frame for the watch: the quick way when the watch can be reached, else as the latest "application
   context", which the watch reads when it can.
 - watchOpen: a ride started on the phone opens the watch app (Apple's way for a workout app: startWatchApp).

 With no watch, or no watch app, nothing is sent and nothing changes. A message from the watch can wake Cockpit in the
 background; the link is made when the app launches (AppDelegate) so that message is heard.
 */
final class RideWatch: NSObject, WCSessionDelegate {
    static let shared = RideWatch()

    private var events: [[String: Any]] = []
    private let lock = NSLock()
    private let health = HKHealthStore()
    private var started = false

    func activate() {
        guard WCSession.isSupported(), !started else { return }
        started = true
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    private var ready: Bool { WCSession.isSupported() && WCSession.default.activationState == .activated }

    func take(_ call: CAPPluginCall) {
        activate()
        lock.lock(); let out = events; events = []; lock.unlock()
        guard ready else {
            call.resolve(["supported": WCSession.isSupported(), "paired": false, "installed": false, "reachable": false, "events": out])
            return
        }
        let s = WCSession.default
        call.resolve(["supported": true, "paired": s.isPaired, "installed": s.isWatchAppInstalled, "reachable": s.isReachable, "events": out])
    }

    func send(_ call: CAPPluginCall) {
        guard let frame = call.getString("frame"), ready, WCSession.default.isPaired, WCSession.default.isWatchAppInstalled else { call.resolve(); return }
        let s = WCSession.default
        let msg: [String: Any] = ["f": frame]
        if s.isReachable {
            s.sendMessage(msg, replyHandler: nil) { _ in try? s.updateApplicationContext(msg) }
        } else {
            try? s.updateApplicationContext(msg)
        }
        call.resolve()
    }

    func open(_ call: CAPPluginCall) {
        guard ready, WCSession.default.isPaired, WCSession.default.isWatchAppInstalled, HKHealthStore.isHealthDataAvailable() else {
            call.resolve(["opened": false, "why": "no watch app"])
            return
        }
        let c = HKWorkoutConfiguration()
        c.activityType = .cycling
        c.locationType = .outdoor
        health.startWatchApp(with: c) { ok, error in
            call.resolve(["opened": ok, "why": error?.localizedDescription ?? ""])
        }
    }

    private func heard(_ m: [String: Any]) {
        let now = RideQueue.nowMs()
        var e: [String: Any]?
        if let c = m["c"] as? String, c != "ping" {
            e = ["t": now, "k": "cmd", "c": c, "id": (m["id"] as? String) ?? UUID().uuidString]
        } else if let hr = m["hr"] as? Double {
            e = ["t": now, "k": "hr", "bpm": hr]
        }
        guard let ev = e else { return }
        lock.lock()
        if events.count > 2000 { events.removeFirst(500) }
        events.append(ev)
        lock.unlock()
    }

    // MARK: WCSessionDelegate

    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {}
    func sessionDidBecomeInactive(_ session: WCSession) {}
    /// The rider switched to another watch: the link is made again, with the new one.
    func sessionDidDeactivate(_ session: WCSession) { WCSession.default.activate() }
    func session(_ session: WCSession, didReceiveMessage message: [String: Any]) { heard(message) }
    func session(_ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) {
        heard(message)
        replyHandler(["ok": true])
    }
    func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) { heard(userInfo) }
}
