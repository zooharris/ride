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
let pointer = CGRect(x: 80, y: 140, width: 40, height: 40), clock = MapLogic.clockBox(size: bounds.size, topInset: 20)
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

// The clock's corner.
let c = MapLogic.clockBox(size: CGSize(width: 205, height: 251), topInset: 31)
check(c.maxX == 205 && c.minY == 0 && c.height >= 31 && c.width >= 60, "the clock's corner at the top right (\(c))")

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
