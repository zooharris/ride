import SwiftUI

/*
 Step two (brief of 10 Dec): the watch's pages as the rider chose them on the phone or the watch (item 2), the field
 chooser on the watch (board 11, item 3), the route map (board 9, item 4) and the end of a ride (board 16, item 7).
 Built to their boards; numbers only, plus the workout ring.
 */

/// One ride page, by its kind.
struct PageBody: View {
    @EnvironmentObject var m: RideModel
    var page: WatchPage
    var body: some View {
        switch page.kind {
        case "key": KeyPage(page: page)
        case "four": GridPage(page: page)
        case "two": TwoPage(page: page)
        case "one": OnePage(page: page)
        case "workout": WorkoutPage()
        case "turn": TurnPage()
        case "map": MapPage()
        default: KeyPage(page: page)
        }
    }
}

@MainActor private func edgeOf(_ m: RideModel) -> Color { m.red ? Ink.redEdge : m.frame?.z.flatMap { Color(css: $0.col) } ?? Ink.rim }
@MainActor private func ink(_ m: RideModel) -> Color { m.screensAsleep || !m.fresh ? Ink.grey : .white }

/// LAP and PAUSE at the foot of the number pages (boards 2 and 10).
struct LapPause: View {
    @EnvironmentObject var m: RideModel
    @Environment(\.k) var k
    var body: some View {
        HStack(spacing: 10 * k) {
            Pill(title: "LAP", fill: Ink.button, ink: .white, height: 62, size: 26) { m.lap() }
            Pill(title: "PAUSE", fill: Ink.button, ink: .white, height: 62, size: 26, primary: true) { m.pause(from: "PAUSE on screen (a touch, or double tap)") }
        }
    }
}

/// Press and hold a field: the field chooser (board 11).
struct Holdable: ViewModifier {
    @EnvironmentObject var m: RideModel
    var page: String
    var place: Int
    func body(content: Content) -> some View {
        content.contentShape(Rectangle())
            // On the phone's picture of the watch, the field chosen there is outlined in orange (item 6).
            .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(Ink.orange, lineWidth: 3).padding(-3).opacity(m.isPreview && !m.previewHits && m.previewSelected == place && m.currentPage.id == page ? 1 : 0))
            .overlay(Rectangle().fill(Holdable.hitColor(place)).opacity(m.previewHits ? 1 : 0))
            .onLongPressGesture(minimumDuration: 0.6) { m.choosing = RideModel.Slot(page: page, place: place) }
    }
}

extension Holdable {
    /// The flat colors of the phone's tap map, one per field place (src/watch/preview.ts reads them back).
    static func hitColor(_ place: Int) -> Color {
        [Color(red: 1, green: 0, blue: 0), Color(red: 0, green: 1, blue: 0), Color(red: 0, green: 0, blue: 1), Color(red: 1, green: 0, blue: 1)][max(0, min(3, place))]
    }
}

// MARK: - Board 2: Key numbers, from the page's three fields

struct KeyPage: View {
    @EnvironmentObject var m: RideModel
    var page: WatchPage
    var body: some View { Board(edge: edgeOf(m)) { Inner(page: page) } }
    private struct Inner: View {
        @EnvironmentObject var m: RideModel
        @Environment(\.k) var k
        var page: WatchPage
        var body: some View {
            let main = m.mainField(of: page), r = m.reading(main)
            Text(Words.clock(m.rideTime)).font(barlow(34, .semibold, k)).lineLimit(1)
            if m.practice { Caption(text: "SIMULATED", color: Ink.amber) }
            VStack(spacing: 8 * k) {
                Caption(text: r.name.uppercased(), color: Ink.soft)
                BigNumber(text: r.text, unit: r.unit, size: 132, unitSize: 30, color: ink(m), unitColor: Ink.soft)
            }.modifier(Holdable(page: page.id, place: 0))
            if let z = m.frame?.z, ["power", "p3", "p5", "p10", "p30", "hr"].contains(main) { ZonePill(z: z) }
            HStack(spacing: 8 * k) {
                ForEach(Array(page.f.dropFirst().prefix(2).enumerated()), id: \.offset) { i, id in
                    Cell(id: id, size: 52).frame(maxWidth: .infinity).modifier(Holdable(page: page.id, place: i + 1))
                }
            }.padding(.top, 4 * k)
            Spacer(minLength: 0)
            LapPause()
        }
    }
}

/// A field's caption over its number.
struct Cell: View {
    @EnvironmentObject var m: RideModel
    @Environment(\.k) var k
    var id: String
    var size: CGFloat
    var body: some View {
        let r = m.reading(id)
        let unit = r.unit.isEmpty || r.unit == "%" ? "" : r.unit
        // Never cut with dots (11 Dec): the full caption with its unit where it fits; else the short caption with the
        // unit; else the short caption alone, and the unit beside the number.
        ViewThatFits(in: .horizontal) {
            cell(caption: unit.isEmpty ? r.name : "\(r.name) · \(unit)", text: r.text, unit: "")
            cell(caption: unit.isEmpty ? r.short : "\(r.short) · \(unit)", text: r.text, unit: "")
            cell(caption: r.short, text: r.text, unit: unit)
        }
    }
    private func cell(caption: String, text: String, unit: String) -> some View {
        VStack(spacing: 0) {
            Text(caption.uppercased()).font(barlow(19, .semibold, k)).tracking(1.5 * k).foregroundColor(Ink.soft).lineLimit(1).fixedSize()
            HStack(alignment: .firstTextBaseline, spacing: 4 * k) {
                Text(text).font(barlow(size, .bold, k)).foregroundColor(ink(m)).lineLimit(1).minimumScaleFactor(0.5)
                if !unit.isEmpty { Text(unit).font(barlow(22, .semibold, k)).foregroundColor(Ink.soft).fixedSize() }
            }
        }
    }
}

