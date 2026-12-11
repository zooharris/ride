import Foundation
import CoreGraphics

/*
 The watch map's rules (brief of 10 Dec, late night), kept apart from the drawing so they can be tested on their own
 (ios/App/WatchTests/main.swift, run on the build machine): which roads are drawn at each zoom and how, the street
 names (abbreviated as road signs are, at most four, never overlapping anything), the zoom by itself and by the rider,
 and the corner the watch keeps for its own clock.

 Road kinds, as the phone sends them (src/watch/roads.ts): 0 main roads, 1 connecting roads, 2 residential streets,
 3 driveways, parking aisles and service roads, 4 trails and bike paths.
 */

enum MapZoom: Int, CaseIterable, Comparable {
    case far = 0, middle, near
    /// How much ground the screen's width shows (metres): about 2 miles, 0.6 mile and 0.2 mile.
    var acrossM: Double { [3200, 1000, 320][rawValue] }
    static func < (a: MapZoom, b: MapZoom) -> Bool { a.rawValue < b.rawValue }
    func step(_ by: Int) -> MapZoom { MapZoom(rawValue: max(0, min(2, rawValue + by))) ?? self }
}

/// How one kind of road is drawn at one zoom: its width in points (the same at every zoom, so zooming in spreads the
/// roads apart), whether it has an edge (main roads only), dashed or not, and how strong its color is.
struct RoadStyle: Equatable {
    var width: CGFloat
    var edge: CGFloat = 0
    var dashed = false
    var faint = false
}

enum MapLogic {
    /// The rider's pointer sits this far down the screen, so most of the map lies ahead.
    static let riderShare: CGFloat = 0.66

    // MARK: What is drawn, by zoom (the brief's table)

    static func style(kind: Int, zoom: MapZoom, ridden: Bool = false) -> RoadStyle? {
        switch (kind, zoom) {
        case (0, _): return RoadStyle(width: 4.5, edge: 1.2)
        case (1, .far): return RoadStyle(width: 1.6)
        case (1, _): return RoadStyle(width: 2.6)
        case (2, .far): return nil
        case (2, .middle): return RoadStyle(width: 1.1, faint: true)
        case (2, .near): return RoadStyle(width: 1.8)
        case (3, .near): return RoadStyle(width: 0.6, faint: true)
        case (3, _): return nil
        case (4, .far): return ridden ? RoadStyle(width: 1.6, dashed: true) : nil
        case (4, .middle): return RoadStyle(width: 1.3, dashed: true)
        case (4, .near): return RoadStyle(width: 1.8, dashed: true)
        default: return nil
        }
    }

    /// The order roads are drawn in, smallest first, so main roads lie on top.
    static let drawOrder = [3, 2, 4, 1, 0]

    // MARK: Street names

    /// A name as a road sign writes it: Street St, Road Rd, Avenue Ave, Parkway Pkwy, Highway Hwy and the like.
    static func abbreviate(_ name: String) -> String {
        let words: [String: String] = [
            "Street": "St", "Road": "Rd", "Avenue": "Ave", "Parkway": "Pkwy", "Highway": "Hwy", "Boulevard": "Blvd",
            "Drive": "Dr", "Lane": "Ln", "Court": "Ct", "Place": "Pl", "Terrace": "Ter", "Circle": "Cir", "Square": "Sq",
            "Trail": "Trl", "Turnpike": "Tpke", "Expressway": "Expy", "Freeway": "Fwy", "Mount": "Mt", "Saint": "St",
            "North": "N", "South": "S", "East": "E", "West": "W", "Northeast": "NE", "Northwest": "NW", "Southeast": "SE",
            "Southwest": "SW", "Center": "Ctr", "Crossing": "Xing", "Heights": "Hts", "Junction": "Jct", "Point": "Pt",
        ]
        return name.split(separator: " ").map { w in words[String(w)] ?? String(w) }.joined(separator: " ")
    }

    struct LabelCandidate {
        var name: String
        var kind: Int
        /// Where the name may sit: places along the road's visible part, best first.
        var spots: [CGPoint]
        var size: CGSize
        /// How much of the road shows on the screen (points): longer roads are named first.
        var shown: CGFloat
        /// Drawn in the lighter, smaller style (residential streets, 13 points).
        var small = false
    }
    struct PlacedLabel: Equatable { var name: String; var rect: CGRect; var small = false }

    /// At most `max` names, main roads first, then connecting, then residential, longest shown first; each where it
    /// overlaps nothing already there (another name, the turn pill, the foot band, the pointer, the page dots, the
    /// clock) and stays inside the screen. A name with no room is left out, never shrunk; a name is never shown twice.
    static func placeLabels(_ cands: [LabelCandidate], obstacles: [CGRect], bounds: CGRect, max: Int = 4, pad: CGFloat = 3) -> [PlacedLabel] {
        var out: [PlacedLabel] = []
        var taken = obstacles
        let order = cands.sorted { ($0.kind, -$0.shown) < ($1.kind, -$1.shown) }
        for c in order where out.count < max && !out.contains(where: { $0.name == c.name }) {
            for s in c.spots {
                let r = CGRect(x: s.x - c.size.width / 2, y: s.y - c.size.height / 2, width: c.size.width, height: c.size.height)
                guard bounds.contains(r) else { continue }
                if taken.contains(where: { $0.insetBy(dx: -pad, dy: -pad).intersects(r) }) { continue }
                out.append(PlacedLabel(name: c.name, rect: r, small: c.small))
                taken.append(r)
                break
            }
        }
        return out
    }

