import Foundation
import CoreGraphics

// Tests of the watch map's rules (ios/App/Watch/MapLogic.swift), run on the build machine by watch-pictures.yml and
// watch-check.yml:  swiftc -o maptests ios/App/Watch/MapLogic.swift ios/App/WatchTests/main.swift && ./maptests
var failed = 0, passed = 0
func check(_ ok: Bool, _ what: String) { if ok { passed += 1 } else { failed += 1; print("FAILED: \(what)") } }

// Which road kinds are drawn at each zoom, and how.
check(MapLogic.style(kind: 0, zoom: .far)?.edge ?? 0 > 0, "main roads have an edge at Far")
check(MapLogic.style(kind: 0, zoom: .near)?.width == MapLogic.style(kind: 0, zoom: .far)?.width, "widths do not grow with zoom")
check(MapLogic.style(kind: 2, zoom: .far) == nil, "no residential streets at Far")
check(MapLogic.style(kind: 2, zoom: .middle)?.faint == true, "residential streets thin and faint at Middle")
check(MapLogic.style(kind: 3, zoom: .middle) == nil && MapLogic.style(kind: 3, zoom: .far) == nil, "no service roads at Far or Middle")
check((MapLogic.style(kind: 3, zoom: .near)?.width ?? 9) < 1, "service roads a hairline at Near")
check(MapLogic.style(kind: 4, zoom: .far) == nil && MapLogic.style(kind: 4, zoom: .far, ridden: true) != nil, "trails at Far only when ridden")
check(MapLogic.style(kind: 4, zoom: .middle)?.dashed == true, "trails dashed")
for k in 1...4 { for z in MapZoom.allCases { check((MapLogic.style(kind: k, zoom: z)?.edge ?? 0) == 0, "only main roads have an edge (kind \(k), \(z))") } }
check((MapLogic.style(kind: 1, zoom: .far)?.width ?? 0) < (MapLogic.style(kind: 1, zoom: .middle)?.width ?? 0), "connecting roads thin at Far, medium at Middle")

// Names abbreviated as road signs are.
check(MapLogic.abbreviate("Sunset Hills Road") == "Sunset Hills Rd", "Road")
check(MapLogic.abbreviate("Fairfax County Parkway") == "Fairfax County Pkwy", "Parkway")
check(MapLogic.abbreviate("North Main Street") == "N Main St", "North, Street")
check(MapLogic.abbreviate("Leesburg Pike") == "Leesburg Pike", "unchanged")

// At most four names, never overlapping each other or what is on the screen, left out when there is no room.
let bounds = CGRect(x: 0, y: 0, width: 200, height: 240)
let pill = CGRect(x: 40, y: 10, width: 120, height: 30), foot = CGRect(x: 30, y: 205, width: 140, height: 24)
let pointer = CGRect(x: 80, y: 140, width: 40, height: 40), clock = ClockCorner.clock(bounds.size)
let obstacles = [pill, foot, pointer, clock]
var cands: [MapLogic.LabelCandidate] = []
for i in 0..<9 {
    let spots = stride(from: 20, to: 230, by: 12).map { CGPoint(x: CGFloat(30 + (i * 23) % 140), y: CGFloat($0)) }
    cands.append(.init(name: "Road \(i)", kind: i % 3, spots: spots, size: CGSize(width: 70, height: 18), shown: CGFloat(100 + i)))
}
cands.append(.init(name: "Road 1", kind: 0, spots: [CGPoint(x: 100, y: 110)], size: CGSize(width: 60, height: 18), shown: 500))
let placed = MapLogic.placeLabels(cands, obstacles: obstacles, bounds: bounds)
check(placed.count <= 4, "at most four names (\(placed.count))")
check(!placed.isEmpty, "some names placed")
for (i, a) in placed.enumerated() {
    check(bounds.contains(a.rect), "\(a.name) inside the screen")
    for o in obstacles { check(!a.rect.intersects(o), "\(a.name) clear of \(o)") }
    for b in placed[(i + 1)...] { check(!a.rect.intersects(b.rect), "\(a.name) clear of \(b.name)") }
    check(placed.filter { $0.name == a.name }.count == 1, "\(a.name) once")
}
check(placed.first?.name == "Road 1" || placed.contains { $0.name == "Road 1" }, "main roads named first")
let none = MapLogic.placeLabels([.init(name: "Long Name", kind: 0, spots: [CGPoint(x: 100, y: 25)], size: CGSize(width: 90, height: 18), shown: 300)], obstacles: [pill], bounds: bounds)
check(none.isEmpty, "a name with no room is left out, not shrunk")
check(MapLogic.placeLabels(cands, obstacles: [], bounds: bounds, max: 4).count <= 4, "never more than four")