// MARK: - Board 10: Four fields

struct GridPage: View {
    @EnvironmentObject var m: RideModel
    var page: WatchPage
    var body: some View { Board(edge: edgeOf(m)) { Inner(page: page) } }
    private struct Inner: View {
        @EnvironmentObject var m: RideModel
        @Environment(\.k) var k
        var page: WatchPage
        var body: some View {
            Text(Words.clock(m.rideTime)).font(barlow(34, .semibold, k)).lineLimit(1)
            let cols = [GridItem(.flexible(), spacing: 10 * k), GridItem(.flexible(), spacing: 10 * k)]
            LazyVGrid(columns: cols, spacing: 10 * k) {
                ForEach(Array(page.f.prefix(4).enumerated()), id: \.offset) { i, id in
                    Cell(id: id, size: 72).padding(.horizontal, 7 * k).padding(.vertical, 8 * k).frame(maxWidth: .infinity)
                        .background(RoundedRectangle(cornerRadius: 22 * k).fill(Color(hex: 0x14213a)))
                        .modifier(Holdable(page: page.id, place: i))
                }
            }
            // Inset from the screen's edge, so no caption touches it on the smallest watch (11 Dec).
            .padding(.horizontal, 10 * k)
            Spacer(minLength: 0)
            LapPause()
        }
    }
}

// MARK: - Two fields, and one huge number

struct TwoPage: View {
    @EnvironmentObject var m: RideModel
    var page: WatchPage
    var body: some View { Board(edge: edgeOf(m)) { Inner(page: page) } }
    private struct Inner: View {
        @EnvironmentObject var m: RideModel
        @Environment(\.k) var k
        var page: WatchPage
        var body: some View {
            Text(Words.clock(m.rideTime)).font(barlow(34, .semibold, k)).lineLimit(1)
            ForEach(Array(page.f.prefix(2).enumerated()), id: \.offset) { i, id in
                Cell(id: id, size: 96).frame(maxWidth: .infinity).modifier(Holdable(page: page.id, place: i))
            }
            Spacer(minLength: 0)
            LapPause()
        }
    }
}

struct OnePage: View {
    @EnvironmentObject var m: RideModel
    var page: WatchPage
    var body: some View { Board(edge: edgeOf(m)) { Inner(page: page) } }
    private struct Inner: View {
        @EnvironmentObject var m: RideModel
        @Environment(\.k) var k
        var page: WatchPage
        var body: some View {
            let id = page.f.first ?? "spd", r = m.reading(id)
            Text(Words.clock(m.rideTime)).font(barlow(34, .semibold, k)).lineLimit(1)
            Spacer(minLength: 0)
            VStack(spacing: 4 * k) {
                Caption(text: r.name.uppercased(), color: Ink.soft)
                BigNumber(text: r.text, unit: r.unit, size: 180, unitSize: 34, color: ink(m), unitColor: Ink.soft)
            }.modifier(Holdable(page: page.id, place: 0))
            Spacer(minLength: 0)
            LapPause()
        }
    }
}

// MARK: - Board 11: choosing a field on the watch