    /// How many names a map may show (Todd, 11 Dec): variant "a", a little more (six), or "b", more (eight).
    static func nameLimit(_ variant: String) -> Int { variant == "b" ? 8 : 6 }

    // MARK: Zoom by itself

    /// How far ahead the screen shows at a zoom (metres), with the rider in the lower third.
    static func aheadM(_ z: MapZoom, size: CGSize, riderY: CGFloat) -> Double {
        z.acrossM / Double(size.width) * Double(riderY) * 0.85
    }

    /// The map keeps the next turn in view, never wider than Far, and prefers Middle; once the turn fits the Near view,
    /// it goes to Near. With no turn (no route, or past the last), Middle.
    static func autoZoom(turnInM: Double?, size: CGSize, riderY: CGFloat) -> MapZoom {
        guard let d = turnInM else { return .middle }
        if d <= aheadM(.near, size: size, riderY: riderY) { return .near }
        if d <= aheadM(.middle, size: size, riderY: riderY) { return .middle }
        return .far
    }

    // MARK: The watch's own clock

    /// The share of the screen's width the clock's corner takes (generous on the smallest watch).
    static let clockShare: CGFloat = 0.34

    /// The corner at the top right where the watch draws its clock, on every watch size: nothing of Cockpit's may sit
    /// there. From the watch's top safe area and the width the clock takes (measured from the simulator's pictures).
    static func clockBox(size: CGSize, topInset: CGFloat) -> CGRect {
        // Measured in the simulator's pictures (11 Dec): the clock's foot is at about 12% of the height on the 40 mm
        // watch and 14% on the 49 mm; 15% leaves room on both.
        let h = Swift.max(topInset, size.height * 0.15)
        let w = size.width * clockShare
        return CGRect(x: size.width - w, y: 0, width: w, height: h)
    }

    // MARK: A scale for the rider's zoom

    /// A bar of a round length, about a third of the screen's width, and its words ("1/4 mi", "500 ft", "200 m").
    static func scale(_ z: MapZoom, width: CGFloat, imperial: Bool) -> (points: CGFloat, words: String) {
        let mpp = z.acrossM / Double(width), want = Double(width) / 3 * mpp
        let steps: [(Double, String)] = imperial
            ? [(15.24, "50 ft"), (30.48, "100 ft"), (60.96, "200 ft"), (152.4, "500 ft"), (402.3, "1/4 mi"), (804.7, "1/2 mi"), (1609.3, "1 mi")]
            : [(20, "20 m"), (50, "50 m"), (100, "100 m"), (200, "200 m"), (500, "500 m"), (1000, "1 km")]
        let pick = steps.last(where: { $0.0 <= want }) ?? steps[0]
        return (CGFloat(pick.0 / mpp), pick.1)
    }
}

/// The rider's zoom (brief of 10 Dec, late night). Tap the map: the crown then zooms, a step for each click, and after a
/// few seconds without turning it goes back to turning pages. A zoom the rider chose holds until the next turn is
/// passed, or until the rider taps the map twice, when the map zooms by itself again.
struct ZoomControl: Equatable {
    static let crownIdleS: TimeInterval = 4
    /// The zoom the rider chose, and the turn it was chosen before (nil: zooming by itself).
    private(set) var chosen: MapZoom?
    private(set) var chosenAtTurn: Int?
    /// Until when the crown zooms instead of turning pages.
    private(set) var crownUntil: Date?

    func crownZooms(_ now: Date) -> Bool { crownUntil.map { now < $0 } ?? false }
    func zoom(auto: MapZoom) -> MapZoom { chosen ?? auto }

    mutating func tap(_ now: Date) { crownUntil = now.addingTimeInterval(Self.crownIdleS) }
    mutating func doubleTap() { chosen = nil; chosenAtTurn = nil; crownUntil = nil }
    /// A click of the crown while it zooms (+1 nearer, -1 farther). Returns whether it changed the zoom.
    @discardableResult
    mutating func crown(_ by: Int, auto: MapZoom, turn: Int?, now: Date) -> Bool {
        guard crownZooms(now) else { return false }
        crownUntil = now.addingTimeInterval(Self.crownIdleS)
        let from = chosen ?? auto, to = from.step(by)
        chosen = to; chosenAtTurn = turn
        return to != from
    }
    /// Double tap with finger and thumb on the map page: one step nearer, and from Near back to Far.
    mutating func gestureStep(auto: MapZoom, turn: Int?) {
        let from = chosen ?? auto
        chosen = from == .near ? .far : from.step(1); chosenAtTurn = turn
    }
    /// The next turn now: once the turn the zoom was chosen before has been passed, the map zooms by itself again.
    mutating func turnNow(_ turn: Int?) {
        if chosen != nil, turn != chosenAtTurn { chosen = nil; chosenAtTurn = nil }
    }
}