// The two ways of naming (11 Dec): six names or eight, and the smaller style carried through.
check(MapLogic.nameLimit("a") == 6 && MapLogic.nameLimit("b") == 8, "six names, or eight")
var many: [MapLogic.LabelCandidate] = []
for i in 0..<12 { many.append(.init(name: "N\(i)", kind: 3, spots: [CGPoint(x: 40 + CGFloat(i % 2) * 110, y: 20 + CGFloat(i) * 18)], size: CGSize(width: 60, height: 14), shown: CGFloat(i), small: true)) }
let six = MapLogic.placeLabels(many, obstacles: [], bounds: CGRect(x: 0, y: 0, width: 200, height: 240), max: 6)
check(six.count == 6 && six.allSatisfy { $0.small }, "variant a stops at six, small names stay small")
check(MapLogic.placeLabels(many, obstacles: [], bounds: CGRect(x: 0, y: 0, width: 200, height: 240), max: 8).count == 8, "variant b stops at eight")

// The watch's own clock, and the colored edge that makes room for it (25 Dec), on every watch size.
let watches: [(mm: Int, size: CGSize, whole: Bool)] = [
    (40, CGSize(width: 162, height: 197), false), (41, CGSize(width: 176, height: 215), false), (42, CGSize(width: 187, height: 223), false),
    (44, CGSize(width: 184, height: 224), false), (45, CGSize(width: 198, height: 242), false), (46, CGSize(width: 208, height: 248), true),
    (49, CGSize(width: 211, height: 257), true),
]
func space(_ p: CGPoint, _ r: CGRect) -> CGFloat {
    let dx: CGFloat = max(r.minX - p.x, 0, p.x - r.maxX), dy: CGFloat = max(r.minY - p.y, 0, p.y - r.maxY)
    return hypot(dx, dy)
}
for w in watches {
    let k = min(w.size.width / 396, w.size.height / 484), line = 5 * k, c = ClockCorner.clock(w.size)
    check(c.maxX < w.size.width - 9 && c.minX > w.size.width * 0.6 && c.minY >= 9 && c.maxY < w.size.height * 0.15, "\(w.mm) mm: the clock inside the top right corner (\(c))")
    check(c.height > 10 && c.height < 13 && c.width > 40 && c.width < 48, "\(w.mm) mm: the clock's size (\(c))")
    check(ClockCorner.keepClear(w.size) > w.size.width - c.minX && ClockCorner.keepClear(w.size) < w.size.width * 0.37, "\(w.mm) mm: a line beside the clock keeps clear of it")
    let e = ClockCorner.edge(w.size, radius: 98 * k, width: line)
    check(e.closed == w.whole, "\(w.mm) mm: the edge \(w.whole ? "runs on unbroken" : "stops at the clock")")
    // The color never comes nearer the digits than the least space; where it stops, both round tips keep the full space.
    let nearest = e.points.map { space($0, c) - line / 2 }.min() ?? 0
    check(nearest >= (e.closed ? ClockCorner.clear : ClockCorner.air) - 0.01, "\(w.mm) mm: the edge clear of the digits (\(nearest))")
    if let a = e.points.first, let b = e.points.last, !e.closed {
        let gap = hypot(a.x - b.x, a.y - b.y) - line
        check(gap > 5 && gap < w.size.width * 0.16, "\(w.mm) mm: a gap in the corner only (\(gap))")
        check(b.y < c.minY && b.x > c.midX && a.x > c.maxX && a.y < c.maxY + 4, "\(w.mm) mm: it ends above the last digit and begins again beside it")
    }
    for p in e.points { if p.x < line / 2 - 0.01 || p.y < line / 2 - 0.01 || p.x > w.size.width - line / 2 + 0.01 || p.y > w.size.height - line / 2 + 0.01 { check(false, "\(w.mm) mm: the edge inside the screen"); break } }
    for i in 1..<e.points.count { if hypot(e.points[i].x - e.points[i - 1].x, e.points[i].y - e.points[i - 1].y) > 1 { check(false, "\(w.mm) mm: the edge has no other break"); break } }
}
// The side cues and the car page's band (25 Dec, evening), on every watch size.
for w in watches {
    let k = min(w.size.width / 396, w.size.height / 484), c = ClockCorner.clock(w.size)
    let l = SideCue.rect(w.size, k: k, left: true), r = SideCue.rect(w.size, k: k, left: false)
    check(l.minX >= 5 * k + 2 && w.size.width - r.maxX >= 5 * k + 2, "\(w.mm) mm: the cues clear of the colored edge (\(l.minX - 5 * k))")
    check(l.maxX <= 30 * k - 3.5 && r.minX >= w.size.width - 30 * k + 3.5, "\(w.mm) mm: the cues in the margin, clear of every number and button (\(30 * k - l.maxX))")
    for n in 1...8 { check(r.minY > SideCue.dots(w.size, k: k, count: n).maxY + 8, "\(w.mm) mm: the right cue below \(n) page dots") }
    check(!r.intersects(c) && abs(l.midY - r.midY) < 0.01 && abs(l.minX - (w.size.width - r.maxX)) < 0.01, "\(w.mm) mm: the cues clear of the clock, and a pair")
    check(l.width >= 3 && l.height >= 9, "\(w.mm) mm: the cues large enough to see (\(l.size))")
    let foot = CarBand.foot(w.size), band = CarBand.path(w.size, k: k, foot: foot), tall = CarBand.path(w.size, k: k, foot: 176 * k)
    // The clock with two points of dark all round it (three below), and the ride time's line, lie wholly on the band.
    for q in [CGPoint(x: c.minX - 2, y: c.minY - 2), CGPoint(x: c.maxX + 2, y: c.minY - 2), CGPoint(x: c.minX - 2, y: c.maxY + 3), CGPoint(x: c.maxX + 2, y: c.maxY + 3)] {
        check(band.contains(q) && tall.contains(q), "\(w.mm) mm: the clock on the dark band (\(q))")
    }
    let mid = c.midY
    check(mid - 11 * k > 0 && mid + 11 * k < foot - 2, "\(w.mm) mm: the ride time level with the clock, on the band")
    // CAR BEHIND's capitals begin at 93 board points; the band leaves them air.
    check(foot <= 93 * k - 4, "\(w.mm) mm: the band ends above CAR BEHIND (\(93 * k - foot))")
    // Where the band meets the outline: dark all the way in from the glass, and amber in the page's middle just below.
    for b in [(band, foot), (tall, 176 * k)] {
        for x in [CGFloat(0.5), 2.5 * k, w.size.width - 2.5 * k, w.size.width - 0.5] { check(b.0.contains(CGPoint(x: x, y: b.1 + 2)), "\(w.mm) mm: the band runs into the outline at \(x)") }
        check(!b.0.contains(CGPoint(x: w.size.width / 2, y: b.1 + 1)) && !b.0.contains(CGPoint(x: 60 * k, y: b.1 + 1)), "\(w.mm) mm: the band is flat between its corners")
        for y in stride(from: b.1 + 0.5, to: b.1 + 40 * k, by: 1) {
            for x in stride(from: CGFloat(0.25), to: 60 * k, by: 0.5) { if b.0.contains(CGPoint(x: x, y: y)) != b.0.contains(CGPoint(x: w.size.width - x, y: y)) { check(false, "\(w.mm) mm: both corners alike (\(x), \(y))") } }
        }
    }
}
check(SideCue.music(shown: true, playing: true) && !SideCue.music(shown: true, playing: false) && !SideCue.music(shown: true, playing: nil) && !SideCue.music(shown: false, playing: true), "Music's cue only while music plays")