/// The field list with the current field in the middle; the crown moves through it; a tap sets it. The only list on
/// the watch that scrolls.
struct FieldChooserView: View {
    @EnvironmentObject var m: RideModel
    var slot: RideModel.Slot
    @State private var at = 0.0
    @State private var crown = 0.0
    @State private var ready = false
    var body: some View {
        let list = m.fieldList.isEmpty ? [("p3", "Power · 3 s"), ("hr", "Heart rate"), ("spd", "Speed"), ("dist", "Distance")] : m.fieldList
        let current = m.pages.first { $0.id == slot.page }.flatMap { slot.place < $0.f.count ? $0.f[slot.place] : nil } ?? list[0].0
        let i = max(0, min(list.count - 1, Int(at.rounded())))
        GeometryReader { g in
            let k = min(g.size.width / 396, g.size.height / 484)
            ZStack(alignment: .topTrailing) {
                Color.black
                VStack(spacing: 8 * k) {
                    Caption(text: "CHANGE THIS FIELD", color: Ink.soft).clearOfClock(center: true)
                    row(list, i - 2, 26, Color(hex: 0x8fa0b8), k)
                    row(list, i - 1, 32, Ink.soft, k)
                    Button { m.chooseField(slot, list[i].0) } label: {
                        VStack(spacing: 2 * k) {
                            Text(list[i].1).font(barlow(42, .bold, k)).lineLimit(1).minimumScaleFactor(0.5)
                            let r = m.reading(list[i].0)
                            if r.text != "–" { Text("\(r.text)\(r.unit.isEmpty ? "" : " \(r.unit)") now").font(barlow(20, .semibold, k)).foregroundColor(Ink.soft) }
                        }
                        .foregroundColor(.white).frame(maxWidth: .infinity).frame(height: 96 * k)
                        .background(RoundedRectangle(cornerRadius: 28 * k).fill(Color(hex: 0x14213a)))
                        .overlay(RoundedRectangle(cornerRadius: 28 * k).strokeBorder(Ink.orange, lineWidth: 4 * k))
                    }.buttonStyle(.plain)
                    row(list, i + 1, 32, Ink.soft, k)
                    row(list, i + 2, 26, Color(hex: 0x8fa0b8), k)
                    Spacer(minLength: 0)
                    Text("Turn the crown · tap to set").font(barlow(21, .semibold, k)).foregroundColor(Ink.soft)
                }
                .padding(.top, 28 * k).padding(.horizontal, 30 * k).padding(.bottom, 24 * k)
                // Where in the list: a bar at the right edge.
                Capsule().fill(Ink.button).frame(width: 8 * k, height: 110 * k)
                    .overlay(alignment: .top) { Capsule().fill(Ink.orange).frame(width: 8 * k, height: 36 * k).offset(y: 74 * k * CGFloat(i) / CGFloat(max(1, list.count - 1))) }
                    .padding(.top, 120 * k).padding(.trailing, 9 * k)
            }
            .environment(\.k, k)
        }
        .ignoresSafeArea()
        // One field for each click of the crown, felt on the wrist, however fast it is turned; the list stops at its
        // ends (Todd, 10 Dec: the list had flown by too fast to pick from).
        .crownTurns($crown, from: -100_000, through: 100_000, feel: .low, wraps: true)
        .whenChanged(crown) { old, new in
            guard new != old else { return }
            at = max(0, min(Double(list.count - 1), at + (new > old ? 1 : -1)))
        }
        .gesture(DragGesture(minimumDistance: 20).onEnded { g in
            if g.translation.width > 60 { m.choosing = nil }
            else { at = max(0, min(Double(list.count - 1), at + (g.translation.height < 0 ? 1 : -1))) }
        })
        .onAppear { if !ready { at = Double(list.firstIndex { $0.0 == current } ?? 0); ready = true } }
    }
    private func row(_ list: [(String, String)], _ j: Int, _ size: CGFloat, _ color: Color, _ k: CGFloat) -> some View {
        Text(j >= 0 && j < list.count ? list[j].1 : " ").font(barlow(size, .semibold, k)).foregroundColor(color).lineLimit(1).minimumScaleFactor(0.6)
            .onTapGesture { if j >= 0 && j < list.count { at = Double(j) } }
    }
}

// MARK: - The route map in four looks (boards 20, 21, 22 and 24), made legible (brief of 10 Dec, late night)

/// One look of the map, from its board; and the roads' colors, by kind, for that look.
struct MapPalette {
    var ground: Color
    var routeEdge: Color; var route: Color; var routeW: CGFloat
    var riddenEdge: Color?; var ridden: Color; var riddenW: CGFloat; var riddenDots: Bool
    var pointer: Color; var arrow: Color
    var edge: Color; var pill: Color; var pillInk: Color; var text: Color
    var dotOn: Color; var dotOff: Color
    /// Roads: main roads' fill and edge, connecting roads, residential streets, service roads, trails; street names.
    var main: Color; var mainEdge: Color; var connecting: Color; var residential: Color; var service: Color; var trail: Color
    var label: Color
    /// Parkland and water (11 Dec): the boards' green, a blue that suits the look; in Red night barely there.
    var park: Color = .clear
    var water: Color = .clear

    func road(_ kind: Int) -> Color { [main, connecting, residential, service, trail][max(0, min(4, kind))] }

