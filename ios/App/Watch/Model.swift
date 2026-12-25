import Foundation
import SwiftUI
import CoreLocation
#if os(watchOS)
import WatchKit
#endif
import WidgetKit

/*
 Antogo Cockpit on the Apple Watch, step one (brief of 10 Dec 2026): the phone-to-watch link and the ride pages.

 One app, two modes. Step one builds "With iPhone": Cockpit on the iPhone records the ride (its GPS, its sensors, its
 Apple Health switch), and the watch shows it and works its buttons. The mode is fixed when the ride starts. "Watch
 only" comes in step two as an addition, not a rebuild: the watch already keeps its own ride clock, its own position
 and its own heart rate, and every page draws from whichever source is live.

 With the iPhone locked or in a pocket, Cockpit's own side on the phone speaks for its sleeping screens (frames marked
 `nat`): the basics stay live, and only the workout step and the next turn show grey. "Waiting for iPhone" (board 14)
 is only for when the watch cannot hear the phone at all.

 Buttons (approved by Todd): the Action button starts, then pauses and resumes; double tap starts, pauses and resumes;
 the Digital Crown and side button together pause and resume where the watch passes that on (the app acts on the
 system's pause-or-resume request); Lap on screen on the ride pages; End on screen only while paused. One wrist tap
 confirms every pause and resume.

 The watch never writes to Apple Health (Session.swift).
 */

/// The roads round the rider, as the phone sends them (src/watch/roads.ts): the lines, each line's kind (0 main,
/// 1 connecting, 2 residential, 3 service, 4 trail), and the named roads. A phone too old to send kinds sends lines alone,
/// and they are drawn as residential streets.
struct RoadSet: Decodable, Equatable {
    var l: [[[Double]]] = []
    var k: [Int] = []
    var n: [NamedRoad] = []
    /// Parkland and water (11 Dec): flat areas (0 parks and woods, 1 water), and the larger ones' names at their middles.
    var a: [Area] = []
    var an: [AreaName] = []
    struct Area: Equatable { var kind: Int; var pts: [[Double]] }
    struct AreaName: Decodable, Equatable {
        var kind: Int; var name: String; var at: [Double]
        init(from d: Decoder) throws { var c = try d.unkeyedContainer(); kind = try c.decode(Int.self); name = try c.decode(String.self); at = try c.decode([Double].self) }
    }
    struct NamedRoad: Decodable, Equatable {
        var kind: Int; var name: String; var pts: [[Double]]
        init(kind: Int, name: String, pts: [[Double]]) { self.kind = kind; self.name = name; self.pts = pts }
        init(from d: Decoder) throws {
            var c = try d.unkeyedContainer()
            kind = try c.decode(Int.self); name = try c.decode(String.self); pts = try c.decode([[Double]].self)
        }
    }
    init() {}
    init(from d: Decoder) throws {
        let c = try d.container(keyedBy: CodingKeys.self)
        k = (try? c.decode([Int].self, forKey: .k)) ?? []
        if let packed = try? c.decode([[Int]].self, forKey: .pl), let centre = try? c.decode([Double].self, forKey: .c), centre.count == 2 {
            // Packed (src/watch/roads.ts, pack): whole steps of 0.00001 degree, the first from the centre.
            func line(_ steps: [Int]) -> [[Double]] {
                var la = Int((centre[0] * 1e5).rounded()), lo = Int((centre[1] * 1e5).rounded())
                var out: [[Double]] = []
                var i = 0
                while i + 1 < steps.count { la += steps[i]; lo += steps[i + 1]; out.append([Double(la) / 1e5, Double(lo) / 1e5]); i += 2 }
                return out
            }
            l = packed.map(line)
            struct PN: Decodable {
                var kind: Int; var name: String; var steps: [Int]
                init(from d: Decoder) throws { var c = try d.unkeyedContainer(); kind = try c.decode(Int.self); name = try c.decode(String.self); steps = try c.decode([Int].self) }
            }
            struct PN2: Decodable {
                var kind: Int; var steps: [Int]
                init(from d: Decoder) throws { var c = try d.unkeyedContainer(); kind = try c.decode(Int.self); steps = try c.decode([Int].self) }
            }
            n = ((try? c.decode([PN].self, forKey: .pn)) ?? []).map { NamedRoad(kind: $0.kind, name: $0.name, pts: line($0.steps)) }
            a = ((try? c.decode([PN2].self, forKey: .pa)) ?? []).map { Area(kind: $0.kind, pts: line($0.steps)) }
            an = (try? c.decode([AreaName].self, forKey: .an)) ?? []
        } else {
            l = try c.decode([[[Double]]].self, forKey: .l)
            n = (try? c.decode([NamedRoad].self, forKey: .n)) ?? []
        }
    }
    enum CodingKeys: String, CodingKey { case l, k, n, pl, pn, c, pa, an }
    func kind(_ i: Int) -> Int { i < k.count ? k[i] : 2 }
}

