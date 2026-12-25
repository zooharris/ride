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

// MARK: - The watch's own clock, and the colored edge that makes room for it (25 Dec)

/*
 The watch draws its own clock at the top right of every screen, always white. Nothing of Cockpit's may sit under it,
 and the colored edge round a screen must not run through its digits. Until 25 Dec one generous corner, sized for the
 smallest watch, was cut out of the edge on every watch as a plain rectangle; now the clock's real extent on each watch
 is used, and the edge follows the screen's rounded corner and ends in round tips just short of the digits.
 */
enum ClockCorner {
    /// The clock at its widest on one watch, in points: its left side and right side measured from the screen's right
    /// edge, its top and foot from the screen's top. Measured in the simulator's pictures of 25 Dec at 10:10 to 10:24;
    /// the left side has 3.5 points more for each narrow 1 in the time pictured, for a time such as 20:08.
    struct Seen { var screen: CGSize; var left: CGFloat; var right: CGFloat; var top: CGFloat; var foot: CGFloat }
    static let seen: [Seen] = [
        Seen(screen: CGSize(width: 162, height: 197), left: 55, right: 10.5, top: 10, foot: 21),  // 40 mm
        Seen(screen: CGSize(width: 176, height: 215), left: 56.5, right: 12.5, top: 15, foot: 26),  // 41 mm
        Seen(screen: CGSize(width: 187, height: 223), left: 58, right: 14, top: 17, foot: 28),  // 42 mm
        Seen(screen: CGSize(width: 184, height: 224), left: 57, right: 11.5, top: 13.5, foot: 25),  // 44 mm
        Seen(screen: CGSize(width: 198, height: 242), left: 60, right: 13.5, top: 17.5, foot: 29),  // 45 mm
        Seen(screen: CGSize(width: 208, height: 248), left: 60.5, right: 16, top: 20, foot: 31.5),  // 46 mm
        Seen(screen: CGSize(width: 211, height: 257), left: 62.5, right: 17.5, top: 22.5, foot: 34),  // 49 mm
    ]

    /// Where the watch draws its clock, at its widest, on a screen of this size. The one place that says so.
    static func clock(_ size: CGSize) -> CGRect {
        func off(_ s: Seen) -> CGFloat { abs(s.screen.width - size.width) + abs(s.screen.height - size.height) }
        var s = seen[0]
        for one in seen where off(one) < off(s) { s = one }
        let f: CGFloat = size.width / s.screen.width
        return CGRect(x: size.width - s.left * f, y: s.top * f, width: (s.left - s.right) * f, height: (s.foot - s.top) * f)
    }

    /// The room a line beside the clock leaves at the screen's right: the clock at its widest (20:08) and a point of air;
    /// 4.5 points of air on the 12-hour clock. The longest workout captions fit in what is left (src/watch/captions.test.ts).
    static func keepClear(_ size: CGSize) -> CGFloat { size.width - clock(size).minX + 1 }

    /// With at least this much black between the line and the digits, the line runs on past the clock, unbroken.
    static let clear: CGFloat = 2
    /// Where the line does stop, how far short of the digits it ends: enough to be read as a gap, not as a flaw.
    static let air: CGFloat = 3.5