    static func of(_ look: String) -> MapPalette {
        var p = base(look)
        switch look {
        case "day": p.park = Color(hex: 0xbfe3a8); p.water = Color(hex: 0xa9cdea)
        case "night": p.park = Color(hex: 0x34a070); p.water = Color(hex: 0x123a78)
        // Written as what comes out of the red filter: a very dark red, barely there.
        case "red": p.park = Color(hex: 0x2c2c2c); p.water = Color(hex: 0x222222)
        default: p.park = Color(hex: 0x17603f); p.water = Color(hex: 0x10294d)
        }
        return p
    }
    private static func base(_ look: String) -> MapPalette {
        switch look {
        case "day": return MapPalette(ground: Color(hex: 0xf3efe4),
                                      routeEdge: Color(hex: 0x7a2d00), route: Color(hex: 0xff6a00), routeW: 16, riddenEdge: .white, ridden: Color(hex: 0x1746c9), riddenW: 13, riddenDots: false,
                                      pointer: Color(hex: 0x141414), arrow: .white, edge: Ink.orange, pill: Ink.orange, pillInk: Ink.ink, text: .white, dotOn: Color(hex: 0x141414), dotOff: Color(hex: 0x8a8f99),
                                      main: .white, mainEdge: Color(hex: 0x8c96a6), connecting: Color(hex: 0x7d8694), residential: Color(hex: 0xa8acb4), service: Color(hex: 0xbfc2c7), trail: Color(hex: 0x3f8a4f),
                                      label: Color(hex: 0x1d2430))
        case "night": return MapPalette(ground: Color(hex: 0x1b4a8f),
                                        routeEdge: .white, route: Ink.orange, routeW: 16, riddenEdge: Color(hex: 0x1b4a8f), ridden: Color(hex: 0xffe14d), riddenW: 13, riddenDots: false,
                                        pointer: .white, arrow: Color(hex: 0x1b4a8f), edge: Ink.orange, pill: Ink.orange, pillInk: Ink.ink, text: .white, dotOn: .white, dotOff: Color(hex: 0x7f9cc8),
                                        main: Color(hex: 0xeaf1ff), mainEdge: Color(hex: 0x0d2a5c), connecting: Color(hex: 0xc3d3f0), residential: Color(hex: 0x86a5d6), service: Color(hex: 0x6286bd), trail: Color(hex: 0x9be3a6),
                                        label: .white)
        // Red night (board 24). The whole watch passes through the red filter (RedNight), so these are written as the
        // colors that come out of it as the board's: white is #ff5a4d, and greys are deeper reds.
        case "red": return MapPalette(ground: .black,
                                      routeEdge: .black, route: .white, routeW: 17, riddenEdge: nil, ridden: Color(hex: 0xc29690), riddenW: 9, riddenDots: true,
                                      pointer: .white, arrow: .black, edge: Ink.redEdge, pill: Ink.redEdge, pillInk: .black, text: .white, dotOn: .white, dotOff: Color(hex: 0x8a5850),
                                      main: Color(hex: 0xb0b0b0), mainEdge: Color(hex: 0x000000), connecting: Color(hex: 0x8c8c8c), residential: Color(hex: 0x6a6a6a), service: Color(hex: 0x484848), trail: Color(hex: 0x8c8c8c),
                                      label: .white)
        default: return MapPalette(ground: .black,
                                   routeEdge: .white, route: Ink.orange, routeW: 16, riddenEdge: .black, ridden: Color(hex: 0xffe14d), riddenW: 13, riddenDots: false,
                                   pointer: .white, arrow: .black, edge: Ink.orange, pill: Ink.orange, pillInk: Ink.ink, text: .white, dotOn: .white, dotOff: Color(hex: 0x5b6b85),
                                   main: Color(hex: 0xe6eaf0), mainEdge: Color(hex: 0x4a5466), connecting: Color(hex: 0xaab4c4), residential: Color(hex: 0x78808f), service: Color(hex: 0x4a515c), trail: Color(hex: 0x7fd08c),
                                   label: .white)
        }
    }
    /// The same map grey, when the phone's screens are asleep and the route ahead is the last they gave.
    func asleep() -> MapPalette {
        var p = self
        p.route = Ink.grey; p.ridden = Ink.grey; p.pill = Ink.grey
        return p
    }
}

/// Where things sit on the map page, in points, so the street names can keep clear of them.
struct MapLayout {
    var size: CGSize
    var k: CGFloat
    var clock: CGRect
    var top: CGFloat
    var hasRoad: Bool
    var hasFoot: Bool
    var dots: Int
    var scale: Bool
    var riderY: CGFloat { size.height * MapLogic.riderShare }
    var pillBlock: CGRect {
        let h = top + 8 * k + 46 * k + (hasRoad ? 8 * k + 38 * k : 0) + 4
        return CGRect(x: 0, y: 0, width: size.width, height: h)
    }
    var footBlock: CGRect {
        let h: CGFloat = hasFoot ? 24 * k + 36 * k + 6 : 0
        return CGRect(x: 0, y: size.height - h, width: size.width, height: h)
    }
    var scaleBlock: CGRect { CGRect(x: 30 * k, y: footBlock.minY - 30 - 4 * k, width: size.width * 0.42, height: 30) }
    var pointerBlock: CGRect { CGRect(x: size.width / 2 - 34 * k, y: riderY - 34 * k, width: 68 * k, height: 68 * k) }
    var dotsBlock: CGRect { CGRect(x: size.width - 26 * k, y: 140 * k, width: 26 * k, height: CGFloat(max(1, dots)) * 14 * k + 30 * k) }
    var obstacles: [CGRect] { [clock, pillBlock, footBlock, pointerBlock, dotsBlock] + (scale ? [scaleBlock] : []) }
    /// The screen less its rounded corners' reach.
    var bounds: CGRect { CGRect(origin: .zero, size: size).insetBy(dx: 10 * k + 4, dy: 10 * k + 4) }
}

