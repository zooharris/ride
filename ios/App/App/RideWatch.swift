import Foundation
import Capacitor
import WatchConnectivity
import HealthKit
import UIKit

/*
 The Apple Watch app, step one (10 Dec 2026): the iPhone's side of the phone-to-watch link (src/watch/link.ts).

 While Cockpit's pages are awake, they make the watch's frame once a second (src/watch/frame.ts) and this side passes
 it on. When the iPhone is locked or in a pocket, iOS may put the pages to sleep; this side keeps running through a
 ride (it already keeps the sensors, position and the ride's queue going), so it then speaks for the pages: it makes
 the frame itself from what it hears — ride time and pause state, distance and speed from position, heart rate, power
 and cadence from the devices the pages last said were in use, and cars behind from the radar — and marks it `nat`.
 The workout step and the next turn can only come from the pages; they go as the pages last gave them, and the watch
 shows them grey.

 The watch's buttons (start, pause, resume, lap, end, the page arrows, Lights) are put in the ride's own queue with the
 moment they were pressed, in order with every sensor reading and position, so the pages act on them exactly there
 when they wake ("a ride recorded with the phone locked comes out the same"). They are also kept in a list of their
 own, which a practice ride (which does not read the queue) takes; the pages act on each once.

 If Cockpit has been closed (not merely locked), iOS may wake this side for a message without the pages or the
 sensors: then a Start cannot record, and the watch is told so ("Open Cockpit on your iPhone").

 With no watch, or no watch app, nothing is sent and nothing changes.
 */
final class RideWatch: NSObject, WCSessionDelegate {
    static let shared = RideWatch()

    private var events: [[String: Any]] = []
    private let lock = NSLock()
    private let health = HKHealthStore()
    private var started = false

    // MARK: Attached by the plugin (the pages' bridge), when Cockpit has been opened

    private weak var queue: RideQueue?
    private var startPosition: (() -> Void)?