let unknown = ClockCorner.clock(CGSize(width: 200, height: 244))
check(unknown.maxX < 200 && unknown.minX > 120, "a size not measured takes the nearest watch's clock, to scale")

// Zoom by itself.
let size = CGSize(width: 205, height: 251), riderY: CGFloat = 165
check(MapLogic.autoZoom(turnInM: nil, size: size, riderY: riderY) == .middle, "no turn: Middle")
check(MapLogic.autoZoom(turnInM: 120, size: size, riderY: riderY) == .near, "a close turn: Near")
check(MapLogic.autoZoom(turnInM: 500, size: size, riderY: riderY) == .middle, "a turn in Middle's view: Middle")
check(MapLogic.autoZoom(turnInM: 5000, size: size, riderY: riderY) == .far, "a far turn: never wider than Far")
check(MapLogic.aheadM(.near, size: size, riderY: riderY) >= 120, "Near shows the close turn")

// The rider's zoom and the return to page turning.
var z = ZoomControl()
let t0 = Date(timeIntervalSince1970: 1000)
check(!z.crownZooms(t0), "the crown turns pages until the map is tapped")
check(!z.crown(1, auto: .middle, turn: 7, now: t0), "the crown does not zoom before a tap")
z.tap(t0)
check(z.crownZooms(t0), "after a tap the crown zooms")
check(z.crown(1, auto: .middle, turn: 7, now: t0.addingTimeInterval(1)), "a click zooms one step")
check(z.zoom(auto: .middle) == .near, "one step nearer")
z.crown(1, auto: .middle, turn: 7, now: t0.addingTimeInterval(2))
check(z.zoom(auto: .middle) == .near, "stops at Near")
z.crown(-1, auto: .middle, turn: 7, now: t0.addingTimeInterval(3)); z.crown(-1, auto: .middle, turn: 7, now: t0.addingTimeInterval(4)); z.crown(-1, auto: .middle, turn: 7, now: t0.addingTimeInterval(5))
check(z.zoom(auto: .middle) == .far, "stops at Far")
check(!z.crownZooms(t0.addingTimeInterval(5 + ZoomControl.crownIdleS + 0.1)), "after a few idle seconds the crown turns pages again")
check(z.zoom(auto: .near) == .far, "the chosen zoom holds")
z.turnNow(7)
check(z.zoom(auto: .near) == .far, "holds until the turn is passed")
z.turnNow(8)
check(z.zoom(auto: .near) == .near, "after the turn, zooming by itself again")
z.tap(t0); z.crown(1, auto: .middle, turn: 8, now: t0)
z.doubleTap()
check(z.zoom(auto: .middle) == .middle && !z.crownZooms(t0), "tapping twice returns to zooming by itself")
z.gestureStep(auto: .middle, turn: 8)
check(z.zoom(auto: .middle) == .near, "double tap with finger and thumb steps the zoom")
z.gestureStep(auto: .middle, turn: 8)
check(z.zoom(auto: .middle) == .far, "and from Near round to Far")