/// The map: the roads by their importance, the route ahead bold, the road ridden, the rider's pointer, the main streets
/// named; the next turn on top (below the watch's own clock), distance left at the foot. It zooms by itself (the next
/// turn kept in view, Middle preferred, Near once the turn fits), or as the rider chooses: tap the map and turn the crown;
/// tap twice to let it zoom by itself again. No parkland, water or buildings.
struct MapPage: View {
    @EnvironmentObject var m: RideModel
    var body: some View {
        GeometryReader { g in
            let k = min(g.size.width / 396, g.size.height / 484)
            let old = m.screensAsleep
            let pal = old ? MapPalette.of(m.mapLook).asleep() : MapPalette.of(m.mapLook)
            let clock = MapLogic.clockBox(size: g.size, topInset: g.safeAreaInsets.top)
            let riderZoom = m.zoom.chosen != nil || m.zoom.crownZooms(m.now) || m.pictureScale
            let lay = MapLayout(size: g.size, k: k, clock: clock, top: 28 * k,
                                hasRoad: m.frame?.tn?.road != nil && m.frame?.off != true,
                                hasFoot: m.frame?.rl != nil, dots: m.pages.count, scale: riderZoom)
            ZStack {
                pal.ground
                MapDrawing(pal: pal, zoom: m.mapZoomShown, lay: lay)
                // The watch's own clock cannot be hidden (Apple: "There is no public API for developers to hide the
                // system time on watchOS"), and its digits are white. On the Day map only, the map itself shades darker
                // toward the top right, softly, with no edge, so the digits read on the pale ground (Todd, 11 Dec).
                if m.mapLook == "day" {
                    RadialGradient(colors: [Color.black.opacity(0.62), Color.black.opacity(0.38), Color.black.opacity(0)],
                                   center: UnitPoint(x: 0.84, y: 0.085), startRadius: 0, endRadius: g.size.width * 0.36)
                        .allowsHitTesting(false)
                }
                VStack(spacing: 8 * k) {
                    Top(k: k, pal: pal)
                    Spacer(minLength: 0)
                    if riderZoom { ScaleBar(zoom: m.mapZoomShown, pal: pal, imperial: m.imperial).frame(maxWidth: .infinity, alignment: .leading) }
                    if let left = m.frame?.rl {
                        Text("\(Words.ridden(left, m.imperial)) left\(m.frame?.eta.map { " · \(Words.minutesOfDay($0))" } ?? "")")
                            .font(barlow(24, .bold, k)).foregroundColor(.white).lineLimit(1).minimumScaleFactor(0.7)
                            .padding(.vertical, 4 * k).padding(.horizontal, 16 * k).background(RoundedRectangle(cornerRadius: 16 * k).fill(Color.black))
                    }
                }
                .padding(.top, lay.top).padding(.horizontal, 30 * k).padding(.bottom, 24 * k)
                ScreenEdge(color: old ? Ink.grey : pal.edge, k: k)
                MapGestureButton()
            }
            .environment(\.k, k)
        }
        .ignoresSafeArea()
        .contentShape(Rectangle())
        .onTapGesture(count: 2) { m.mapTappedTwice() }
        .onTapGesture { m.mapTapped() }
    }

    private struct Top: View {
        @EnvironmentObject var m: RideModel
        var k: CGFloat
        var pal: MapPalette
        var body: some View {
            if m.frame?.off == true {
                Text("OFF ROUTE · WAY BACK").font(barlow(30, .bold, k)).tracking(1 * k).foregroundColor(pal.pillInk).lineLimit(1).minimumScaleFactor(0.7)
                    .padding(.vertical, 8 * k).padding(.horizontal, 20 * k).background(Capsule().fill(m.red ? pal.pill : Ink.amber))
                    .clearOfClock(center: true)
            } else if let t = m.frame?.tn {
                HStack(spacing: 12 * k) {
                    TurnArrow(kind: t.kind, color: pal.pillInk).frame(width: 34 * k)
                    Text(Words.toTurn(t.inM, m.imperial)).font(barlow(34, .bold, k))
                }
                .foregroundColor(pal.pillInk).padding(.vertical, 8 * k).padding(.horizontal, 20 * k).background(Capsule().fill(pal.pill))
                .clearOfClock(center: true)
                // The street of the next turn is always named, whatever its size.
                if let road = t.road {
                    Text(MapLogic.abbreviate(road)).font(barlow(26, .bold, k)).foregroundColor(.white).lineLimit(1).minimumScaleFactor(0.6)
                        .padding(.vertical, 2 * k).padding(.horizontal, 14 * k).background(RoundedRectangle(cornerRadius: 14 * k).fill(Color.black))
                }
            } else if m.frame?.rid == nil, m.frame?.ptr != nil {
                Text("BACK TO START").font(barlow(26, .bold, k)).tracking(1 * k).foregroundColor(.white)
                    .padding(.vertical, 6 * k).padding(.horizontal, 16 * k).background(Capsule().fill(Color.black))
                    .clearOfClock(center: true)
            }
        }
    }
}

/// The scale shown while the rider zooms: a bar of a round length and its words.
struct ScaleBar: View {
    var zoom: MapZoom
    var pal: MapPalette
    var imperial: Bool
    var body: some View {
        GeometryReader { g in
            let s = MapLogic.scale(zoom, width: g.size.width / 0.42, imperial: imperial)
            VStack(alignment: .leading, spacing: 2) {
                Text(s.words).font(.custom("BarlowSemiCondensed-Bold", size: 15)).foregroundColor(.white)
                    .padding(.horizontal, 5).background(RoundedRectangle(cornerRadius: 4).fill(Color.black))
                Rectangle().fill(Color.black).frame(width: s.points + 2, height: 5)
                    .overlay(Rectangle().fill(Color.white).frame(width: s.points, height: 2))
            }
        }
        .frame(height: 30)
    }
}

/// Double tap with finger and thumb, on the map page, steps the zoom (watches that have it).
struct MapGestureButton: View {
    @EnvironmentObject var m: RideModel
    var body: some View {
        #if os(watchOS)
        if #available(watchOS 11.0, *) {
            Button { m.mapGesture() } label: { Color.clear.frame(width: 1, height: 1) }
                .buttonStyle(.plain).opacity(0.01).handGestureShortcut(.primaryAction)
        }
        #endif
    }
}

