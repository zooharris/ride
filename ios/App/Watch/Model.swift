import Foundation
import SwiftUI
import CoreLocation

/*
 Antogo Cockpit on the Apple Watch, step one (brief of 10 Dec 2026): the phone-to-watch link and the ride pages.

 One app, two modes. Step one builds "With iPhone": Cockpit on the iPhone records the ride (its GPS, its sensors, its
 Apple Health switch), and the watch shows it and works its buttons. The mode is fixed when the ride starts. "Watch
 only" comes in step two as an addition, not a rebuild: the watch already keeps its own ride clock, its own position
 and its own heart rate, and every page draws from whichever source is live (the phone's frame while it keeps coming,
 the watch's own when it stops: Waiting for iPhone, board 14).

 The watch never writes to Apple Health. It runs a workout session only so that it stays on the ride and can read its
 own heart rate, and that session is always discarded at the end (Session.swift).
 */

enum WatchConfig {
    /// The watch shows Waiting for iPhone after this long without a frame during a ride (milliseconds). The phone's
    /// side has the same number (src/watch/frame.ts, WATCH.waitMs); a test holds the two together.
    static let waitMs: Double = 5000
    /// The frame layout this watch app reads (src/watch/frame.ts, WATCH.version).
    static let frameVersion = 1
    /// The watch's own heart rate and speed count as live for this long (seconds).
    static let ownFreshS: Double = 10
}

/// The ride's mode, fixed at Start. Step one has only "With iPhone"; "Watch only" is step two.
enum RideMode { case withIPhone, watchOnly }

/// One frame from the phone (src/watch/frame.ts, WatchFrame). Every field the phone may leave out is optional.
struct Frame: Decodable, Equatable {
    var v: Int
    var at: Double
    var seq: Int
    var st: String
    var pr: Bool
    var im: Bool
    var rt: Double
    var el: Double
    var d: Double
    var sp: Double?
    var pw: Double?
    var hr: Double?
    var cad: Double?
    var z: Zone?
    var wk: Workout?
    var tn: Turn?
    var off: Bool?
    var car: Car?
    var lap: Int

    struct Zone: Decodable, Equatable { var by: String; var n: Int; var name: String; var col: String }
    struct Workout: Decodable, Equatable {
        var name: String; var step: String; var low: Double; var high: Double; var unit: String
        var left: Double; var totalLeft: Double; var standing: String?; var next: String?; var held: Bool; var done: Bool
    }
    struct Turn: Decodable, Equatable { var kind: String; var inM: Double; var road: String?; var words: String; var near: Bool }
    struct Car: Decodable, Equatable { var eta: Double?; var n: Int; var lit: Int }

    static func read(_ text: String) -> Frame? {
        guard let data = text.data(using: .utf8), let f = try? JSONDecoder().decode(Frame.self, from: data) else { return nil }
        return f.v <= WatchConfig.frameVersion ? f : nil
    }
}

/// A number on a page, and whether it is live (white) or the last the phone sent (grey, board 14).
struct Reading { var value: Double?; var live: Bool }

/// The button check (brief section 9): eleven checks, run on the watch with no ride on.
enum CheckItem: Int, CaseIterable, Identifiable {
    case phone, numbers, start, pause, resume, end, crown, doubleTap, actionStart, actionNext, actionSide
    var id: Int { rawValue }
    var title: String {
        switch self {
        case .phone: return "iPhone answers"
        case .numbers: return "iPhone's numbers arrive"
        case .start: return "Start"
        case .pause: return "Pause"
        case .resume: return "Resume"
        case .end: return "End ride, with its question"
        case .crown: return "Crown turns the pages"
        case .doubleTap: return "Double tap"
        case .actionStart: return "Action button starts"
        case .actionNext: return "Action button pauses and resumes"
        case .actionSide: return "Action and side buttons together"
        }
    }
    var how: String {
        switch self {
        case .phone: return "Open Cockpit on your iPhone. This ticks itself."
        case .numbers: return "Open Cockpit on your iPhone. This ticks itself within a few seconds."
        case .start: return "Tap START below."
        case .pause: return "Tap PAUSE below."
        case .resume: return "Tap RESUME below."
        case .end: return "Tap END RIDE below, then answer its question."
        case .crown: return "Tap here, then turn the Digital Crown."
        case .doubleTap: return "Tap your index finger and thumb together twice."
        case .actionStart: return "In the watch's Settings, Action Button, choose Workout, then Cockpit. Then press the Action button."
        case .actionNext: return "With the check's ride started by the Action button, press it again."
        case .actionSide: return "Press the Action button and the side button together."
        }
    }
    /// Checks only some watches can do: the Action button (Apple Watch Ultra), double tap (Series 9, Ultra 2 and later).
    var optional: Bool { self == .doubleTap || self == .actionStart || self == .actionNext || self == .actionSide }
}