/// Ready's cards, as the phone sends them (src/watch/cards.ts): what the rider can start, the routes that can be
/// added, and the ride profiles.
struct ReadyCards: Codable, Equatable {
    struct Route: Codable, Equatable { var id: String; var n: String; var m: Double; var asc: Double; var ol: [Int] }
    struct Card: Codable, Equatable, Identifiable { var id: String; var t: String; var n: String; var min: Double?; var sh: [Int]?; var rt: Route? }
    var cards: [Card]
    var routes: [[String]]
    var prof: [[String]]
    var pid: String
}

enum WatchConfig {
    /// The watch shows Waiting for iPhone after this long without a frame during a ride (milliseconds). The phone's
    /// side has the same number (src/watch/frame.ts, WATCH.waitMs); a test holds the two together.
    static let waitMs: Double = 5000
    /// The frame layout this watch app reads (src/watch/frame.ts, WATCH.version).
    static let frameVersion = 1
    /// The watch's own heart rate and speed count as live for this long (seconds).
    static let ownFreshS: Double = 10
    /// The splash (board 8): the ring draws itself in this long, and Ready follows at this time (seconds). Skipped
    /// whenever a ride is on, so it never delays a rider opening the app mid-ride.
    static let ringDrawS: Double = 0.7
    static let openingS: Double = 0.9
    /// A second request within this long of the first (seconds) is the same press arriving twice.
    static let sameRequestS: Double = 1.5
    /// A turn this close (metres) counts as reached, for its second tap.
    static let atTurnM: Double = 25
}

/// The ride's mode, fixed at Start. Step one has only "With iPhone"; "Watch only" is step two.
enum RideMode { case withIPhone, watchOnly }

/// One frame from the phone (src/watch/frame.ts, WatchFrame). Every field the phone may leave out is optional.
struct Frame: Decodable, Equatable {
    var v: Int
    var at: Double
    var seq: Int
    var st: String
    var pr: Bool?
    var im: Bool?
    var rt: Double
    var el: Double?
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
    var rdl: Bool?
    var lap: Int?
    var prof: String?
    var rdy: Ready?
    var rl: Double?
    var eta: Double?
    var lt: Lights?
    var nat: Bool?
    var mu: Music?
    var mv: Bool?
    var wp: [WPage]?
    var fv: [String: [String]]?
    var fl: [[String]]?
    var pos: [Double?]?
    var rid: String?
    var ptr: [Double]?
    var dg: Diag?
    var fin: End?
    var lk: Look?

    struct Zone: Decodable, Equatable { var by: String; var n: Int; var name: String; var col: String }
    struct Workout: Decodable, Equatable {
        var i: Int?; var n: Int?; var dur: Double?
        var name: String; var step: String; var low: Double; var high: Double; var unit: String
        var left: Double; var totalLeft: Double; var standing: String?; var next: String?; var held: Bool; var done: Bool; var say: String?; var set: Double?
    }
    struct Turn: Decodable, Equatable { var id: Int?; var kind: String; var inM: Double; var road: String?; var words: String; var near: Bool }
    struct Car: Decodable, Equatable { var eta: Double?; var n: Int; var lit: Int }
    struct Ready: Decodable, Equatable {
        struct W: Decodable, Equatable { var name: String; var mins: Double; var shape: [[Double]]; var notLoaded: Bool? }
        struct R: Decodable, Equatable { var name: String; var m: Double }
        var wk: W?; var rt: R?
    }
    struct Lights: Decodable, Equatable { var set: String? }
    struct Music: Decodable, Equatable { var t: String?; var a: String?; var p: Bool; var v: Double; var ok: Bool }
    /** A watch page (item 2): its id, its kind, and its fields. */
    struct WPage: Decodable, Equatable, Hashable { var id: String; var kind: String; var f: [String] }
    struct Diag: Decodable, Equatable { var n: Int; var s: Int }
    /** The watch's look (item 5 of 10 Dec): the map's look, and whether every screen is red. */
    struct Look: Decodable, Equatable { var m: String; var red: Bool }
    /** The ride just ended (board 16). */
    struct End: Decodable, Equatable { var at: Double; var how: String; var im: Bool; var rt: Double; var d: Double?; var asc: Double?; var pw: Double?; var hr: Double?; var dg: Diag? }

    static func read(_ text: String) -> Frame? {
        guard let data = text.data(using: .utf8), let f = try? JSONDecoder().decode(Frame.self, from: data) else { return nil }
        return f.v <= WatchConfig.frameVersion ? f : nil
    }
}

/// A number on a page, and whether it is live (white) or the last the phone sent (grey, board 14).
struct Reading { var value: Double?; var live: Bool }

/// The pages of a ride, in their circle: the phone's list for the profile ridden (item 2), music apart (board 7).
typealias WatchPage = Frame.WPage