/// The drawing itself, in metres round the rider, turned so the way the rider faces is up.
struct MapDrawing: View {
    @EnvironmentObject var m: RideModel
    var pal: MapPalette
    var zoom: MapZoom
    var lay: MapLayout
    var body: some View {
        Canvas { ctx, size in
            guard let p = m.frame?.pos, p.count >= 2, let la = p[0], let lo = p[1] else { return }
            let k = lay.k
            let heading = (p.count > 2 ? p[2] : nil).flatMap { $0 >= 0 ? $0 : nil } ?? 0
            let mpp = zoom.acrossM / Double(size.width)
            let centre = CGPoint(x: size.width / 2, y: lay.riderY)
            let rad = -heading * .pi / 180, cosL = cos(la * .pi / 180)
            func pt(_ a: [Double]) -> CGPoint {
                let x = (a[1] - lo) * cosL * 111_320 / mpp, y = -(a[0] - la) * 110_540 / mpp
                return CGPoint(x: centre.x + x * cos(rad) - y * sin(rad), y: centre.y + x * sin(rad) + y * cos(rad))
            }
            let view = CGRect(origin: .zero, size: size).insetBy(dx: -40, dy: -40)
            /// A line, or nil when no part of it is near the screen.
            func line(_ pts: [[Double]]) -> Path? {
                var path = Path(), seen = false
                var last: CGPoint?
                for a in pts where a.count >= 2 {
                    let q = pt(a)
                    if view.contains(q) { seen = true }
                    if let l = last { if view.contains(q) || view.contains(l) { path.addLine(to: q) } else { path.move(to: q) } } else { path.move(to: q) }
                    last = q
                }
                return seen ? path : nil
            }
            // The roads, smallest first, each kind as one plain line (only main roads have an edge); ends square, not
            // rounded into blobs; widths in points, the same at every zoom.
            let roads = m.roads
            // Parkland, woods and water, flat under the roads (11 Dec).
            for kind in [0, 1] {
                var all = Path()
                for a in roads.a where a.kind == kind && a.pts.count > 2 {
                    var p = Path(); p.addLines(a.pts.map(pt)); p.closeSubpath(); all.addPath(p)
                }
                if !all.isEmpty { ctx.fill(all, with: .color(kind == 0 ? pal.park : pal.water)) }
            }
            for kind in MapLogic.drawOrder {
                guard let st = MapLogic.style(kind: kind, zoom: zoom) else { continue }
                var all = Path()
                for (i, l) in roads.l.enumerated() where roads.kind(i) == kind { if let path = line(l) { all.addPath(path) } }
                if all.isEmpty { continue }
                let color = pal.road(kind).opacity(st.faint ? 0.75 : 1)
                if st.edge > 0 { ctx.stroke(all, with: .color(pal.mainEdge), style: StrokeStyle(lineWidth: st.width + 2 * st.edge, lineCap: .butt, lineJoin: .round)) }
                ctx.stroke(all, with: .color(color), style: StrokeStyle(lineWidth: st.width, lineCap: .butt, lineJoin: .round, dash: st.dashed ? [4, 3] : []))
            }
            let round = { (w: CGFloat) in StrokeStyle(lineWidth: w * k, lineCap: .round, lineJoin: .round) }
            if !m.routePts.isEmpty, let route = line(m.routePts) {
                ctx.stroke(route, with: .color(pal.routeEdge), style: round(pal.routeW + 7))
                ctx.stroke(route, with: .color(pal.route), style: round(pal.routeW))
            }
            if m.trail.count > 1, let ridden = line(m.trail) {
                if let e = pal.riddenEdge { ctx.stroke(ridden, with: .color(e), style: round(pal.riddenW + 9)) }
                // In Red night the road ridden is told by its shape, a dotted line, not by its color.
                ctx.stroke(ridden, with: .color(pal.ridden), style: pal.riddenDots ? StrokeStyle(lineWidth: pal.riddenW * k, lineCap: .round, lineJoin: .round, dash: [2 * k, 16 * k]) : round(pal.riddenW))
            }
            if let b = m.frame?.ptr, b.count >= 2 {
                var path = Path(); path.move(to: centre); path.addLine(to: pt(b))
                ctx.stroke(path, with: .color(m.red ? pal.route : Ink.amber), style: StrokeStyle(lineWidth: 6 * k, lineCap: .round, dash: [14 * k, 12 * k]))
            }
            // The names (Todd, 11 Dec): main and connecting roads, the road the rider is on, and the larger parks and
            // lakes; then, in the lighter, smaller style, the next two named streets the route crosses or meets ahead
            // of the rider; in variant "b" also the named streets nearest the rider. At most six ("a") or eight ("b"),
            // upright, never over anything else (the route included), left out when there is no room.
            let turnRoad = m.frame?.tn?.road.map(MapLogic.abbreviate)
            let variant = m.nameVariant
            let bigFont = Font.custom("BarlowSemiCondensed-Bold", size: 15)
            let smallFont = Font.custom("BarlowSemiCondensed-SemiBold", size: 13)
            var cands: [MapLogic.LabelCandidate] = []
            var texts: [String: GraphicsContext.ResolvedText] = [:]
            func resolved(_ name: String, small: Bool) -> GraphicsContext.ResolvedText {
                let key = (small ? "s|" : "b|") + name
                if let t = texts[key] { return t }
                let t = ctx.resolve(Text(name).font(small ? smallFont : bigFont).foregroundColor(small ? pal.label.opacity(0.85) : pal.label))
                texts[key] = t
                return t
            }
            // The road the rider is on, if it has a name.
            var onRoad: String?
            var best: CGFloat = 16
            for r in roads.n { for q in r.pts.map(pt) { let d = hypot(q.x - centre.x, q.y - centre.y); if d < best { best = d; onRoad = MapLogic.abbreviate(r.name) } } }
            // The route ahead of the rider, on the screen, in order.
            let routeScreen = m.routePts.map(pt)
            var riderAt = 0, nearest = CGFloat.infinity
            for (i, q) in routeScreen.enumerated() { let d = hypot(q.x - centre.x, q.y - centre.y); if d < nearest { nearest = d; riderAt = i } }
            let ahead = Array(routeScreen.enumerated().dropFirst(riderAt)).filter { lay.bounds.contains($0.element) }
            // Named streets the route crosses or meets ahead, by how soon; and (variant "b") the named streets nearest.
            var meets: [String: Int] = [:], close: [String: CGFloat] = [:]
            for r in roads.n where r.kind == 2 {
                let name = MapLogic.abbreviate(r.name)
                for q in r.pts.map(pt) where lay.bounds.contains(q) {
                    if let hit = ahead.first(where: { hypot($0.element.x - q.x, $0.element.y - q.y) < 9 }) { meets[name] = min(meets[name] ?? .max, hit.offset) }
                    close[name] = min(close[name] ?? .infinity, hypot(q.x - centre.x, q.y - centre.y))
                }
            }
            let skip: Set<String> = Set([turnRoad, onRoad].compactMap { $0 })
            let crossing = meets.filter { !skip.contains($0.key) }.sorted { $0.value < $1.value }.prefix(2).map { $0.key }
            let nearby = variant == "b" ? close.filter { !skip.contains($0.key) && !crossing.contains($0.key) }.sorted { $0.value < $1.value }.prefix(4).map { $0.key } : []
            for r in roads.n {
                let name = MapLogic.abbreviate(r.name)
                if name == turnRoad { continue }
                let riding = name == onRoad
                let role: Int
                if riding { role = -1 }
                else if r.kind <= 1, MapLogic.style(kind: r.kind, zoom: zoom) != nil { role = r.kind }
                else if crossing.contains(name) { role = 3 }
                else if nearby.contains(name) { role = 4 }
                else { continue }
                let small = role >= 3
                let pts = r.pts.map(pt)
                var shown: CGFloat = 0
                if pts.count > 1 { for i in 1..<pts.count where lay.bounds.contains(pts[i]) && lay.bounds.contains(pts[i - 1]) { shown += hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y) } }
                if shown < (small ? 10 : 30) && !riding { continue }
                if role == 3 { shown = CGFloat(100_000 - (meets[name] ?? 0)) }
                if role == 4 { shown = 100_000 - (close[name] ?? 0) }
                let sz = resolved(name, small: small).measure(in: size)
                // Places along the road, and beside it on either side, from the middle of its visible part outward
                // (the rider's road: nearest the pointer, ahead of it).
                let off = sz.height / 2 + 5
                var spots: [CGPoint] = []
                if pts.count > 1 {
                    for i in 1..<pts.count where lay.bounds.contains(pts[i]) || lay.bounds.contains(pts[i - 1]) {
                        let a = pts[i - 1], b = pts[i], d = max(0.001, hypot(b.x - a.x, b.y - a.y)), n = max(1, Int(d / 10))
                        let nx = -(b.y - a.y) / d * off, ny = (b.x - a.x) / d * off
                        for j in 0...n {
                            let f = CGFloat(j) / CGFloat(n), p = CGPoint(x: a.x + f * (b.x - a.x), y: a.y + f * (b.y - a.y))
                            spots.append(p); spots.append(CGPoint(x: p.x + nx, y: p.y + ny)); spots.append(CGPoint(x: p.x - nx, y: p.y - ny))
                        }
                    }
                }
                let mid = riding ? CGPoint(x: centre.x, y: centre.y - 50) : (spots.isEmpty ? CGPoint.zero : spots[spots.count / 2])
                spots.sort { hypot($0.x - mid.x, $0.y - mid.y) < hypot($1.x - mid.x, $1.y - mid.y) }
                cands.append(.init(name: name, kind: role, spots: spots, size: CGSize(width: sz.width + 4, height: sz.height), shown: shown, small: small))
            }
            // The larger parks and lakes, named at their middles when there is room (counted within the limit).
            for a in roads.an where a.at.count == 2 {
                let c = pt(a.at)
                guard lay.bounds.contains(c) else { continue }
                let sz = resolved(a.name, small: true).measure(in: size)
                let spots = [c] + [(0, -14), (0, 14), (-20, 0), (20, 0), (0, -28), (0, 28)].map { CGPoint(x: c.x + CGFloat($0.0), y: c.y + CGFloat($0.1)) }
                cands.append(.init(name: a.name, kind: 2, spots: spots, size: CGSize(width: sz.width + 4, height: sz.height), shown: 0, small: true))
            }
            // Names keep off the route and the road ridden too, so neither is hidden.
            var lines: [CGRect] = []
            for pts in [m.routePts, m.trail] {
                var last: CGPoint?
                for a in pts where a.count >= 2 {
                    let q = pt(a)
                    guard lay.bounds.insetBy(dx: -20, dy: -20).contains(q) else { last = nil; continue }
                    let n = last.map { max(1, Int(hypot(q.x - $0.x, q.y - $0.y) / 6)) } ?? 1
                    for j in 1...n {
                        let f = CGFloat(j) / CGFloat(n), c = last.map { CGPoint(x: $0.x + f * (q.x - $0.x), y: $0.y + f * (q.y - $0.y)) } ?? q
                        let r = pal.routeW * k / 2 + 3
                        lines.append(CGRect(x: c.x - r, y: c.y - r, width: 2 * r, height: 2 * r))
                    }
                    last = q
                }
            }
            for lab in MapLogic.placeLabels(cands, obstacles: lay.obstacles + lines, bounds: lay.bounds, max: MapLogic.nameLimit(variant)) {
                let c = CGPoint(x: lab.rect.midX, y: lab.rect.midY)
                let halo = ctx.resolve(Text(lab.name).font(lab.small ? smallFont : bigFont).foregroundColor(pal.ground))
                for (dx, dy) in [(-1.5, 0.0), (1.5, 0), (0, -1.5), (0, 1.5), (-1.1, -1.1), (1.1, 1.1), (-1.1, 1.1), (1.1, -1.1)] {
                    ctx.draw(halo, at: CGPoint(x: c.x + dx, y: c.y + dy))
                }
                ctx.draw(resolved(lab.name, small: lab.small), at: c)
            }
            // The rider: a pointer in a ring, always pointing up (the way they face).
            ctx.fill(Path(ellipseIn: CGRect(x: centre.x - 28 * k, y: centre.y - 28 * k, width: 56 * k, height: 56 * k)), with: .color(pal.pointer))
            var arrow = Path()
            arrow.move(to: CGPoint(x: centre.x, y: centre.y - 22 * k)); arrow.addLine(to: CGPoint(x: centre.x + 17 * k, y: centre.y + 16 * k))
            arrow.addLine(to: CGPoint(x: centre.x, y: centre.y + 7 * k)); arrow.addLine(to: CGPoint(x: centre.x - 17 * k, y: centre.y + 16 * k)); arrow.closeSubpath()
            ctx.fill(arrow, with: .color(pal.arrow))
        }
    }
    static func metres(_ a: Double, _ b: Double, _ c: Double, _ d: Double) -> Double {
        let x = (d - b) * cos(a * .pi / 180) * 111_320, y = (c - a) * 110_540
        return (x * x + y * y).squareRoot()
    }
}

