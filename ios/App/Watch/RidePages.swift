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
            .environment(\.k, k).environment(\.screen, g.size)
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
    /// Street names (11 Dec, afternoon, from the proof): side streets and trails a little lighter; a main road's name in
    /// dark letters where the main road is pale (Night, Black, Red night); parks' and lakes' names.
    var label2: Color = .white
    var mainNameInk: Color = .black
    var parkName: Color = .white
    var waterName: Color = .white

    func road(_ kind: Int) -> Color { [main, connecting, residential, service, trail][max(0, min(4, kind))] }

    static func of(_ look: String) -> MapPalette {
        var p = base(look)
        switch look {
        case "day": p.park = Color(hex: 0xbfe3a8); p.water = Color(hex: 0xa9cdea)
            p.label2 = Color(hex: 0x4a5564); p.parkName = Color(hex: 0x3f7a3a); p.waterName = Color(hex: 0x2c6fa8)
        case "night": p.park = Color(hex: 0x245f6e); p.water = Color(hex: 0x123a78)  // quiet, behind the roads (11 Dec, evening)
            p.label2 = Color(hex: 0xdbe6ff); p.mainNameInk = Color(hex: 0x0f2f63); p.parkName = Color(hex: 0xa9efc0); p.waterName = Color(hex: 0xcfe6ff)
        // Written as what comes out of the red filter: a very dark red, barely there.
        case "red": p.park = Color(hex: 0x2c2c2c); p.water = Color(hex: 0x222222)
            p.label2 = Color(hex: 0xd0d0d0); p.mainNameInk = .black; p.parkName = Color(hex: 0xd0d0d0); p.waterName = Color(hex: 0xd0d0d0)
        default: p.park = Color(hex: 0x17603f); p.water = Color(hex: 0x10294d)
            p.label2 = Color(hex: 0xd5dbe6); p.mainNameInk = Color(hex: 0x0b0d12); p.parkName = Color(hex: 0x8fe0ae); p.waterName = Color(hex: 0xa9cdfb)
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
    /// The top banner's height (brief of 11 Dec, afternoon), and the map's look.
    var banner: CGFloat = 0
    var look = "black"
    var riderY: CGFloat { size.height * MapLogic.riderShare }
    var pillBlock: CGRect { CGRect(x: 0, y: 0, width: size.width, height: banner) }
    var footBlock: CGRect {
        let h: CGFloat = hasFoot ? 24 * k + 36 * k + 6 : 0
        return CGRect(x: 0, y: size.height - h, width: size.width, height: h)
    }
    /// The foot band's pill itself (the proof's 70 to 352 by 62 pixels), for the names.
    var footPill: CGRect {
        guard hasFoot else { return .zero }
        let p = { (v: CGFloat) in MapNames.px(v, width: size.width) }
        return CGRect(x: p(70), y: size.height - p(78), width: size.width - p(140), height: p(62))
    }
    var scaleBlock: CGRect { CGRect(x: 30 * k, y: footBlock.minY - 30 - 4 * k, width: size.width * 0.42, height: 30) }
    var pointerBlock: CGRect { CGRect(x: size.width / 2 - 34 * k, y: riderY - 34 * k, width: 68 * k, height: 68 * k) }
    var dotsBlock: CGRect { CGRect(x: size.width - 26 * k, y: 140 * k, width: 26 * k, height: CGFloat(max(1, dots)) * 14 * k + 30 * k) }
    /// The side cues' places (25 Dec): kept free of names whether or not music plays, so no name jumps when it starts.
    var cueBlocks: [CGRect] { [true, false].map { SideCue.rect(size, k: k, left: $0).insetBy(dx: -2 * k, dy: -2 * k) } }
    var obstacles: [CGRect] { [clock, pillBlock, footBlock, pointerBlock, dotsBlock] + (scale ? [scaleBlock] : []) }
    /// The screen less its rounded corners' reach.
    var bounds: CGRect { CGRect(origin: .zero, size: size).insetBy(dx: 10 * k + 4, dy: 10 * k + 4) }
}

/// What the map's top banner says (brief of 11 Dec, afternoon): the next turn; off route and the way back; back to the
/// start; or, with no route, the ride itself. Never the street the rider is on: a street in the banner is read as the
/// street to turn onto.
enum BannerSays: Equatable {
    case turn(kind: String, distance: String, road: String?)
    case offRoute(back: String?)
    case backToStart(distance: String?)
    case ride(time: String, distance: String)
    var twoLines: Bool {
        switch self {
        case .turn(_, _, let road): return road != nil
        case .ride: return false
        default: return true
        }
    }
    @MainActor static func of(_ m: RideModel) -> BannerSays {
        let f = m.frame
        func toPointer() -> Double? {
            guard let p = f?.pos, p.count >= 2, let la = p[0], let lo = p[1], let b = f?.ptr, b.count >= 2 else { return nil }
            return MapDrawing.metres(la, lo, b[0], b[1])
        }
        if f?.off == true { return .offRoute(back: toPointer().map { Words.toTurn($0, m.imperial) }) }
        if let t = f?.tn { return .turn(kind: t.kind, distance: Words.toTurn(t.inM, m.imperial), road: t.road.map(MapLogic.abbreviate)) }
        if f?.rid == nil, m.backToStart, f?.ptr != nil { return .backToStart(distance: toPointer().map { Words.toTurn($0, m.imperial) }) }
        return .ride(time: Words.clock(m.rideTime), distance: Words.ridden(f?.d ?? 0, m.imperial))
    }
}

/// The banner across the top of the map page: flush with the top and sides, its bottom corners rounded; near-black on
/// Day and Night, black with a thin grey outline on Black, black with a thin red outline on Red night. The watch's own
/// clock sits at the right of its first line, always white on the dark ground.
struct MapBannerView: View {
    var says: BannerSays
    var look: String
    var height: CGFloat
    static func path(size: CGSize, height h: CGFloat) -> Path {
        let r = MapNames.px(30, width: size.width)
        var p = Path()
        p.move(to: .zero); p.addLine(to: CGPoint(x: size.width, y: 0)); p.addLine(to: CGPoint(x: size.width, y: h - r))
        p.addArc(center: CGPoint(x: size.width - r, y: h - r), radius: r, startAngle: .degrees(0), endAngle: .degrees(90), clockwise: false)
        p.addLine(to: CGPoint(x: r, y: h))
        p.addArc(center: CGPoint(x: r, y: h - r), radius: r, startAngle: .degrees(90), endAngle: .degrees(180), clockwise: false)
        p.closeSubpath()
        return p
    }
    var body: some View {
        Canvas { ctx, size in
            let W = size.width
            func p(_ v: CGFloat) -> CGFloat { MapNames.px(v, width: W) }
            let shape = Self.path(size: size, height: height)
            ctx.fill(shape, with: .color(look == "black" || look == "red" ? .black : Color(hex: 0x0d0f14)))
            // Written for Red night as what comes out of its red filter: a grey that comes out a dim red.
            if look == "black" { ctx.stroke(shape, with: .color(Color(hex: 0x4a5260)), lineWidth: p(3)) }
            if look == "red" { ctx.stroke(shape, with: .color(Color(hex: 0xa0a0a0)), lineWidth: p(3)) }
            let mid = MapBanner.clockMid(height: size.height), x0 = p(54), line2 = mid + p(45)
            func text(_ t: String, _ px: CGFloat, _ bold: Bool, _ c: Color) -> GraphicsContext.ResolvedText {
                ctx.resolve(Text(t).font(.custom(bold ? "BarlowSemiCondensed-SemiBold" : "BarlowSemiCondensed-Medium", fixedSize: p(px))).foregroundColor(c))
            }
            /// A line that must fit the banner's width: smaller type for a long street name, down to six tenths.
            func fitted(_ t: String, _ px: CGFloat, _ c: Color, maxWidth: CGFloat) -> GraphicsContext.ResolvedText {
                var s = px
                var r = text(t, s, true, c)
                while r.measure(in: size).width > maxWidth && s > px * 0.6 { s -= 1; r = text(t, s, true, c) }
                return r
            }
            let soft = Color(hex: 0xffb37a)
            switch says {
            case let .turn(kind, distance, road):
                let w = p(40), h = w * 130 / 150
                let arrow = ArrowShape(kind: kind).path(in: CGRect(x: 0, y: 0, width: w, height: h)).offsetBy(dx: x0 - p(4), dy: mid - h / 2)
                ctx.stroke(arrow, with: .color(Ink.orange), style: StrokeStyle(lineWidth: w * 22 / 150, lineCap: .round, lineJoin: .round))
                ctx.draw(text(distance, 44, true, .white), at: CGPoint(x: p(104), y: mid), anchor: .leading)
                if let road = road { ctx.draw(fitted(road, 30, soft, maxWidth: W - x0 - p(34)), at: CGPoint(x: x0, y: line2), anchor: .leading) }
            case let .offRoute(back):
                ctx.draw(text("Off route", 40, true, Ink.amber), at: CGPoint(x: x0, y: mid), anchor: .leading)
                ctx.draw(fitted(back.map { "\($0) back to the route" } ?? "Back to the route", 28, soft, maxWidth: W - x0 - p(34)), at: CGPoint(x: x0, y: line2), anchor: .leading)
            case let .backToStart(distance):
                ctx.draw(text(distance ?? "Start", 44, true, .white), at: CGPoint(x: x0, y: mid), anchor: .leading)
                ctx.draw(text("Back to start", 30, true, soft), at: CGPoint(x: x0, y: line2), anchor: .leading)
            case let .ride(time, distance):
                let t = text(time, 32, true, .white)
                ctx.draw(t, at: CGPoint(x: x0, y: mid), anchor: .leading)
                ctx.draw(text(distance, 26, false, Ink.soft), at: CGPoint(x: x0 + t.measure(in: size).width + p(14), y: mid + p(1)), anchor: .leading)
            }
        }
        .allowsHitTesting(false)
    }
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
            let clock = ClockCorner.clock(g.size)
            let riderZoom = m.zoom.chosen != nil || m.zoom.crownZooms(m.now) || m.pictureScale
            let says = BannerSays.of(m)
            let bh = MapBanner.height(size: g.size, twoLines: says.twoLines)
            let lay = MapLayout(size: g.size, k: k, clock: clock, top: 28 * k,
                                hasRoad: m.frame?.tn?.road != nil && m.frame?.off != true,
                                hasFoot: m.frame?.rl != nil, dots: m.pages.count, scale: riderZoom, banner: bh, look: m.mapLook)
            ZStack {
                pal.ground
                MapDrawing(pal: pal, zoom: m.mapZoomShown, lay: lay)
                VStack(spacing: 8 * k) {
                    Spacer(minLength: 0)
                    if riderZoom { ScaleBar(zoom: m.mapZoomShown, pal: pal, imperial: m.imperial).frame(maxWidth: .infinity, alignment: .leading) }
                    if let left = m.frame?.rl {
                        Text("\(Words.ridden(left, m.imperial)) left\(m.frame?.eta.map { " · \(Words.minutesOfDay($0))" } ?? "")")
                            .font(barlow(24, .bold, k)).foregroundColor(.white).lineLimit(1).minimumScaleFactor(0.7)
                            .padding(.vertical, 4 * k).padding(.horizontal, 16 * k).background(RoundedRectangle(cornerRadius: 16 * k).fill(Color.black))
                    }
                }
                .padding(.top, bh).padding(.horizontal, 30 * k).padding(.bottom, 24 * k)
                // No colored edge on the map page (11 Dec, evening): the map runs to the screen's edge, as in the proofs.
                // Nothing of the map shows under the watch's clock in any look (no shading, no shadow).
                MapBannerView(says: says, look: m.mapLook, height: bh)
                MapGestureButton()
            }
            .environment(\.k, k).environment(\.screen, g.size)
        }
        .ignoresSafeArea()
        .contentShape(Rectangle())
        .onTapGesture(count: 2) { m.mapTappedTwice() }
        .onTapGesture { m.mapTapped() }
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
            if let b = m.frame?.ptr, b.count >= 2, m.frame?.off == true || (m.frame?.rid == nil && m.backToStart) {
                var path = Path(); path.move(to: centre); path.addLine(to: pt(b))
                ctx.stroke(path, with: .color(m.red ? pal.route : Ink.amber), style: StrokeStyle(lineWidth: 6 * k, lineCap: .round, dash: [14 * k, 12 * k]))
            }
            // The names (brief of 11 Dec, afternoon; MapNames.place has the rules): the rider's own street level beside
            // the pointer, other roads along their own line, fewer as the view zooms out, only where they fit cleanly.
            let W = size.width
            func px(_ v: CGFloat) -> CGFloat { MapNames.px(v, width: W) }
            let routeScreen = m.routePts.map(pt)
            var riderAt = 0, nearest = CGFloat.infinity
            for (i, q) in routeScreen.enumerated() { let d = hypot(q.x - centre.x, q.y - centre.y); if d < nearest { nearest = d; riderAt = i } }
            let ahead: [CGPoint] = routeScreen.isEmpty ? [] : [centre] + Array(routeScreen.dropFirst(riderAt + 1))
            let ridden = m.trail.map(pt) + [centre]
            var widths: [Int: CGFloat] = [:]
            for kind in 0...4 { if let st = MapLogic.style(kind: kind, zoom: zoom) { widths[kind] = st.width + 2 * st.edge } }
            let scene = MapNames.Scene(size: size, zoom: zoom, pointer: centre,
                                       blocks: [lay.pillBlock, lay.footPill, lay.dotsBlock] + lay.cueBlocks + (lay.scale ? [lay.scaleBlock] : []),
                                       routeAhead: ahead, ridden: m.trail.isEmpty ? [] : ridden,
                                       turnRoad: m.frame?.off == true ? nil : m.frame?.tn?.road.map(MapLogic.abbreviate), roadWidth: widths,
                                       pointsPerMetre: CGFloat(1 / mpp))
            let named = m.namedJoined.map { MapNames.Road(kind: $0.kind, name: MapLogic.abbreviate($0.name), pts: $0.pts.map(pt)) }
            let areas = roads.an.filter { $0.at.count == 2 }.map { MapNames.Area(kind: $0.kind, name: $0.name, at: pt($0.at)) }
            func font(_ size: CGFloat, _ bold: Bool) -> Font { .custom(bold ? "BarlowSemiCondensed-SemiBold" : "BarlowSemiCondensed-Medium", fixedSize: size) }
            // Each letter's width as set in the whole name: the widths of the name's beginnings, one letter longer each
            // time, less the one before (kerning kept; a single letter measured alone comes out wider than it sets).
            var widthsOf: [String: [CGFloat]] = [:]
            func advances(_ text: String, _ size: CGFloat, _ bold: Bool) -> [CGFloat] {
                let key = "\(bold ? 1 : 0)|\(Int(size * 10))|\(text)"
                if let w = widthsOf[key] { return w }
                func width(_ t: String) -> CGFloat { ctx.resolve(Text(t).font(font(size, bold))).measure(in: CGSize(width: 1000, height: 100)).width }
                // A space at the end of a beginning may not be measured, so it is measured between two letters.
                let space = max(0, width("n n") - width("nn"))
                var out: [CGFloat] = [], last: CGFloat = 0, prefix = ""
                for ch in text {
                    prefix.append(ch)
                    if ch == " " { out.append(space); last += space; continue }
                    let w = width(prefix)
                    out.append(max(0, w - last)); last = w
                }
                widthsOf[key] = out
                return out
            }
            let placed = MapNames.place(roads: named, areas: areas, scene: scene, advances: advances)
            // Each name with a thin edge of the ground color; on a pale main road (Night, Black, Red night) dark letters
            // edged with the road's own color, so the name reads as printed on the road. All edges first, then letters.
            let dark = lay.look != "day"
            func colors(_ st: MapNames.Style, _ size: CGFloat) -> (ink: Color, halo: Color, r: CGFloat) {
                switch st {
                case .main: return dark ? (pal.mainNameInk, pal.main, size * 0.1) : (pal.label, pal.ground.opacity(0.92), size * 0.11)
                case .connecting: return (pal.label, pal.ground.opacity(0.92), size * 0.11)
                case .minor, .trail: return (pal.label2, pal.ground.opacity(0.92), size * 0.11)
                case .rider: return (pal.label, pal.ground.opacity(0.95), size * 0.13)
                case .park: return (pal.parkName, pal.ground.opacity(0.9), px(2.5))
                case .water: return (pal.waterName, pal.ground.opacity(0.9), px(2.5))
                }
            }
            for pass in 0...1 {
                for pl in placed {
                    let c = colors(pl.style, pl.size), f = font(pl.size, pl.bold)
                    for g in pl.glyphs {
                        var l = ctx
                        l.translateBy(x: g.at.x, y: g.at.y)
                        if g.angle != 0 { l.rotate(by: .radians(Double(g.angle))) }
                        if pass == 0 {
                            let h = l.resolve(Text(g.ch).font(f).foregroundColor(c.halo))
                            for i in 0..<10 { let a = Double(i) * .pi / 5; l.draw(h, at: CGPoint(x: cos(a) * c.r, y: sin(a) * c.r), anchor: .center) }
                        } else {
                            l.draw(l.resolve(Text(g.ch).font(f).foregroundColor(c.ink)), at: .zero, anchor: .center)
                        }
                    }
                }
            }
            // The pictures mode's check of the rules: why each name was placed or left out.
            if m.pictureScreen?.hasSuffix("-why") == true {
                for (i, w) in MapNames.why.prefix(14).enumerated() {
                    ctx.draw(ctx.resolve(Text(w).font(.system(size: 7.5)).foregroundColor(.red)), at: CGPoint(x: 8, y: lay.banner + 6 + CGFloat(i) * 9), anchor: .topLeading)
                }
            }
            // The rider: a pointer in a ring, always pointing up (the way they face), the proof's size.
            let rr = px(20)
            ctx.fill(Path(ellipseIn: CGRect(x: centre.x - rr, y: centre.y - rr, width: 2 * rr, height: 2 * rr)), with: .color(pal.pointer))
            var arrow = Path()
            arrow.move(to: CGPoint(x: centre.x, y: centre.y - px(12))); arrow.addLine(to: CGPoint(x: centre.x + px(9), y: centre.y + px(10)))
            arrow.addLine(to: CGPoint(x: centre.x, y: centre.y + px(5))); arrow.addLine(to: CGPoint(x: centre.x - px(9), y: centre.y + px(10))); arrow.closeSubpath()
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