@MainActor
final class RideModel: ObservableObject {
    static let shared: RideModel = {
        #if os(watchOS)
        if let p = Pictures.request { let m = RideModel(preview: true); Pictures.load(p, into: m); return m }
        #endif
        return RideModel()
    }()

    @Published private(set) var frame: Frame?
    @Published private(set) var frameAt: Date?
    @Published private(set) var phoneReachable = false
    @Published private(set) var now = Date()
    @Published var confirmingEnd = false
    @Published var page = 0
    @Published var showRemote = false
    /// The music page, to the far side of the ride pages from the Remote (board 7).
    @Published var showMusic = false
    @Published private(set) var music: Frame.Music?
    @Published var note: String?
    @Published var opened = false
    @Published var wristDown = false
    @Published var inFront = true {
        didSet { if inFront && !oldValue { splashIfDue() } }
    }
    /// The splash (11 Dec): every time Cockpit comes to the front with no ride on, unless it played in the last 30
    /// minutes; a tap skips it; never while a ride is on, and Start is never held by it. Since 14 Dec it holds for
    /// ReadyLogic.splashS counted from when the splash is actually on the screen (splashShown, from the view's appearing).
    private(set) var splashRun = 0
    func splashIfDue() {
        let last = UserDefaults.standard.object(forKey: "splashAt") as? Date
        guard !isPreview, ReadyLogic.shouldSplash(now: Date(), last: last, riding: riding) else { opened = true; return }
        UserDefaults.standard.set(Date(), forKey: "splashAt")
        opened = false
        splashRun += 1
        let run = splashRun
        DispatchQueue.main.asyncAfter(deadline: .now() + ReadyLogic.splashFallbackS) { [weak self] in if self?.splashRun == run { self?.opened = true } }
    }
    /// The splash is on the screen now: Ready follows after ReadyLogic.splashS.
    func splashShown() {
        let run = splashRun
        DispatchQueue.main.asyncAfter(deadline: .now() + ReadyLogic.splashS) { [weak self] in if self?.splashRun == run { self?.opened = true } }
    }
    let check = ButtonCheck()
    let isPreview: Bool
    /// The field outlined on the phone's picture of the watch.
    @Published var previewSelected: Int?
    /// Drawing the tap map for the phone's picture (WatchPicture), not the picture itself.
    @Published var previewHits = false

    /// Every screen red (Red night), and the map's look. Kept between openings, so the splash is red too.
    var red: Bool { frame?.lk?.red ?? UserDefaults.standard.bool(forKey: "redLook") }
    /// The map's look: the phone's latest word, else the last one heard (frames made while the phone's screens sleep,
    /// and the moments before the first frame, carry none).
    var mapLook: String { frame?.lk?.m ?? UserDefaults.standard.string(forKey: "mapLook") ?? (red ? "red" : "black") }

    // MARK: - Ready as a chooser (11 Dec)

    @Published var cards: ReadyCards? = UserDefaults.standard.data(forKey: "readyCards").flatMap { try? JSONDecoder().decode(ReadyCards.self, from: $0) }
    /// The card in view (turned with the crown), and the route added on the watch to a card ("-" for No route).
    @Published var cardIndex = 0
    @Published var addedRoute: [String: String] = [:]
    /// A list open over Ready: "routes" or "profiles".
    @Published var listing: String?
    var readyCards: [ReadyCards.Card] { cards?.cards.isEmpty == false ? cards!.cards : [ReadyCards.Card(id: "free", t: "free", n: "Free ride")] }
    var currentCard: ReadyCards.Card { let c = readyCards; return c[max(0, min(c.count - 1, cardIndex))] }
    /// The pictures mode may show a state without a phone.
    var pictureLink: ReadyLogic.Link?
    var readyLink: ReadyLogic.Link {
        if let p = pictureLink { return p }
        // Frames come every five seconds before a ride; twelve seconds without one means Cockpit is not open there.
        let fresh = frameAt.map { now.timeIntervalSince($0) < 12 } ?? false
        return ReadyLogic.link(framesFresh: fresh, reachable: phoneReachable)
    }
    func takeCards(_ c: ReadyCards) {
        let loadedBefore = cards?.cards.first { $0.t == "loaded" }
        cards = c
        if let d = try? JSONEncoder().encode(c) { UserDefaults.standard.set(d, forKey: "readyCards") }
        // A new choice on the phone is what Ready shows first.
        if c.cards.first(where: { $0.t == "loaded" }) != loadedBefore { cardIndex = 0 }
        cardIndex = min(cardIndex, max(0, c.cards.count - 1))
    }
    func turnCard(_ by: Int) { cardIndex = max(0, min(readyCards.count - 1, cardIndex + by)) }
    /// The route on a card: added on the watch, else the card's own.
    func routeName(_ card: ReadyCards.Card) -> String? {
        if let a = addedRoute[card.id] { return a == "-" ? nil : cards?.routes.first { $0.first == a }.map { $0.count > 1 ? $0[1] : "" } }
        return card.rt?.n
    }
    func chooseRoute(_ id: String) {
        addedRoute[currentCard.id] = id
        listing = nil
        link.command("route:\(id)", queueIfAway: true) { _ in }
    }
    func chooseProfile(_ id: String) {
        if var c = cards { c.pid = id; cards = c }
        listing = nil
        link.command("profile:\(id)", queueIfAway: true) { _ in }
    }