    func attach(queue: RideQueue, ride: @escaping () -> Void) {
        DispatchQueue.main.async {
            self.queue = queue
            self.startPosition = ride
            queue.tap = { [weak self] e in self?.saw(e) }
            if self.timer == nil {
                self.timer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in self?.second() }
            }
        }
    }

    func activate() {
        guard WCSession.isSupported(), !started else { return }
        started = true
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    private var ready: Bool { WCSession.isSupported() && WCSession.default.activationState == .activated }
    private var watchApp: Bool { ready && WCSession.default.isPaired && WCSession.default.isWatchAppInstalled }

    // MARK: The pages' calls

    func take(_ call: CAPPluginCall) {
        activate()
        lock.lock(); let out = events; events = []; lock.unlock()
        guard ready else {
            call.resolve(["supported": WCSession.isSupported(), "paired": false, "installed": false, "reachable": false, "events": out])
            return
        }
        let s = WCSession.default
        var r: [String: Any] = ["supported": true, "paired": s.isPaired, "installed": s.isWatchAppInstalled, "reachable": s.isReachable, "events": out]
        // Who the watch is and what it can send, as it last said (15 Dec): its own name and model as watchOS reports them.
        if let me = s.receivedApplicationContext["me"] as? String { r["me"] = me }
        call.resolve(r)
    }

    func send(_ call: CAPPluginCall) {
        guard let frame = call.getString("frame") else { call.resolve(); return }
        DispatchQueue.main.async {
            self.fromPages(frame)
            if self.watchApp { self.deliver(self.withMusic(frame)) }
        }
        call.resolve()
    }

    /// Sent once rather than every second (board 9): the route's outline (`r`), delivered even if the watch is away for a
    /// moment; Ready's cards (`c`, 11 Dec), likewise; the roads round the rider (`g`), only if it can be reached now.
    func data(_ call: CAPPluginCall) {
        guard let k = call.getString("k"), let d = call.getString("data"), watchApp else { call.resolve(); return }
        let s = WCSession.default
        let sure = k == "r" || k == "c"
        if s.isReachable { s.sendMessage([k: d], replyHandler: nil) { _ in if sure { s.transferUserInfo([k: d]) } } }
        else if sure { s.transferUserInfo([k: d]) }
        call.resolve()
    }

    func open(_ call: CAPPluginCall) {
        guard watchApp, HKHealthStore.isHealthDataAvailable() else {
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

    /// The music playing on the phone goes in every frame (board 7), from here, so it is current with the phone locked.
    private func withMusic(_ frame: String) -> String {
        guard let data = frame.data(using: .utf8), var f = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else { return frame }
        f["mu"] = RideMusic.shared.snapshot()
        guard let out = try? JSONSerialization.data(withJSONObject: f), let text = String(data: out, encoding: .utf8) else { return frame }
        return text
    }

    /// The volume buttons' step, as for the Di2 buttons (src/sources/di2.ts, DI2_VOLUME_STEP).
    static let volumeStep: Float = 0.1

    private func deliver(_ frame: String) {
        let s = WCSession.default
        let msg: [String: Any] = ["f": frame]
        if s.isReachable {
            s.sendMessage(msg, replyHandler: nil) { _ in try? s.updateApplicationContext(msg) }
        } else {
            try? s.updateApplicationContext(msg)
        }
    }

    // MARK: What the watch sends

    /// Returns what to answer the watch: whether Cockpit could act (its pages' bridge exists), and whether the pages are awake.
    private func heard(_ m: [String: Any]) -> [String: Any] {
        let now = RideQueue.nowMs()
        if let c = m["c"] as? String {
            if c == "ping" { return ["ok": queue != nil, "awake": pagesAwake] }
            // Music: done at once here, as on Cockpit's own music page; not part of the ride's record.
            if c.hasPrefix("music:") {
                let what = String(c.dropFirst(6))
                DispatchQueue.main.async { RideMusic.shared.fromWatch(what, volumeStep: Self.volumeStep); self.musicChanged() }
                return ["ok": true]
            }
            let id = (m["id"] as? String) ?? UUID().uuidString
            let e: [String: Any] = ["t": now, "k": "cmd", "c": c, "id": id]
            lock.lock()
            if events.count > 2000 { events.removeFirst(500) }
            events.append(e)
            lock.unlock()
            DispatchQueue.main.async { self.command(c, id: id, at: now) }
            return ["ok": queue != nil, "awake": pagesAwake]
        }
        if let hr = m["hr"] as? Double {
            lock.lock(); events.append(["t": now, "k": "hr", "bpm": hr]); lock.unlock()
        }
        return ["ok": true]
    }

    // MARK: Speaking for the pages while they sleep

    /// The pages' last frame, as a dictionary, and when it came.
    private var page: [String: Any] = [:]
    private var pageAt: Date?
    private var pagesAwake: Bool { pageAt.map { Date().timeIntervalSince($0) < 2.5 } ?? false }
    private var timer: Timer?
    private var seq = 1_000_000

    private var st = "idle"
    private var rideBase: Double = 0
    private var rideAt = Date()
    private var distBase: Double = 0
    private var distAdd: Double = 0
    private var last: (lat: Double, lon: Double)?
    private var course: Double?
    private var speed: (v: Double, at: Date)?
    private var heart: (v: Double, at: Date)?
    private var watts: [(t: Date, w: Double)] = []
    private var cadence: (v: Double, at: Date)?
    private var crank: [String: (revs: Int, time: Int, at: Date)] = [:]
    private var taken: [String: String] = [:]
    private var tracks: [Int: (dist: Double, t: Double, closing: Double?, seen: Double)] = [:]
    /// When the radar last reported what is behind (vehicles, or none), and whether it is lost: gone, or silent with a car in view.
    private var radarAt: Double = 0
    private var radarLost = false

    private static let radarPlain = "6a4e3203-667b-11e3-949a-0800200c9a66"
    private static let radarFull = "6a4e3204-667b-11e3-949a-0800200c9a66"
    /// The phone's zone names and colors (src/engine/zones.ts; a test holds the two together).
    private static let powerNames = ["Recovery", "Endurance", "Tempo", "Threshold", "VO2max", "Anaerobic", "Sprint"]
    private static let heartNames = ["Recovery", "Endurance", "Tempo", "Threshold", "VO2max", "Anaerobic", "Sprint"]
    private static let colors = ["#d3dcec", "#3B8FFF", "#2EE6A6", "#FFC53D", "#FF9636", "#FF4D6A", "#D17BFF"]

    private var rideTime: Double { rideBase + (st == "recording" ? max(0, Date().timeIntervalSince(rideAt)) : 0) }

    private func fromPages(_ text: String) {
        guard let data = text.data(using: .utf8), let f = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else { return }
        page = f; pageAt = Date()
        radarLost = (f["rdl"] as? Bool) ?? false
        st = (f["st"] as? String) ?? st
        rideBase = (f["rt"] as? Double) ?? rideBase; rideAt = Date()
        distBase = (f["d"] as? Double) ?? distBase; distAdd = 0
    }

    private func command(_ c: String, id: String, at: Double) {
        // In the ride's own queue, at the moment it was pressed, for the pages to act on in order.
        queue?.put(["t": at, "k": "watch", "c": c, "id": id])
        // Start on a Ready card (11 Dec) starts the ride here as Start does; the pages load the card when they act on it.
        switch c.hasPrefix("ride:") ? "start" : c {
        case "start" where st == "idle":
            st = "recording"; rideBase = 0; rideAt = Date(); distBase = 0; distAdd = 0
            page["wk"] = nil; page["tn"] = nil; page["off"] = nil; page["lap"] = 0
            // Position in the background from now, and a little time from iOS to get it going.
            let task = UIApplication.shared.beginBackgroundTask(expirationHandler: nil)
            startPosition?()
            DispatchQueue.main.asyncAfter(deadline: .now() + 20) { UIApplication.shared.endBackgroundTask(task) }
        case "pause" where st == "recording":
            rideBase = rideTime; rideAt = Date(); st = "paused"
        case "resume" where st == "paused":
            rideAt = Date(); st = "recording"
        case "end" where st == "paused":
            st = "idle"
        default:
            break
        }
        if !pagesAwake { second() }
    }

    /// After a music button, the watch hears the new track and volume at once rather than at the next frame.
    private func musicChanged() {
        guard watchApp else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) {
            guard let data = try? JSONSerialization.data(withJSONObject: ["mu": RideMusic.shared.snapshot()]), let text = String(data: data, encoding: .utf8) else { return }
            let s = WCSession.default
            if s.isReachable { s.sendMessage(["m": text], replyHandler: nil, errorHandler: nil) }
        }
    }

    /// Once a second: while the pages sleep and a ride is on, the frame is made here.
    private func second() {
        guard watchApp, !pagesAwake, queue != nil else { return }
        if st == "idle" && (page["st"] as? String) == "idle" { return }
        var f = page
        let now = Date()
        seq += 1
        f["v"] = 1; f["at"] = now.timeIntervalSince1970 * 1000; f["seq"] = seq; f["nat"] = true
        f["st"] = st; f["rt"] = rideTime.rounded(.down); f["el"] = rideTime.rounded(.down)
        f["d"] = (distBase + distAdd).rounded()
        f["sp"] = speed.flatMap { now.timeIntervalSince($0.at) < 5 ? ($0.v * 10).rounded() / 10 : nil }
        f["hr"] = heart.flatMap { now.timeIntervalSince($0.at) < 8 ? $0.v.rounded() : nil }
        watts = watts.filter { now.timeIntervalSince($0.t) <= 3 }
        let pw: Double? = watts.isEmpty ? nil : (watts.map { $0.w }.reduce(0, +) / Double(watts.count)).rounded()
        f["pw"] = pw
        f["cad"] = cadence.flatMap { now.timeIntervalSince($0.at) < 4 ? $0.v.rounded() : nil }
        f["z"] = zone(pw: pw, hr: f["hr"] as? Double, zt: f["zt"] as? [String: Any])
        f["car"] = cars(now.timeIntervalSince1970 * 1000)
        if radarLost { f["rdl"] = true } else { f.removeValue(forKey: "rdl") }
        f["mu"] = RideMusic.shared.snapshot()
        if let p = last { f["pos"] = [p.lat, p.lon, course ?? -1] }
        guard let data = try? JSONSerialization.data(withJSONObject: f), let text = String(data: data, encoding: .utf8) else { return }
        deliver(text)
    }

    private func zone(pw: Double?, hr: Double?, zt: [String: Any]?) -> Any? {
        func n(_ v: Double, _ bounds: [Double]) -> Int { bounds.filter { v > $0 }.count + 1 }
        if let p = pw, let b = zt?["pw"] as? [Double], !b.isEmpty {
            let z = min(7, n(p, b))
            return ["by": "power", "n": z, "name": Self.powerNames[z - 1], "col": Self.colors[z - 1]]
        }
        if let h = hr, let b = zt?["hr"] as? [Double], !b.isEmpty {
            let z = min(7, n(h, b))
            return ["by": "hr", "n": z, "name": Self.heartNames[z - 1], "col": Self.colors[z - 1]]
        }
        return nil
    }

    private func cars(_ nowMs: Double) -> Any? {
        if !tracks.isEmpty && nowMs - radarAt > 1500 { radarLost = true; tracks = [:] }
        tracks = tracks.filter { nowMs - $0.value.seen <= 1500 }
        guard !tracks.isEmpty else { return nil }
        let list = tracks.values.map { t -> (dist: Double, eta: Double?) in
            let eta: Double? = (t.closing ?? 0) > 0.5 ? t.dist / t.closing! : nil
            return (t.dist, eta)
        }.sorted { ($0.eta ?? $0.dist / 8) < ($1.eta ?? $1.dist / 8) }
        let first = list[0]
        let lit = max(1, Int((min(1, (first.eta ?? 20) / 20) * 8).rounded(.up)))
        var car: [String: Any] = ["n": list.count, "lit": lit]
        if let e = first.eta { car["eta"] = e.rounded() }
        return car
    }

    // MARK: What the phone hears (called for everything put in the ride's queue, on the main queue)

    private func saw(_ e: [String: Any]) {
        guard let k = e["k"] as? String else { return }
        if k == "loc" {
            guard let lat = e["lat"] as? Double, let lon = e["lon"] as? Double else { return }
            if let v = e["spd"] as? Double, v >= 0 { speed = (v, Date()) }
            if let c = e["crs"] as? Double, c >= 0 { course = c }
            let acc = (e["acc"] as? Double) ?? 999
            if st == "recording", !pagesAwake, acc >= 0, acc < 30, let p = last {
                let step = Self.metres(p.lat, p.lon, lat, lon)
                if step < 200 { distAdd += step }
            }
            if acc >= 0 && acc < 30 { last = (lat, lon) }
            return
        }
        if k == "link", (e["on"] as? Bool) == false, let id = e["id"] as? String, id == ((page["ids"] as? [String: Any])?["rd"] as? String ?? taken["rd"]) {
            radarLost = true; tracks = [:]
            return
        }
        guard k == "ble", let id = e["id"] as? String, let c = e["c"] as? String, let b64 = e["d"] as? String, let data = Data(base64Encoded: b64) else { return }
        let b = [UInt8](data)
        let short = c.count > 8 ? String(c.dropFirst(4).prefix(4)) : c
        let ids = page["ids"] as? [String: Any]
        /// The device in use for a measure, as the pages last said; with no word from them, the first heard.
        func mine(_ m: String) -> Bool {
            if let want = ids?[m] as? String { return want == id }
            if let had = taken[m] { return had == id }
            taken[m] = id; return true
        }
        if c == Self.radarPlain || c == Self.radarFull {
            guard mine("rd") else { return }
            c == Self.radarPlain ? radarPlainPacket(b) : radarFullPacket(b)
            return
        }
        switch short {
        case "2a37":
            guard b.count >= 2, mine("hr") else { return }
            let v = (b[0] & 1) != 0 && b.count >= 3 ? Int(b[1]) | Int(b[2]) << 8 : Int(b[1])
            if v > 0 { heart = (Double(v), Date()) }
        case "2a63":
            guard b.count >= 4 else { return }
            let flags = Int(b[0]) | Int(b[1]) << 8
            if mine("pw") { watts.append((Date(), Double(Int16(bitPattern: UInt16(b[2]) | UInt16(b[3]) << 8)))) }
            var o = 4
            if flags & 0x01 != 0 { o += 1 }
            if flags & 0x04 != 0 { o += 2 }
            if flags & 0x10 != 0 { o += 6 }
            if flags & 0x20 != 0, b.count >= o + 4, mine("cad") { crankPacket(id + "p", Int(b[o]) | Int(b[o + 1]) << 8, Int(b[o + 2]) | Int(b[o + 3]) << 8) }
        case "2a5b":
            guard b.count >= 1 else { return }
            var o = 1
            if b[0] & 0x01 != 0 { o += 6 }
            if b[0] & 0x02 != 0, b.count >= o + 4, mine("cad") { crankPacket(id + "c", Int(b[o]) | Int(b[o + 1]) << 8, Int(b[o + 2]) | Int(b[o + 3]) << 8) }
        default:
            break
        }
    }

    private func crankPacket(_ key: String, _ revs: Int, _ time: Int) {
        let now = Date()
        if let was = crank[key] {
            let dr = (revs - was.revs + 65536) % 65536, dt = Double((time - was.time + 65536) % 65536) / 1024
            if dr > 0 && dt > 0 { cadence = (min(220, Double(dr) / dt * 60), now) }
            else if now.timeIntervalSince(was.at) > 3 { cadence = (0, now) }
            if dr == 0 && now.timeIntervalSince(was.at) <= 3 { return }
        }
        crank[key] = (revs, time, now)
    }

    private func radarPlainPacket(_ b: [UInt8]) {
        let now = RideQueue.nowMs()
        let n = b.count - 1
        if n == 0 { tracks = [:]; radarAt = now; radarLost = false; return }
        guard n >= 3, n % 3 == 0 else { return }
        radarAt = now; radarLost = false
        var i = 1
        while i + 2 < b.count {
            let raw = b[i], dist = b[i + 1]
            i += 3
            if raw < 0x80 || raw == 0xfd || dist == 0xff { continue }
            let id = Int(raw & 0x7f), d = Double(dist)
            var closing = tracks[id]?.closing
            if let was = tracks[id], now > was.t {
                let dt = (now - was.t) / 1000
                if dt < 3 { let v = (was.dist - d) / dt; closing = closing.map { $0 + 0.35 * (v - $0) } ?? v } else { closing = nil }
            }
            tracks[id] = (d, now, closing, now)
        }
    }

    private func radarFullPacket(_ b: [UInt8]) {
        let now = RideQueue.nowMs()
        guard b.count >= 2 else { return }
        let flags = Int(b[0]) | Int(b[1]) << 8
        if flags & 0x0004 != 0 || flags & 0x0001 != 0 { return }
        if (b.count - 2) % 9 == 0 { radarAt = now; radarLost = false }
        var o = 2
        while o + 9 <= b.count {
            let id = Int(b[o])
            let packed = Int(b[o + 2]) | Int(b[o + 3]) << 8 | Int(b[o + 4]) << 16
            var y = (packed >> 11) & 0x1fff
            if y & 0x1000 != 0 { y -= 0x2000 }
            let along = Double(y) * 0.1, speed = Double(Int8(bitPattern: b[o + 7])) * 0.5
            o += 9
            if along <= 0 { tracks[id] = nil; continue }
            tracks[id] = (along.rounded(), now, -speed, now)
        }
    }

    private static func metres(_ lat1: Double, _ lon1: Double, _ lat2: Double, _ lon2: Double) -> Double {
        let r = 6_371_000.0, p1 = lat1 * .pi / 180, p2 = lat2 * .pi / 180
        let dp = (lat2 - lat1) * .pi / 180, dl = (lon2 - lon1) * .pi / 180
        let a = sin(dp / 2) * sin(dp / 2) + cos(p1) * cos(p2) * sin(dl / 2) * sin(dl / 2)
        return 2 * r * atan2(sqrt(a), sqrt(1 - a))
    }

    // MARK: WCSessionDelegate

    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {}
    func sessionDidBecomeInactive(_ session: WCSession) {}
    /// The rider switched to another watch: the link is made again, with the new one.
    func sessionDidDeactivate(_ session: WCSession) { WCSession.default.activate() }
    func session(_ session: WCSession, didReceiveMessage message: [String: Any]) { _ = heard(message) }
    func session(_ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) {
        replyHandler(heard(message))
    }
    func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) { _ = heard(userInfo) }
}