    /// The middle of the edge's line, clockwise from the left end of the top right corner, as closely spaced points:
    /// the screen's own rounded corners (Apple's continuous corner, the curve RoundedRectangle draws).
    static func outline(_ size: CGSize, radius r: CGFloat, inset i: CGFloat) -> [CGPoint] {
        let curves: [[(CGFloat, CGFloat)]] = [
            [(1.52866471, 0), (1.08849323, 0), (0.86840689, 0), (0.63149379, 0.07491139)],
            [(0.63149379, 0.07491139), (0.37282383, 0.16905956), (0.16905956, 0.37282383), (0.07491139, 0.63149379)],
            [(0.07491139, 0.63149379), (0, 0.86840689), (0, 1.08849323), (0, 1.52866471)],
        ]
        var q: [(CGFloat, CGFloat)] = []
        for c in curves {
            for n in 0...24 where n > 0 || q.isEmpty {
                let t = CGFloat(n) / 24, u = 1 - t
                let share: [CGFloat] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]
                var x: CGFloat = 0, y: CGFloat = 0
                for j in 0...3 { x += share[j] * c[j].0; y += share[j] * c[j].1 }
                q.append((x, y))
            }
        }
        let x0 = i, y0 = i, x1 = size.width - i, y1 = size.height - i, back = Array(q.reversed())
        var turns: [CGPoint] = q.map { CGPoint(x: x1 - $0.0 * r, y: y0 + $0.1 * r) }
        turns += back.map { CGPoint(x: x1 - $0.0 * r, y: y1 - $0.1 * r) }
        turns += q.map { CGPoint(x: x0 + $0.0 * r, y: y1 - $0.1 * r) }
        turns += back.map { CGPoint(x: x0 + $0.0 * r, y: y0 + $0.1 * r) }
        var out: [CGPoint] = []
        for n in turns.indices {
            let a = turns[n], b = turns[(n + 1) % turns.count], m = max(1, Int(hypot(b.x - a.x, b.y - a.y) * 2))
            for t in 0..<m { let f = CGFloat(t) / CGFloat(m); out.append(CGPoint(x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f)) }
        }
        return out
    }

    /// The edge as drawn: the middle of its line, from just past the clock round to just before it; closed, all the way
    /// round, where the clock already sits clear inside the corner. `width` is the line's width.
    static func edge(_ size: CGSize, radius: CGFloat, width: CGFloat) -> (points: [CGPoint], closed: Bool) {
        let all = outline(size, radius: radius - width / 2, inset: width / 2), c = clock(size)
        func near(_ p: CGPoint, _ space: CGFloat) -> Bool {
            let dx: CGFloat = max(c.minX - p.x, 0, p.x - c.maxX), dy: CGFloat = max(c.minY - p.y, 0, p.y - c.maxY)
            return hypot(dx, dy) < space + width / 2
        }
        guard all.contains(where: { near($0, clear) }), let first = all.firstIndex(where: { near($0, air) }), let last = all.lastIndex(where: { near($0, air) }) else { return (all, true) }
        return (Array(all[(last + 1)...]) + Array(all[..<first]), false)
    }
}

// MARK: - The cue that something lies to the side (25 Dec, evening)

/*
 A small still arrowhead in the margin at the screen's edge: the Remote lies to the left of the ride pages, Music to the
 right, and from each of those the ride pages lie back the other way. An arrowhead, not a dot or a bar, so it is never
 read as one more of the page dots, which mean up and down. It stands between the colored edge and the page's own
 margin (30 board points), level on both sides, always below the page dots.
 */
enum SideCue {
    static let width: CGFloat = 8, height: CGFloat = 20, line: CGFloat = 4, inset: CGFloat = 11, middle: CGFloat = 290
    /// The points of the arrowhead: its open ends and, between them, its tip, which is toward the screen's edge.
    static func points(_ size: CGSize, k: CGFloat, left: Bool) -> [CGPoint] {
        let y = middle * k, tip = (inset + line / 2) * k, back = tip + (width - line / 2) * k
        let at = { (x: CGFloat) in left ? x : size.width - x }
        return [CGPoint(x: at(back), y: y - height / 2 * k), CGPoint(x: at(tip), y: y), CGPoint(x: at(back), y: y + height / 2 * k)]
    }
    /// All it covers, its line's thickness included.
    static func rect(_ size: CGSize, k: CGFloat, left: Bool) -> CGRect {
        let p = points(size, k: k, left: left)
        return CGRect(x: min(p[0].x, p[1].x), y: p[0].y, width: abs(p[0].x - p[1].x), height: p[2].y - p[0].y).insetBy(dx: -line / 2 * k, dy: -line / 2 * k)
    }
    /// The page dots (Pages.swift, PageDots): all they cover with this many pages.
    static func dots(_ size: CGSize, k: CGFloat, count: Int) -> CGRect {
        CGRect(x: size.width - 16 * k, y: 150 * k, width: 7 * k, height: CGFloat(16 + 12 * max(0, count - 1)) * k)
    }
    /// Music's cue: only while music plays, and never when the rider has hidden the Music page.
    static func music(shown: Bool, playing: Bool?) -> Bool { shown && playing == true }
}