enum CheckResult { case waiting, passed, skipped }

@MainActor
final class RideModel: ObservableObject {
    static let shared = RideModel()

    @Published private(set) var frame: Frame?
    @Published private(set) var frameAt: Date?
    @Published private(set) var phoneReachable = false
    @Published private(set) var now = Date()
    @Published var confirmingEnd = false
    @Published var page = 0
    @Published var note: String?
    @Published var checkOpen = false
    @Published private(set) var checks: [CheckItem: CheckResult] = [:]

    /// The ride's mode, fixed at Start; nil with no ride.
    private(set) var mode: RideMode?
    /// The watch's own view of the ride, used while the phone is not heard from.
    private var ownState = "idle"
    private var ownStartedAt: Date?
    private var ownHeart: Double?
    private var ownHeartAt: Date?
    private var ownSpeed: Double?
    private var ownSpeedAt: Date?
    private var ownDistSince: Double = 0
    private var lastFix: CLLocation?

    let workout = WorkoutSession()
    private let link = PhoneLink.shared
    private var timer: Timer?

    init() {
        link.onFrame = { [weak self] f in Task { @MainActor in self?.take(f) } }
        link.onReach = { [weak self] r in Task { @MainActor in self?.phoneReachable = r; if r { self?.check(.phone) } } }
        workout.onHeart = { [weak self] bpm in Task { @MainActor in self?.heart(bpm) } }
        workout.onFix = { [weak self] l in Task { @MainActor in self?.fix(l) } }
        link.start()
        timer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in Task { @MainActor in self?.tick() } }
    }

    // MARK: - What the pages read

    /// The phone's frame is current.
    var fresh: Bool { guard let at = frameAt else { return false }; return now.timeIntervalSince(at) * 1000 < WatchConfig.waitMs }
    /// The ride's state: the phone's while it is heard from, else the watch's own.
    var state: String { fresh ? (frame?.st ?? "idle") : ownState }
    var riding: Bool { state != "idle" }
    var practice: Bool { frame?.pr ?? false }
    var imperial: Bool { frame?.im ?? (Locale.current.measurementSystem == .us) }
    /// A ride with the iPhone, and the iPhone not heard from (board 14). The watch's clock carries the ride time on.
    var waiting: Bool {
        guard riding, !fresh, mode == .withIPhone, let since = frameAt ?? ownStartedAt else { return false }
        return now.timeIntervalSince(since) * 1000 >= WatchConfig.waitMs
    }

    var rideTime: Double {
        guard let f = frame, let at = frameAt else {
            guard let s = ownStartedAt, ownState != "idle" else { return 0 }
            return now.timeIntervalSince(s)
        }
        let st = fresh ? f.st : ownState
        return f.rt + (st == "recording" ? max(0, now.timeIntervalSince(at)) : 0)
    }
    var distance: Double { (frame?.d ?? 0) + (fresh ? 0 : ownDistSince) }
    var power: Reading { Reading(value: frame?.pw, live: fresh) }
    var cadence: Reading { Reading(value: frame?.cad, live: fresh) }
    var heartRate: Reading {
        if fresh, let hr = frame?.hr { return Reading(value: hr, live: true) }
        if let hr = ownHeart, let at = ownHeartAt, now.timeIntervalSince(at) < WatchConfig.ownFreshS { return Reading(value: hr, live: true) }
        return Reading(value: frame?.hr, live: false)
    }
    var speed: Reading {
        if fresh, let sp = frame?.sp { return Reading(value: sp, live: true) }
        if let sp = ownSpeed, let at = ownSpeedAt, now.timeIntervalSince(at) < WatchConfig.ownFreshS { return Reading(value: sp, live: true) }
        return Reading(value: frame?.sp, live: false)
    }

    // MARK: - The buttons (on screen, double tap, the Action button)

    func start() {
        if checkOpen { check(.start); return }
        guard !riding else { return }
        guard phoneReachable else {
            note = "Open Cockpit on your iPhone to ride. Riding with the watch alone comes in a later version."
            return
        }
        note = nil
        mode = .withIPhone
        ownState = "recording"; ownStartedAt = Date(); ownDistSince = 0
        frameAt = nil; frame = nil
        link.command("start", queueIfAway: false)
        workout.start()
    }

    func pause() {
        if checkOpen { check(.pause); return }
        guard state == "recording" else { return }
        ownState = "paused"
        link.command("pause", queueIfAway: true)
    }

    func resume() {
        if checkOpen { check(.resume); return }
        guard state == "paused" else { return }
        ownState = "recording"
        link.command("resume", queueIfAway: true)
    }

    /// END RIDE asks once (board 13); this is the answer "yes".
    func end() {
        confirmingEnd = false
        if checkOpen { check(.end); return }
        guard riding else { return }
        link.command("end", queueIfAway: true)
        finish()
    }

    func lap() { if riding && !checkOpen { link.command("lap", queueIfAway: true) } }

    /// The Action button, pressed during a ride: pause, or resume.
    func pauseOrResume() { if state == "paused" { resume() } else { pause() } }

    /// The Action button's first press (Settings, Action Button, Workout, Cockpit).
    func actionStart() {
        if checkOpen { check(.actionStart); workout.start(); return }
        start()
        // Apple asks that a workout session is running within 30 seconds of the Action button starting the app.
        if !workout.running { workout.start() }
    }
    func actionNext() { if checkOpen { check(.actionNext); return }; pauseOrResume() }
    func actionPause() { if checkOpen { check(.actionSide); return }; pause() }
    func actionResume() { if checkOpen { check(.actionSide); return }; resume() }

    /// Cockpit on the iPhone started a ride and opened this app for it.
    func openedByPhone() {
        mode = .withIPhone
        if ownState == "idle" { ownState = "recording"; ownStartedAt = Date() }
        workout.start()
    }

    // MARK: - The button check

    func openCheck() {
        checks = [:]
        checkOpen = true
        link.ping { [weak self] ok in Task { @MainActor in if ok { self?.check(.phone) } } }
        if fresh { check(.numbers) }
    }
    func closeCheck() {
        checkOpen = false
        if !riding { workout.end() }
    }
    func check(_ item: CheckItem) { if checkOpen { checks[item] = .passed } }
    func skip(_ item: CheckItem) { if checkOpen { checks[item] = .skipped } }
    func result(_ item: CheckItem) -> CheckResult { checks[item] ?? .waiting }

    // MARK: - What arrives

    private func take(_ f: Frame) {
        if let old = frame, f.seq < old.seq, f.at < old.at { return }
        let wasIdle = !riding
        frame = f; frameAt = Date(); now = Date()
        ownDistSince = 0
        if f.st != "idle" { ownState = f.st }
        if checkOpen { check(.numbers) }
        if f.st != "idle" && wasIdle {
            // A ride under way on the phone: the watch rides with it.
            mode = .withIPhone
            if ownStartedAt == nil { ownStartedAt = Date().addingTimeInterval(-f.el) }
            workout.start()
        } else if f.st == "idle" && ownState != "idle" {
            finish()
        }
    }

    private func finish() {
        ownState = "idle"; ownStartedAt = nil; mode = nil; ownDistSince = 0; page = 0
        workout.end()
    }

    private func heart(_ bpm: Double) {
        ownHeart = bpm; ownHeartAt = Date()
        // Offered to the phone as a heart-rate source; the phone uses it only when nothing else sends heart rate.
        if riding { link.heart(bpm) }
    }

    private func fix(_ l: CLLocation) {
        if l.speed >= 0 { ownSpeed = l.speed; ownSpeedAt = l.timestamp }
        if let p = lastFix, !fresh, ownState == "recording", l.horizontalAccuracy >= 0, l.horizontalAccuracy < 30 {
            let step = l.distance(from: p)
            if step < 200 { ownDistSince += step }
        }
        lastFix = l
    }

    private func tick() {
        now = Date()
        phoneReachable = link.reachable
    }
}