    /// The pictures mode (brief of 10 Dec, late night; Pictures.swift): a frame taken as from the phone, the map's
    /// roads, route and road ridden, and whether the phone is reached. Never reachable by a rider.
    var pictureScreen: String?
    func pictures(frame f: Frame, roads set: RoadSet, route: [[Double]], trail tr: [[Double]], reachable: Bool, page id: String?) {
        take(f)
        roads = set; routePts = route; trail = tr
        phoneReachable = reachable
        if let id = id { page = pages.firstIndex { $0.id == id } ?? 0 }
    }

    /// The phone's picture of the watch (item 6): a page as the watch draws it, with sample numbers.
    func preview(frame f: Frame, page id: String, selected: Int?, route: [[Double]], trail: [[Double]]) {
        frame = f; frameAt = Date(); now = Date()
        page = pages.firstIndex { $0.id == id } ?? 0
        previewSelected = selected
        routePts = route; self.trail = trail
    }

    /// The ride's mode, fixed at Start; nil with no ride.
    private(set) var mode: RideMode?
    private var ownState = "idle"
    private var ownStartedAt: Date?
    private var ownHeart: Double?
    private var ownHeartAt: Date?
    private var ownSpeed: Double?
    private var ownSpeedAt: Date?
    private var ownDistSince: Double = 0
    private var lastFix: CLLocation?
    private var lastRequestAt = Date.distantPast
    private var shownState = "idle"
    /// Per turn: the farthest it was seen (for the progress bar), and which of its taps have been given.
    private(set) var turnFrom: [Int: Double] = [:]
    private var turnTapped: [Int: Int] = [:]

    let workout = WorkoutSession()
    private let link = PhoneLink.shared
    private var timer: Timer?