// MARK: - The dark band across the top of the car page (25 Dec, evening)

/*
 The watch draws its clock white, which cannot be read on the car page's amber. A dark band runs across the top, flush
 with the top and the sides, as on the map page and as tall as the map's one-line banner. The band and the page's dark
 outline are one color and one shape: at each side the band turns down into the outline in a round inner corner.
 */
enum CarBand {
    /// The round inner corner where the band turns down into the outline (board points).
    static let corner: CGFloat = 40
    static func foot(_ size: CGSize) -> CGFloat { MapBanner.height(size: size, twoLines: false) }
    /// The band down to `foot`, with its two inner corners, and what lies between the outline and the glass beside them.
    static func path(_ size: CGSize, k: CGFloat, foot: CGFloat) -> CGPath {
        let r = corner * k, end = foot + r
        // The outline's inner side, down the left of the screen (ScreenEdge: 98 less its width, 5).
        let side = ClockCorner.outline(size, radius: 93 * k, inset: 5 * k).filter { $0.x < size.width / 2 && $0.y < size.height / 2 && $0.y >= end }.sorted { $0.y < $1.y }
        let x = side.first?.x ?? 5 * k
        let p = CGMutablePath()
        p.addRect(CGRect(x: 0, y: 0, width: size.width, height: foot))
        for left in [true, false] {
            let at = { (px: CGFloat, py: CGFloat) in CGPoint(x: left ? px : size.width - px, y: py) }
            // Drawn round the same way on both sides, as one shape with the band (each piece overlaps it a little).
            var q: [CGPoint] = [at(0, foot - 1), at(x + r, foot - 1), at(x + r, foot)]
            for n in 1...16 { let a = CGFloat(n) / 16 * .pi / 2; q.append(at(x + r - r * sin(a), foot + r - r * cos(a))) }
            // Beside the corner's last curve: nothing amber between the outline and the glass.
            q += side.filter { $0.x > 5.05 * k }.map { at($0.x - 2.5 * k, $0.y) }
            q.append(at(0, side.last(where: { $0.x > 5.05 * k })?.y ?? end))
            p.addLines(between: left ? q : q.reversed()); p.closeSubpath()
        }
        return p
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

// MARK: - The top banner and street names to the approved proof (brief of 11 Dec, afternoon)

/*
 Sizes here are the proof's (Fable's design proofs, sheets J, O, P and Q, approved by Todd), given in the proof's
 picture pixels on the largest watch (422 by 514 pixels, two to the point) and scaled to each watch by its width:
 `MapNames.px(v, width:)` turns them into points.
 */
enum MapBanner {
    /// The middle of the watch's own clock's digits, from the top (points), measured in the simulator's pictures on the
    /// 40 mm watch (15.5 of 197 points) and the 49 mm (28 of 257), and taken in proportion between them.
    static func clockMid(height h: CGFloat) -> CGFloat { 15.5 + (h - 197) * (12.5 / 60) }
    /// The banner's height: two lines with a turn (or off route, or back to start), one slim line with none.
    static func height(size: CGSize, twoLines: Bool) -> CGFloat {
        clockMid(height: size.height) + MapNames.px(twoLines ? 76 : 28, width: size.width)
    }
}

enum MapNames {
    /// The proof's picture pixels on this watch, in points.
    static func px(_ v: CGFloat, width: CGFloat) -> CGFloat { v * width / 422 }

    // MARK: Joining the pieces of one street

    /// The map data cuts a street into pieces at its tile edges, where neighbouring pieces overlap or nearly meet. A
    /// piece lying along a longer one (a repeat, or the other half of a divided road) is dropped; a piece that starts on
    /// or near another's end and carries on the same way (turning less than 60 degrees) is joined to it. Points in metres.
    static func join(_ pieces: [[CGPoint]], tol: CGFloat = 15) -> [[CGPoint]] {
        func segD(_ p: CGPoint, _ a: CGPoint, _ b: CGPoint) -> CGFloat {
            let vx = b.x - a.x, vy = b.y - a.y, l2 = max(1e-9, vx * vx + vy * vy)
            let t = max(0, min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / l2))
            return hypot(p.x - a.x - t * vx, p.y - a.y - t * vy)
        }
        func dPoly(_ p: CGPoint, _ q: [CGPoint]) -> CGFloat {
            var d = CGFloat.infinity
            for i in 1..<q.count { d = min(d, segD(p, q[i - 1], q[i])) }
            return d
        }
        func ang(_ a: CGPoint, _ b: CGPoint) -> CGFloat { atan2(b.y - a.y, b.x - a.x) }
        func turn(_ a: CGFloat, _ b: CGFloat) -> CGFloat { var d = abs(a - b).truncatingRemainder(dividingBy: 2 * .pi); if d > .pi { d = 2 * .pi - d }; return d }
        var ps = pieces.filter { $0.count > 1 }.sorted { length($0) > length($1) }
        var keep: [[CGPoint]] = []
        for p in ps where !keep.contains(where: { k in p.allSatisfy { dPoly($0, k) < tol * 1.6 } }) { keep.append(p) }
        ps = keep
        var changed = true
        while changed {
            changed = false
            search: for i in ps.indices {
                for j in ps.indices where j != i {
                    for a in [ps[i], Array(ps[i].reversed())] {
                        for b in [ps[j], Array(ps[j].reversed())] {
                            let e = a[a.count - 1]
                            guard dPoly(e, b) <= tol else { continue }
                            var best = 0, bd = CGFloat.infinity
                            for (t, q) in b.enumerated() { let d = hypot(q.x - e.x, q.y - e.y); if d < bd { bd = d; best = t } }
                            guard best < b.count - 1, turn(ang(a[a.count - 2], e), ang(b[best], b[best + 1])) < .pi / 3 else { continue }
                            // b must carry on past a's end; the part of b before it lies along a.
                            guard b[0...best].allSatisfy({ dPoly($0, a) <= tol * 1.6 }) else { continue }
                            ps[i] = a + b[(best + 1)...]
                            ps.remove(at: j)
                            changed = true
                            break search
                        }
                    }
                }
            }
        }
        return ps
    }

    static func length(_ p: [CGPoint]) -> CGFloat {
        var s: CGFloat = 0
        if p.count > 1 { for i in 1..<p.count { s += hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y) } }
        return s
    }
    static func cumulative(_ p: [CGPoint]) -> [CGFloat] {
        var c: [CGFloat] = [0]
        if p.count > 1 { for i in 1..<p.count { c.append(c[i - 1] + hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y)) } }
        return c
    }
    static func distance(_ p: CGPoint, toLine q: [CGPoint]) -> CGFloat {
        guard q.count > 1 else { return q.first.map { hypot($0.x - p.x, $0.y - p.y) } ?? .infinity }
        var d = CGFloat.infinity
        for i in 1..<q.count {
            let a = q[i - 1], b = q[i], vx = b.x - a.x, vy = b.y - a.y, l2 = max(1e-9, vx * vx + vy * vy)
            let t = max(0, min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / l2))
            d = min(d, hypot(p.x - a.x - t * vx, p.y - a.y - t * vy))
        }
        return d
    }

    // MARK: Which names, and where

    /// A named road on the screen: its kind (0 main, 1 connecting, 2 residential, 4 trail), name as signs write it,
    /// and its line in screen points (its pieces already joined).
    struct Road { var kind: Int; var name: String; var pts: [CGPoint] }
    /// A park or lake's name, at its middle on the screen (0 park, 1 water).
    struct Area { var kind: Int; var name: String; var at: CGPoint }
    /// One letter of a name along its road: where its middle sits and which way it runs (radians).
    struct Glyph: Equatable { var ch: String; var at: CGPoint; var angle: CGFloat }
    enum Style: Equatable { case main, connecting, minor, trail, rider, park, water }
    /// A name as placed: along its road (glyphs), or level (the rider's own street, parks and lakes: one glyph run).
    struct Placed: Equatable { var name: String; var style: Style; var size: CGFloat; var bold: Bool; var glyphs: [Glyph]; var level: Bool }

    /// What the names keep clear of, and what is ahead.
    struct Scene {
        var size: CGSize
        var zoom: MapZoom
        var pointer: CGPoint
        /// The banner, the foot band and the page dots (screen rectangles).
        var blocks: [CGRect]
        /// The route ahead of the rider (from the pointer on), and the road ridden, on the screen.
        var routeAhead: [CGPoint]
        var ridden: [CGPoint]
        /// The street the banner names for the next turn (as signs write it), if any.
        var turnRoad: String?
        /// Each road kind's drawn width at this zoom (points), to set a name beside a road the route runs along.
        var roadWidth: [Int: CGFloat]
        /// Points to the metre at this zoom: the rider is on a street when within 25 metres of its named line (the
        /// data's named lines are thinned, and a divided road's line runs down its middle).
        var pointsPerMetre: CGFloat = 0
    }

    /// How large each kind of name is (proof pixels): main roads largest, connecting roads next, side streets smaller.
    static func textPx(_ s: Style) -> CGFloat {
        switch s { case .main, .rider: return 30; case .connecting: return 27; case .park, .water: return 23; default: return 24 }
    }
    static func bold(_ s: Style) -> Bool { s == .main || s == .rider }
    static func style(kind: Int) -> Style { [Style.main, .connecting, .minor, .minor, .trail][max(0, min(4, kind))] }

    /// The names for one view of the map (Todd, 11 Dec: "best of class and professional", judged by eye against the
    /// proof). The rider's own street level beside the pointer (shown close up and in the middle; zoomed out only a main
    /// road; left out on an unnamed road or path). Other roads named along their own line, upright, centred on the road,
    /// following its curve, only where the road is long and straight enough under the name and the name crowds nothing.
    /// Which roads: close up, the streets the route is about to cross or meet and whatever else fits; in the middle,
    /// main and connecting roads round the rider and side streets near the rider or the route; zoomed out, main roads
    /// and the larger parks and lakes only. In order: streets ahead on the route, main roads, connecting roads, side
    /// streets nearest the rider. `advances` gives the width each letter of a name takes (points) at a size and
    /// weight, as set in the whole name (kerning included).
    /// Why each name was placed or left out, for the pictures mode's check of the rules.
    nonisolated(unsafe) static var why: [String] = []
    static func place(roads: [Road], areas: [Area], scene sc: Scene, advances: (String, CGFloat, Bool) -> [CGFloat]) -> [Placed] {
        why = []
        var tally = [0, 0, 0, 0]
        let W = sc.size.width, H = sc.size.height
        func p(_ v: CGFloat) -> CGFloat { px(v, width: W) }
        var taken: [(CGPoint, CGFloat)] = []
        func blocked(_ x: CGFloat, _ y: CGFloat, _ r: CGFloat) -> Bool {
            if !(r + p(6) < x && x < W - r - p(6) && r + p(6) < y && y < H - r - p(6)) { return true }
            // The screen's rounded corners.
            let cx = min(x, W - x), cy = min(y, H - y), cr = p(70)
            if cx < cr, cy < cr, hypot(cr - cx, cr - cy) > cr - r - p(4) { return true }
            for b in sc.blocks where b.insetBy(dx: -r, dy: -r).contains(CGPoint(x: x, y: y)) { return true }
            if hypot(x - sc.pointer.x, y - sc.pointer.y) < p(24) + r { return true }
            for (q, qr) in taken where hypot(x - q.x, y - q.y) < r + qr + p(12) { return true }
            return false
        }
        let busy = [sc.routeAhead, sc.ridden].filter { $0.count > 1 }

        func along(_ text: String, _ pts: [CGPoint], _ size: CGFloat, _ bold: Bool, prefer: CGFloat, offset: CGFloat) -> [Glyph]? {
            let chars = text.map { String($0) }
            let adv = advances(text, size, bold)
            guard adv.count == chars.count else { return nil }
            let total = adv.reduce(0, +)
            let cu = cumulative(pts)
            guard let len = cu.last, len >= total * 1.12, pts.count > 1 else { tally[3] += 1; return nil }
            func at(_ d0: CGFloat) -> (CGPoint, CGFloat) {
                let d = max(0, min(len, d0))
                var i = 0
                while i < cu.count - 2 && cu[i + 1] < d { i += 1 }
                let a = pts[i], b = pts[i + 1], seg = max(1e-6, cu[i + 1] - cu[i]), t = (d - cu[i]) / seg
                return (CGPoint(x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t), atan2(b.y - a.y, b.x - a.x))
            }
            let step = p(8)
            var starts: [CGFloat] = []
            var s: CGFloat = 0
            while s <= len - total { starts.append(s); s += step }
            starts.sort { abs($0 + total / 2 - prefer) < abs($1 + total / 2 - prefer) }
            for st in starts {
                let flip = at(st + total).0.x < at(st).0.x
                var out: [Glyph] = [], angs: [CGFloat] = [], d = st, ok = true
                let order = flip ? Array(zip(chars, adv).reversed()) : Array(zip(chars, adv))
                for (ch, a) in order {
                    // Each letter turned to the road's direction across a little more than its own width (the
                    // chord), so a road drawn as short straight pieces reads as the smooth curve it is.
                    var (q, _) = at(d + a / 2)
                    let w0 = at(d + a / 2 - 1.5 * a).0, w1 = at(d + a / 2 + 1.5 * a).0
                    var an = atan2(w1.y - w0.y, w1.x - w0.x)
                    angs.append(an); d += a
                    if flip { an += .pi }
                    // Never a name running up the screen: each letter within about 45 degrees of level. A steeper
                    // stretch is skipped, and the next stretch of the same road tried.
                    if abs(atan2(sin(an), cos(an))) > 0.8 { ok = false; tally[2] += 1; break }
                    q = CGPoint(x: q.x - sin(an) * offset, y: q.y + cos(an) * offset)
                    if blocked(q.x, q.y, size * 0.42) { ok = false; tally[0] += 1; break }
                    if offset == 0, busy.contains(where: { distance(q, toLine: $0) < size * 0.62 }) { ok = false; tally[1] += 1; break }
                    out.append(Glyph(ch: ch, at: q, angle: an))
                }
                guard ok, !out.isEmpty else { continue }
                func diff(_ a: CGFloat, _ b: CGFloat) -> CGFloat { abs(atan2(sin(a - b), cos(a - b))) }
                var bend: CGFloat = 0
                if angs.count > 1 { for i in 1..<angs.count { bend = max(bend, diff(angs[i], angs[i - 1])) } }
                if bend > 0.3 || diff(angs[angs.count - 1], angs[0]) > 0.6 { tally[2] += 1; continue }
                if flip { out.reverse() }
                return out
            }
            return nil
        }

        // Candidates: each named road in view, how near the rider, and how soon the route meets it.
        struct Cand { var road: Road; var dm: CGFloat; var cross: CGFloat? }
        let view = CGRect(origin: .zero, size: sc.size).insetBy(dx: -60, dy: -60)
        let routeCu = cumulative(sc.routeAhead)
        var cands: [Cand] = []
        for r in roads where r.pts.contains(where: { view.contains($0) }) {
            var cross: CGFloat?
            for (j, q) in sc.routeAhead.enumerated() {
                if routeCu[j] > 1.2 * H { break }
                if q.x > 0, q.x < W, q.y > 0, q.y < H, distance(q, toLine: r.pts) < p(7) { cross = routeCu[j]; break }
            }
            cands.append(Cand(road: r, dm: distance(sc.pointer, toLine: r.pts), cross: cross))
        }
        let mine = cands.min { $0.dm < $1.dm }
        let myName = (mine?.dm ?? .infinity) < max(p(10), 25 * sc.pointsPerMetre) ? mine?.road.name : nil
        func score(_ c: Cand) -> CGFloat {
            if c.road.name == myName { return 0 }
            let k = c.road.kind
            if sc.zoom == .far { return k == 0 ? 10 : 999 }
            if let x = c.cross, c.road.name != sc.turnRoad { return 5 + x / 1000 + (k < 2 ? 0 : 1) }
            if k == 0 { return 8 }
            if k == 1 { return 9 }
            if sc.zoom == .near { return 12 + c.dm / 1000 }
            return c.dm < p(330) ? 14 + c.dm / 1000 : 999
        }
        let maxNames = [5, 7, 8][sc.zoom.rawValue]
        var done = Set<String>(), out: [Placed] = [], n = 0
        for c in cands.sorted(by: { (score($0), $0.dm) < (score($1), $1.dm) }) {
            let name = c.road.name, kind = c.road.kind
            guard score(c) < 999, !done.contains(name), n < maxNames else { continue }
            if name == sc.turnRoad && name != myName { continue }
            if name == myName {
                // The rider's own street: level, beside the pointer, right (or left if the right is blocked).
                if sc.zoom == .far && kind > 0 { done.insert(name); continue }
                // A long name on a small watch: a little smaller type (to eight tenths) rather than none.
                sizes: for f: CGFloat in [1, 0.9, 0.8] {
                    let size = p(textPx(.rider)) * f, adv = advances(name, size, true), w = adv.reduce(0, +)
                    for tx in [sc.pointer.x + p(30), sc.pointer.x - p(30) - w] where tx >= p(10) && tx + w <= W - p(10) {
                        var x = tx, glyphs: [Glyph] = []
                        for (ch, a) in zip(name.map({ String($0) }), adv) { glyphs.append(Glyph(ch: ch, at: CGPoint(x: x + a / 2, y: sc.pointer.y), angle: 0)); x += a }
                        out.append(Placed(name: name, style: .rider, size: size, bold: true, glyphs: glyphs, level: true))
                        for q in 0...8 { taken.append((CGPoint(x: tx + CGFloat(q) * w / 8, y: sc.pointer.y), size * 0.5)) }
                        done.insert(name)
                        break sizes
                    }
                }
                continue
            }
            let st = style(kind: kind), size = p(textPx(st)), b = bold(st)
            let cu = cumulative(c.road.pts)
            var prefer = (cu.last ?? 0) / 2
            if c.cross != nil, sc.routeAhead.count > 1, let best = c.road.pts.indices.min(by: { distance(c.road.pts[$0], toLine: sc.routeAhead) < distance(c.road.pts[$1], toLine: sc.routeAhead) }) { prefer = cu[best] }
            // A road the route or the road ridden runs along is named beside it, not on it.
            tally = [0, 0, 0, 0]
            let onBusy = c.road.pts.filter { q in busy.contains { distance(q, toLine: $0) < p(6) } }.count * 2 > c.road.pts.count
            let off = onBusy ? (sc.roadWidth[kind] ?? p(3)) / 2 + size * 0.62 : 0
            for o in (off > 0 ? [off, -off] : [0]) {
                if let g = along(name, c.road.pts, size, b, prefer: prefer, offset: o) {
                    out.append(Placed(name: name, style: st, size: size, bold: b, glyphs: g, level: false))
                    for q in g { taken.append((q.at, size * 0.42)) }
                    done.insert(name); n += 1
                    break
                }
            }
            why.append("\(name) k\(kind) s\(Int(score(c))) d\(Int(c.dm)) n\(c.road.pts.count) " + (done.contains(name) ? "PLACED" : "blk\(tally[0]) busy\(tally[1]) bend\(tally[2]) short\(tally[3])"))
        }
        // The larger parks and lakes, level at their middles, zoomed out and in the middle.
        if sc.zoom != .near {
            for a in areas where !done.contains(a.name) {
                let size = p(textPx(.park)), adv = advances(a.name, size, false), w = adv.reduce(0, +)
                let xs = (0...6).map { a.at.x - w / 2 + CGFloat($0) * w / 6 }
                if xs.contains(where: { blocked($0, a.at.y, p(13)) }) { continue }
                var x = a.at.x - w / 2, glyphs: [Glyph] = []
                for (ch, ad) in zip(a.name.map({ String($0) }), adv) { glyphs.append(Glyph(ch: ch, at: CGPoint(x: x + ad / 2, y: a.at.y), angle: 0)); x += ad }
                out.append(Placed(name: a.name, style: a.kind == 1 ? .water : .park, size: size, bold: false, glyphs: glyphs, level: true))
                for q in xs { taken.append((CGPoint(x: q, y: a.at.y), p(13))) }
                done.insert(a.name)
            }
        }
        return out
    }
}