// MARK: - Board 16: the end of a ride

struct SummaryView: View {
    @EnvironmentObject var m: RideModel
    var end: Frame.End
    var body: some View {
        let saved = end.how == "saved"
        Board(edge: saved ? (m.red ? Ink.redEdge : Color(hex: 0x35d07f)) : Ink.rim) { Inner(end: end) }
    }
    private struct Inner: View {
        @EnvironmentObject var m: RideModel
        @Environment(\.k) var k
        var end: Frame.End
        var body: some View {
            let saved = end.how == "saved"
            HStack(spacing: 10 * k) {
                if saved {
                    Path { p in p.move(to: CGPoint(x: 3 * k, y: 12 * k)); p.addLine(to: CGPoint(x: 11 * k, y: 20 * k)); p.addLine(to: CGPoint(x: 27 * k, y: 4 * k)) }
                        .stroke(m.red ? Color.white : Color(hex: 0x35d07f), style: StrokeStyle(lineWidth: 5 * k, lineCap: .round, lineJoin: .round)).frame(width: 30 * k, height: 24 * k)
                }
                Text(saved ? "RIDE SAVED" : end.how == "practice" ? "SIMULATED RIDE" : "RIDE DISCARDED").font(barlow(28, .bold, k)).tracking(3 * k)
                    .foregroundColor(m.red ? .white : saved ? Color(hex: 0x35d07f) : Ink.amber).lineLimit(1).minimumScaleFactor(0.8)
            }.clearOfClock(center: true).padding(.top, 4 * k)
            Text(Words.clock(end.rt)).font(barlow(84, .bold, k)).lineLimit(1).minimumScaleFactor(0.6)
            let cells = Self.cells(end)
            if !cells.isEmpty {
                let cols = [GridItem(.flexible(), spacing: 8 * k), GridItem(.flexible(), spacing: 8 * k)]
                LazyVGrid(columns: cols, spacing: 10 * k) {
                    ForEach(cells, id: \.0) { c in
                        VStack(spacing: 0) {
                            Caption(text: c.0, color: Ink.soft)
                            HStack(alignment: .firstTextBaseline, spacing: 0) {
                                Text(c.1).font(barlow(44, .bold, k))
                                Text(c.2.isEmpty ? "" : " \(c.2)").font(barlow(22, .semibold, k)).foregroundColor(Ink.soft)
                            }.lineLimit(1).minimumScaleFactor(0.6)
                        }
                    }
                }.padding(.top, 4 * k)
            }
            Spacer(minLength: 0)
            Text(saved ? "The full ride is on your iPhone" : end.how == "practice" ? "Simulated rides are not saved" : "The ride was discarded on your iPhone").font(barlow(20, .semibold, k)).foregroundColor(Ink.soft)
            Pill(title: "DONE", fill: Ink.button, ink: .white, height: 62, size: 26, primary: true) { m.dismissEnd() }
        }
        /// Only what the ride has numbers for (board 16).
        static func cells(_ e: Frame.End) -> [(String, String, String)] {
            var out: [(String, String, String)] = []
            if let d = e.d { out.append(("DISTANCE", Words.distanceNumber(d, e.im), e.im ? "mi" : "km")) }
            if let a = e.asc { out.append(("CLIMB", (e.im ? Int((a * 3.28084).rounded()) : Int(a.rounded())).formatted(), e.im ? "ft" : "m")) }
            if let p = e.pw { out.append(("AVG POWER", String(Int(p.rounded())), "W")) }
            if let h = e.hr { out.append(("AVG HEART", String(Int(h.rounded())), "")) }
            return out
        }
    }
}