// The scale.
let s = MapLogic.scale(.middle, width: 205, imperial: true)
check(s.points > 20 && s.points <= 205 / 2, "a scale bar about a third of the width (\(s))")

// Ready (11 Dec): the splash's 30-minute rule, the three states, names that shorten by rule.
let t1 = Date(timeIntervalSince1970: 100_000)
check(ReadyLogic.shouldSplash(now: t1, last: nil, riding: false), "the splash plays the first time")
check(!ReadyLogic.shouldSplash(now: t1, last: t1.addingTimeInterval(-29 * 60), riding: false), "not again within 30 minutes")
check(ReadyLogic.shouldSplash(now: t1, last: t1.addingTimeInterval(-30 * 60), riding: false), "again after 30 minutes")
check(!ReadyLogic.shouldSplash(now: t1, last: nil, riding: true), "never while a ride is on")
check(ReadyLogic.splashS == 4, "four seconds on the screen (14 Dec)")
check(ReadyLogic.splashFallbackS > ReadyLogic.splashS, "Ready follows even if the splash never appears")
check(ReadyLogic.link(framesFresh: true, reachable: true) == .withIPhone && ReadyLogic.startEnabled(.withIPhone), "with iPhone: Start lit")
check(ReadyLogic.link(framesFresh: false, reachable: true) == .openCockpit && !ReadyLogic.startEnabled(.openCockpit), "open Cockpit: Start dimmed")
check(ReadyLogic.link(framesFresh: false, reachable: false) == .outOfReach && !ReadyLogic.startEnabled(.outOfReach), "out of reach: Start dimmed")
check(ReadyLogic.words(.openCockpit) == "Open Cockpit on your iPhone" && ReadyLogic.words(.outOfReach) == "iPhone out of reach" && ReadyLogic.words(.withIPhone) == "With iPhone", "the three lines")
let nm = ReadyLogic.names("Threshold builder (4 × 8 min) with sprints")
check(nm.first == "Threshold builder (4 × 8 min) with sprints" && nm.contains("Threshold builder") && !nm.contains { $0.contains("…") }, "names shorten by rule, never with dots")