    /// `preview`: the picture of the watch on the phone's Watch page, drawn by this same code with sample numbers; it
    /// starts no link, no clock and no workout.
    init(preview: Bool = false) {
        self.isPreview = preview
        if preview { opened = true; return }
        link.onFrame = { [weak self] f in Task { @MainActor in self?.take(f) } }
        link.onReach = { [weak self] r in Task { @MainActor in self?.phoneReachable = r } }
        link.onMusic = { [weak self] mu in Task { @MainActor in self?.music = mu } }
        link.onRoute = { [weak self] id, pts, tr in Task { @MainActor in self?.takeRoute(id, pts, tr) } }
        link.onRoads = { [weak self] lines in Task { @MainActor in self?.takeRoads(lines) } }
        workout.onHeart = { [weak self] bpm in Task { @MainActor in self?.heart(bpm) } }
        workout.onFix = { [weak self] l in Task { @MainActor in self?.fix(l) } }
        workout.onRequest = { [weak self] what in Task { @MainActor in self?.systemRequest(what) } }
        // What this watch has found it can send, remembered from earlier rides (15 Dec), so the phone lists it at once.
        if UserDefaults.standard.bool(forKey: Self.sentHeartKey) { link.gives = ["hr"] }
        link.start()
        timer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in Task { @MainActor in self?.tick() } }
        link.onCards = { [weak self] c in Task { @MainActor in self?.takeCards(c) } }
        splashIfDue()
    }

    // MARK: - What the pages read

    /// The phone's frame is current (from its screens, or from its own side while they sleep).
    var fresh: Bool { guard let at = frameAt else { return false }; return now.timeIntervalSince(at) * 1000 < WatchConfig.waitMs }
    /// The screens are asleep: the basics come from the phone's own side; the workout step and next turn are old.
    var screensAsleep: Bool { fresh && frame?.nat == true }
    /// The radar has just been lost: said on the whole screen for a few seconds, so a car's screen never gives way to a plain page as if the road were clear.
    private var radarLostAt: Date?
    var radarJustLost: Bool { fresh && frame?.rdl == true && (radarLostAt.map { now.timeIntervalSince($0) < 6 } ?? false) }
    var state: String { fresh ? (frame?.st ?? "idle") : ownState }
    var riding: Bool { state != "idle" }
    var practice: Bool { frame?.pr ?? false }
    var imperial: Bool { frame?.im ?? (Locale.current.measurementSystem == .us) }
    /// A ride with the iPhone, and nothing heard from it (board 14). The watch's clock carries the ride time on.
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
        // Counts on only while moving, so it stops with the phone's at an auto-pause.
        return f.rt + (st == "recording" && f.mv != false ? max(0, now.timeIntervalSince(at)) : 0)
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

    /// The ride pages, in a circle: the key numbers always; the workout step only while a workout runs; the next turn
    /// only while a route is followed.
    var pages: [WatchPage] {
        if let wp = frame?.wp {
            let list = wp.filter { $0.kind != "music" }.map { p -> WatchPage in
                var q = p
                for (slot, f) in localFieldsDict where slot.page == p.id && slot.place < q.f.count { q.f[slot.place] = f }
                return q
            }
            if !list.isEmpty { return list }
        }
        // Before the phone has said: the starting set (src/watch/pages.ts).
        var p: [WatchPage] = [WatchPage(id: "w-key", kind: "key", f: ["p3", "hr", "spd"])]
        if frame?.wk != nil { p.append(WatchPage(id: "w-workout", kind: "workout", f: [])) }
        if frame?.tn != nil || frame?.off == true { p.append(WatchPage(id: "w-turn", kind: "turn", f: [])) }
        p.append(WatchPage(id: "w-map", kind: "map", f: []))
        return p
    }
    /// The music page is shown unless the rider has hidden it.
    var musicShown: Bool { frame?.wp.map { $0.contains { $0.kind == "music" } } ?? true }
    /// Whether the ride pages show that Music lies to the side (25 Dec): only while music plays.
    var musicCue: Bool { SideCue.music(shown: musicShown, playing: music?.p) }
    var pageIndex: Int { let n = pages.count; return ((page % n) + n) % n }
    var pageKind: String { pages[pageIndex].kind }
    var currentPage: WatchPage { pages[pageIndex] }

    // MARK: - Fields, and choosing them on the watch (board 11)

    /// A field's name, text and unit, as the phone writes them.
    /// A field's name, reading and unit, and its short caption (src/watch/captions.ts) for places the name does not fit.
    func reading(_ id: String) -> (name: String, text: String, unit: String, short: String) {
        if let v = frame?.fv?[id], v.count >= 3 { return (v[0], v[1], v[2], v.count >= 4 ? v[3] : v[0]) }
        return (fieldName(id), "–", "", fieldName(id))
    }
    /// A page's large number: its first field; a power field with no power meter gives way to heart rate, then speed,
    /// so the large number is never empty.
    func mainField(of p: WatchPage) -> String {
        guard let first = p.f.first else { return "spd" }
        let power = ["power", "p3", "p5", "p10", "p30", "pctFtp", "wkg"]
        if power.contains(first), reading(first).text == "–" {
            return reading("hr").text != "–" ? "hr" : "spd"
        }
        return first
    }
    func fieldName(_ id: String) -> String { fieldList.first { $0.0 == id }?.1 ?? id }
    /// The watch's field list (the phone's own names), kept between openings.
    @Published private(set) var fieldList: [(String, String)] = (UserDefaults.standard.array(forKey: "fieldList") as? [[String]] ?? []).compactMap { $0.count >= 2 ? ($0[0], $0[1]) : nil }
    /// A field chosen here, shown at once while the phone takes it.
    @Published private var localFieldsDict: [Slot: String] = [:]
    struct Slot: Hashable { var page: String; var place: Int }
    @Published var choosing: Slot?
    func chooseField(_ slot: Slot, _ id: String) {
        localFieldsDict[slot] = id
        objectWillChange.send()
        choosing = nil
        link.command("field:\(slot.page):\(slot.place):\(id)", queueIfAway: true) { _ in }
    }

    // MARK: - The map (board 9): the route's outline, the road ridden, the roads round the rider

    @Published private(set) var routeId: String?
    @Published private(set) var routePts: [[Double]] = []
    @Published private(set) var trail: [[Double]] = []
    @Published private(set) var roads = RoadSet() { didSet { namedJoined = Self.joinNamed(roads.n) } }
    /// The named roads with the pieces of each street joined (the data cuts streets at its tile edges), for the names.
    private(set) var namedJoined: [RoadSet.NamedRoad] = []
    /// The banner shows the way back to the start (no route, and the rider asked for it). Nothing asks for it yet but
    /// the pictures mode: with no route the banner shows the ride.
    var backToStart = false
    private var routeAsked = Date.distantPast

    static func joinNamed(_ named: [RoadSet.NamedRoad]) -> [RoadSet.NamedRoad] {
        guard let first = named.first?.pts.first, first.count == 2 else { return named }
        let cosL = cos(first[0] * .pi / 180)
        func m(_ a: [Double]) -> CGPoint { CGPoint(x: a[1] * cosL * 111_320, y: a[0] * 110_540) }
        func back(_ p: CGPoint) -> [Double] { [Double(p.y) / 110_540, Double(p.x) / (cosL * 111_320)] }
        var groups: [String: (kind: Int, name: String, lines: [[CGPoint]])] = [:]
        var order: [String] = []
        for r in named where r.pts.count > 1 {
            let key = "\(r.kind)|\(r.name)"
            if groups[key] == nil { groups[key] = (r.kind, r.name, []); order.append(key) }
            groups[key]?.lines.append(r.pts.filter { $0.count == 2 }.map(m))
        }
        return order.flatMap { key -> [RoadSet.NamedRoad] in
            let g = groups[key]!
            return MapNames.join(g.lines).map { RoadSet.NamedRoad(kind: g.kind, name: g.name, pts: $0.map(back)) }
        }
    }

    func takeRoute(_ id: String, _ pts: [[Double]], _ tr: [[Double]]) {
        routeId = id; routePts = pts
        if trail.count < tr.count { trail = tr }
    }
    func takeRoads(_ set: RoadSet) { roads = set }
    func previewRoads(_ set: RoadSet) { roads = set }

    // MARK: - The map's zoom (brief of 10 Dec, late night)

    /// The rider's zoom: tap the map, then the crown zooms; tap twice to let it zoom by itself (MapLogic.swift).
    @Published var zoom = ZoomControl()
    /// The screen's size in points, for the zoom by itself (the phone's picture of the watch sets its own).
    var screenSize: CGSize = {
        #if os(watchOS)
        return WKInterfaceDevice.current().screenBounds.size
        #else
        return CGSize(width: 198, height: 242)
        #endif
    }()
    var autoZoom: MapZoom {
        MapLogic.autoZoom(turnInM: frame?.tn?.inM, size: screenSize, riderY: screenSize.height * MapLogic.riderShare)
    }
    var mapZoom: MapZoom { zoom.zoom(auto: autoZoom) }
    /// The pictures mode may hold a zoom still.
    var pictureZoom: MapZoom?
    var pictureScale = false
    /// Which of the two ways of naming streets (Todd to choose, 11 Dec): "a" a little more, "b" more.
    var nameVariant = "a"
    var mapZoomShown: MapZoom { pictureZoom ?? mapZoom }
    func mapTapped() { zoom.tap(Date()) }
    func mapTappedTwice() { zoom.doubleTap() }
    func mapGesture() { zoom.gestureStep(auto: autoZoom, turn: frame?.tn?.id) }
    /// A click of the crown on the map page: zooms while the map was just tapped; otherwise false (it turns the page).
    func mapCrown(_ by: Int) -> Bool {
        guard pageKind == "map", zoom.crownZooms(Date()) else { return false }
        // Each click of the crown is felt on the wrist (the crown's own detents); a click past Far or Near does nothing.
        zoom.crown(by, auto: autoZoom, turn: frame?.tn?.id, now: Date())
        return true
    }

    // MARK: - The end of a ride (board 16)

    @Published private(set) var dismissedEnd: Double = UserDefaults.standard.double(forKey: "dismissedEnd")
    var rideEnd: Frame.End? {
        guard !riding, let e = frame?.fin, e.at > dismissedEnd, Date().timeIntervalSince1970 * 1000 - e.at < 30 * 60 * 1000 else { return nil }
        return e
    }
    func dismissEnd() { if let e = frame?.fin { dismissedEnd = e.at; UserDefaults.standard.set(e.at, forKey: "dismissedEnd") } }
    func turn(_ by: Int) { let n = pages.count; page = ((page + by) % n + n) % n }

    // MARK: - The buttons

    /// Start: the on-screen button, double tap, the Action button's first press, or Siri.
    func start(from source: String) {
        check.request(source, what: "start", model: self)
        guard !riding else { return }
        opened = true
        guard phoneReachable else {
            note = "Open Cockpit on your iPhone, then press Start. Riding with the watch alone comes in a later version."
            return
        }
        note = nil
        mode = .withIPhone
        ownState = "recording"; ownStartedAt = Date(); ownDistSince = 0
        frameAt = nil; frame = nil
        workout.start()
        // Start rides the card in view (11 Dec): the phone loads it, then starts. With no cards yet, plain Start.
        let card = currentCard
        let what = cards == nil ? "start" : "ride:\(card.id)|\(addedRoute[card.id] ?? "")"
        link.command(what, queueIfAway: false) { [weak self] reply in
            Task { @MainActor in
                guard let self else { return }
                self.check.reached(reply)
                if reply.reached && reply.ok { return }
                // Cockpit was closed on the phone (or could not be reached): nothing is recording, so nothing is shown as riding.
                self.ownState = "idle"; self.ownStartedAt = nil; self.mode = nil
                self.workout.end()
                self.note = reply.reached ? "Cockpit on your iPhone has been closed. Open it, then press Start." : "Your iPhone could not be reached. Open Cockpit on it, then press Start."
            }
        }
    }

    func pause(from source: String) {
        check.request(source, what: "pause", model: self)
        guard state == "recording" else { return }
        if check.dontAct { check.note("Cockpit did not act on it (Don't act is on)."); return }
        ownState = "paused"
        workout.pause()
        tap(.paused); shownState = "paused"
        link.command("pause", queueIfAway: true) { [weak self] r in Task { @MainActor in self?.check.reached(r) } }
    }

    func resume(from source: String) {
        check.request(source, what: "resume", model: self)
        guard state == "paused" else { return }
        if check.dontAct { check.note("Cockpit did not act on it (Don't act is on)."); return }
        ownState = "recording"
        workout.resume()
        tap(.resumed); shownState = "recording"
        link.command("resume", queueIfAway: true) { [weak self] r in Task { @MainActor in self?.check.reached(r) } }
    }

    func pauseOrResume(from source: String) {
        if state == "paused" { resume(from: source) } else if state == "recording" { pause(from: source) } else { start(from: source) }
    }

    /// END RIDE asks once (board 13), and is offered only while paused; this is the answer "yes".
    func end() {
        confirmingEnd = false
        guard state == "paused" else { return }
        link.command("end", queueIfAway: true) { _ in }
        finish()
    }

    func lap() { if state == "recording" { link.command("lap", queueIfAway: true) { _ in } } }
    /// The phone's page, from the Remote. Felt on the wrist once the phone answers that it has it and its screens are
    /// awake to turn (25 Dec); with no answer nothing is felt.
    func phonePage(_ by: Int) {
        guard riding else { return }
        link.command(by > 0 ? "next" : "prev", queueIfAway: false) { [weak self] r in
            guard r.reached, r.ok, r.awake else { return }
            Task { @MainActor in self?.tap(.phonePage) }
        }
    }
    func lights() { link.command("lights", queueIfAway: false) { _ in } }
    /// The music page's buttons: play or pause, next, previous, volume down and up. The phone does them at once.
    func musicButton(_ what: String) { link.command("music:\(what)", queueIfAway: false) { _ in } }

    /// The Action button's first press (Settings, Action Button, Workout, Cockpit).
    func actionStart() {
        start(from: "Action button, first press")
        // Apple asks that a workout session is running within 30 seconds of the Action button starting the app.
        if !workout.running { workout.start() }
    }
    func actionNext() { pauseOrResume(from: "Action button, a later press") }
    func actionPause() { pause(from: "Action and side buttons together (Apple's pause request)") }
    func actionResume() { resume(from: "Action and side buttons together (Apple's resume request)") }

    /// The watch's own request to pause or resume Cockpit's workout (the Digital Crown and side button together, on
    /// watches that pass that on), or the watch changing the workout's state by itself.
    private func systemRequest(_ what: SessionRequest) {
        switch what {
        case .pauseOrResume:
            guard Date().timeIntervalSince(lastRequestAt) > WatchConfig.sameRequestS else { return }
            lastRequestAt = Date()
            pauseOrResume(from: "Digital Crown and side button together (the watch's pause-or-resume request)")
        case .changedByWatch(let paused):
            check.request("The watch \(paused ? "paused" : "resumed") Cockpit's workout by itself", what: paused ? "pause" : "resume", model: self)
            guard !check.dontAct, Date().timeIntervalSince(lastRequestAt) > WatchConfig.sameRequestS else { return }
            lastRequestAt = Date()
            if paused { pause(from: "the watch") } else { resume(from: "the watch") }
        }
    }

    /// Cockpit on the iPhone started a ride and opened this app for it.
    func openedByPhone() {
        opened = true
        mode = .withIPhone
        if ownState == "idle" { ownState = "recording"; ownStartedAt = Date() }
        workout.start()
    }

    // MARK: - What arrives

    private func take(_ f: Frame) {
        if let old = frame, f.seq < old.seq, f.at < old.at, old.nat == f.nat { return }
        let wasIdle = !riding
        let before = frame
        frame = f; frameAt = Date(); now = Date()
        zoom.turnNow(f.tn?.id)
        if let mu = f.mu { music = mu }
        if let lk = f.lk, lk.red != UserDefaults.standard.bool(forKey: "redLook") { UserDefaults.standard.set(lk.red, forKey: "redLook") }
        if let lk = f.lk, lk.m != UserDefaults.standard.string(forKey: "mapLook") { UserDefaults.standard.set(lk.m, forKey: "mapLook") }
        if let fl = f.fl {
            fieldList = fl.compactMap { $0.count >= 2 ? ($0[0], $0[1]) : nil }
            UserDefaults.standard.set(fl, forKey: "fieldList")
        }
        // A field chosen here, once the phone has it, needs no local copy.
        if let wp = f.wp {
            for (slot, id) in localFieldsDict where wp.contains(where: { $0.id == slot.page && slot.place < $0.f.count && $0.f[slot.place] == id }) { localFieldsDict[slot] = nil }
        }
        if f.st != "idle", let p = f.pos, p.count >= 2, let la = p[0], let lo = p[1] {
            if trail.last.map({ abs($0[0] - la) + abs($0[1] - lo) > 0.00005 }) ?? true { trail.append([la, lo]) }
            if trail.count > 3000 { trail = stride(from: 0, to: trail.count, by: 2).map { trail[$0] } }
        }
        // The route's outline comes apart from the frames; ask again if it has not come.
        if (f.rid ?? "") != (routeId ?? ""), Date().timeIntervalSince(routeAsked) > 10 {
            routeAsked = Date()
            if f.rid == nil { routeId = nil; routePts = [] } else { link.command("route?", queueIfAway: false) { _ in } }
        }
        // A ride on: no splash.
        if f.st != "idle" { opened = true }
        ownDistSince = 0
        if f.st != "idle" { ownState = f.st }
        check.sawFrame()
        if f.st != "idle" && wasIdle {
            // A ride under way on the phone: the watch rides with it.
            mode = .withIPhone
            trail = []; roads = RoadSet()
            if ownStartedAt == nil { ownStartedAt = Date().addingTimeInterval(-(f.el ?? f.rt)) }
            if !isPreview { workout.start() }
        } else if f.st == "idle" && ownState != "idle" {
            // The ride ended on the phone (perhaps while the two were apart): the watch ends with it.
            finish()
        }
        taps(before, f)
        if page >= pages.count { page = 0 }
        updateTile()
    }

    /// The wrist taps for what the frame tells of (Haptics.swift holds the table).
    private func taps(_ old: Frame?, _ f: Frame) {
        if f.st != shownState {
            if shownState == "recording" && f.st == "paused" { tap(.paused) }
            if shownState == "paused" && f.st == "recording" { tap(.resumed) }
            shownState = f.st
        }
        guard f.st != "idle", let old = old else { return }
        if let a = old.wk?.i, let b = f.wk?.i, a != b, f.nat != true { tap(.stepChange) }
        if let t = f.tn, let id = t.id, f.nat != true {
            turnFrom[id] = max(turnFrom[id] ?? 0, t.inM)
            let given = turnTapped[id] ?? 0
            if t.near && given < 1 { tap(.turnAhead); turnTapped[id] = 1 }
            if t.inM <= WatchConfig.atTurnM && given < 2 { tap(.turnNow); turnTapped[id] = 2 }
        }
        if (f.car?.n ?? 0) > (old.car?.n ?? 0) { tap(.carBehind) }
        if f.rdl != true { radarLostAt = nil } else if old.rdl != true { radarLostAt = Date() }
        if f.off == true && old.off != true { tap(.offRoute) }
    }

    private func tap(_ t: Tap) { Haptics.play(t) }

    // MARK: - The watch-face tile (board 17)

    private var tileShown: TileState?
    private var tileReloadAt = Date.distantPast
    /// Writes what the tile shows and asks for a fresh tile when it changes: at once for a start, pause, end or a new
    /// workout; for the distance, at most once a minute.
    func updateTile() {
        let w = frame?.rdy?.wk
        let st = state
        let t = TileState(riding: st != "idle", paused: st == "paused", rideSecs: rideTime, at: Date(), dist: distance, imperial: imperial,
                          name: w?.name, mins: w?.mins, notLoaded: w?.notLoaded == true)
        let old = tileShown
        let big = old == nil || old!.riding != t.riding || old!.paused != t.paused || old!.name != t.name || old!.notLoaded != t.notLoaded
        guard big || Date().timeIntervalSince(tileReloadAt) > 60 else { return }
        t.write()
        tileShown = t; tileReloadAt = Date()
        WidgetCenter.shared.reloadTimelines(ofKind: TileState.kind)
    }

    private func finish() {
        ownState = "idle"; ownStartedAt = nil; mode = nil; ownDistSince = 0; page = 0; showRemote = false; showMusic = false
        confirmingEnd = false; turnFrom = [:]; turnTapped = [:]; shownState = "idle"
        workout.end()
        updateTile()
    }

    /// Set once this watch's own workout has given a heart rate: from then on it tells the phone it can send one.
    private static let sentHeartKey = "givesHeartRate"
    private func heart(_ bpm: Double) {
        ownHeart = bpm; ownHeartAt = Date()
        if !link.gives.contains("hr") { UserDefaults.standard.set(true, forKey: Self.sentHeartKey); link.gives = ["hr"] }
        // Offered to the phone as one more heart-rate source, under the watch's own name; where another device gives
        // heart rate too, the rider chooses.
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
        if riding && !fresh && shownState != ownState {
            if shownState == "recording" && ownState == "paused" { tap(.paused) }
            if shownState == "paused" && ownState == "recording" { tap(.resumed) }
            shownState = ownState
        }
    }
}