// Street names to the approved proof (11 Dec, afternoon).
let pieceA = (0..<10).map { CGPoint(x: CGFloat($0) * 20, y: 0) }, pieceB = (8..<20).map { CGPoint(x: CGFloat($0) * 20, y: 2) }
let joined = MapNames.join([pieceA, pieceB])
check(joined.count == 1 && MapNames.length(joined[0]) > 370, "the pieces of a street cut at a tile edge are joined (\(joined.map { MapNames.length($0) }))")
let twin = MapNames.join([pieceA, pieceA.map { CGPoint(x: $0.x, y: $0.y + 8) }.reversed()])
check(twin.count == 1, "the other half of a divided road is not named twice")
let across = MapNames.join([pieceA, (0..<10).map { CGPoint(x: 180, y: CGFloat($0) * 20) }])
check(across.count == 2, "a street is not joined to a road that crosses it")
check(MapBanner.height(size: CGSize(width: 205, height: 251), twoLines: true) > MapBanner.height(size: CGSize(width: 205, height: 251), twoLines: false), "the banner slimmer with no route")
let scr = CGSize(width: 205, height: 251), ptr = CGPoint(x: 102.5, y: 165)
let up = (0..<30).map { CGPoint(x: 102.5, y: 300 - CGFloat($0) * 12) }
let crossing = (0..<30).map { CGPoint(x: -20 + CGFloat($0) * 9, y: 90) }
let sc = MapNames.Scene(size: scr, zoom: .middle, pointer: ptr, blocks: [CGRect(x: 0, y: 0, width: 205, height: 42)], routeAhead: [], ridden: [],
                        turnRoad: nil, roadWidth: [0: 6.9, 1: 2.6, 2: 1.1])
let adv: (String, CGFloat, Bool) -> [CGFloat] = { t, s, _ in t.map { _ in s * 0.5 } }
let names = MapNames.place(roads: [.init(kind: 1, name: "S Lakes Dr", pts: up), .init(kind: 0, name: "Sunrise Valley Dr", pts: crossing)], areas: [], scene: sc,
                           advances: adv)
check(names.contains { $0.name == "S Lakes Dr" && $0.level && $0.glyphs.first!.at.x > ptr.x }, "the rider's street level, right of the pointer")
check(names.contains { $0.name == "Sunrise Valley Dr" && !$0.level }, "a crossing road named along its line")
for n in names { for g in n.glyphs { check(g.at.y > 42, "\(n.name) clear of the banner") } }
let far = MapNames.place(roads: [.init(kind: 1, name: "S Lakes Dr", pts: up), .init(kind: 2, name: "Side Ct", pts: crossing)], areas: [],
                         scene: MapNames.Scene(size: scr, zoom: .far, pointer: ptr, blocks: [], routeAhead: [], ridden: [], turnRoad: nil, roadWidth: [:]),
                         advances: adv)
check(far.isEmpty, "zoomed out, only main roads are named")

print("map tests: \(passed) passed, \(failed) failed")
exit(failed == 0 ? 0 : 1)
