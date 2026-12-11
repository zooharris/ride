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
        VStack(spacing: 0) {
            Caption(text: r.unit.isEmpty || r.unit == "%" ? r.name.uppercased() : "\(r.name.uppercased()) · \(r.unit.uppercased())", color: Ink.soft)
            Text(r.text).font(barlow(size, .bold, k)).foregroundColor(ink(m)).lineLimit(1).minimumScaleFactor(0.5)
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
                    Cell(id: id, size: 72).padding(.vertical, 8 * k).frame(maxWidth: .infinity)
                        .background(RoundedRectangle(cornerRadius: 22 * k).fill(Color(hex: 0x14213a)))
                        .modifier(Holdable(page: page.id, place: i))
                }
            }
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
                    Caption(text: "CHANGE THIS FIELD", color: Ink.soft)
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

// MARK: - The route map in four looks (boards 20, 21, 22 and 24; item 4 of 10 Dec)

/// One look of the map, from its board.
struct MapPalette {
    var ground: Color
    var roadEdge: Color?; var roadEdgeW: CGFloat; var road: Color; var roadW: CGFloat
    var routeEdge: Color; var route: Color; var routeW: CGFloat
    var riddenEdge: Color?; var ridden: Color; var riddenW: CGFloat; var riddenDots: Bool
    var pointer: Color; var arrow: Color
    var edge: Color; var pill: Color; var pillInk: Color; var text: Color
    var dotOn: Color; var dotOff: Color

    static func of(_ look: String) -> MapPalette {
        switch look {
        case "day": return MapPalette(ground: Color(hex: 0xf3efe4), roadEdge: Color(hex: 0x9aa6b6), roadEdgeW: 14, road: .white, roadW: 9,
                                      routeEdge: Color(hex: 0x7a2d00), route: Color(hex: 0xff6a00), routeW: 16, riddenEdge: .white, ridden: Color(hex: 0x1746c9), riddenW: 13, riddenDots: false,
                                      pointer: Color(hex: 0x141414), arrow: .white, edge: Ink.orange, pill: Ink.orange, pillInk: Ink.ink, text: .white, dotOn: Color(hex: 0x141414), dotOff: Color(hex: 0x5b6b85))
        case "night": return MapPalette(ground: Color(hex: 0x1b4a8f), roadEdge: nil, roadEdgeW: 0, road: Color(hex: 0xeaf1ff), roadW: 9,
                                        routeEdge: .white, route: Ink.orange, routeW: 16, riddenEdge: Color(hex: 0x1b4a8f), ridden: Color(hex: 0xffe14d), riddenW: 13, riddenDots: false,
                                        pointer: .white, arrow: Color(hex: 0x1b4a8f), edge: Ink.orange, pill: Ink.orange, pillInk: Ink.ink, text: .white, dotOn: .white, dotOff: Color(hex: 0x5b6b85))
        // Red night (board 24). The whole watch passes through the red filter (RedNight), so these are written as the
        // colors that come out of it as the board's: white is #ff5a4d, #7d4c45 is the roads' #7d1b15, and so on.
        case "red": return MapPalette(ground: .black, roadEdge: nil, roadEdgeW: 0, road: Color(hex: 0x7d4c45), roadW: 9,
                                      routeEdge: .black, route: .white, routeW: 17, riddenEdge: nil, ridden: Color(hex: 0xc29690), riddenW: 9, riddenDots: true,
                                      pointer: .white, arrow: .black, edge: Ink.redEdge, pill: Ink.redEdge, pillInk: .black, text: .white, dotOn: .white, dotOff: Color(hex: 0x8a5850))
        default: return MapPalette(ground: .black, roadEdge: nil, roadEdgeW: 0, road: Color(hex: 0xaeb8c8), roadW: 9,
                                   routeEdge: .white, route: Ink.orange, routeW: 16, riddenEdge: .black, ridden: Color(hex: 0xffe14d), riddenW: 13, riddenDots: false,
                                   pointer: .white, arrow: .black, edge: Ink.orange, pill: Ink.orange, pillInk: Ink.ink, text: .white, dotOn: .white, dotOff: Color(hex: 0x5b6b85))
        }
    }
    /// The same map grey, when the phone's screens are asleep and the route ahead is the last they gave.
    func asleep() -> MapPalette {
        var p = self
        p.route = Ink.grey; p.ridden = Ink.grey; p.pill = Ink.grey
        return p
    }
}

/// A line drawing, heading up: the route ahead bold, the road ridden, the rider's pointer, the roads round about; the
/// next turn on top, distance left at the foot. It zooms itself to keep the next turn in view. With no route, the
/// road ridden and a line back to the start; off the route, the band says so and a line shows the way back. Parkland
/// is not drawn: the roads the watch receives carry no parkland, and adding it would need a heavier stream.
struct MapPage: View {
    @EnvironmentObject var m: RideModel
    var body: some View {
        GeometryReader { g in
            let k = min(g.size.width / 396, g.size.height / 484)
            let old = m.screensAsleep
            let pal = old ? MapPalette.of(m.mapLook).asleep() : MapPalette.of(m.mapLook)
            ZStack {
                pal.ground
                MapDrawing(k: k, pal: pal)
                VStack(spacing: 8 * k) {
                    Top(k: k, pal: pal)
                    Spacer(minLength: 0)
                    if let left = m.frame?.rl {
                        Text("\(Words.ridden(left, m.imperial)) left\(m.frame?.eta.map { " · \(Words.minutesOfDay($0))" } ?? "")")
                            .font(barlow(24, .bold, k)).foregroundColor(pal.text)
                            .padding(.vertical, 4 * k).padding(.horizontal, 16 * k).background(RoundedRectangle(cornerRadius: 16 * k).fill(Color.black))
                    }
                }
                .padding(.top, 28 * k).padding(.horizontal, 30 * k).padding(.bottom, 24 * k)
                RoundedRectangle(cornerRadius: 98 * k, style: .continuous).strokeBorder(old ? Ink.grey : pal.edge, lineWidth: 5 * k)
            }
            .environment(\.k, k)
        }
        .ignoresSafeArea()
    }

    private struct Top: View {
        @EnvironmentObject var m: RideModel
        var k: CGFloat
        var pal: MapPalette
        var body: some View {
            if m.frame?.off == true {
                Text("OFF ROUTE · WAY BACK").font(barlow(30, .bold, k)).tracking(1 * k).foregroundColor(pal.pillInk)
                    .padding(.vertical, 8 * k).padding(.horizontal, 20 * k).background(Capsule().fill(m.red ? pal.pill : Ink.amber))
            } else if let t = m.frame?.tn {
                HStack(spacing: 12 * k) {
                    TurnArrow(kind: t.kind, color: pal.pillInk).frame(width: 34 * k)
                    Text(Words.toTurn(t.inM, m.imperial)).font(barlow(34, .bold, k))
                }
                .foregroundColor(pal.pillInk).padding(.vertical, 8 * k).padding(.horizontal, 20 * k).background(Capsule().fill(pal.pill))
                if let road = t.road {
                    Text(road).font(barlow(26, .bold, k)).foregroundColor(pal.text).lineLimit(1).minimumScaleFactor(0.6)
                        .padding(.vertical, 2 * k).padding(.horizontal, 14 * k).background(RoundedRectangle(cornerRadius: 14 * k).fill(Color.black))
                }
            } else if m.frame?.rid == nil, m.frame?.ptr != nil {
                Text("BACK TO START").font(barlow(26, .bold, k)).tracking(1 * k).foregroundColor(pal.text)
                    .padding(.vertical, 6 * k).padding(.horizontal, 16 * k).background(Capsule().fill(Color.black))
            }
        }
    }
}

/// The drawing itself, in metres round the rider, turned so the way the rider faces is up.
struct MapDrawing: View {
    @EnvironmentObject var m: RideModel
    var k: CGFloat
    var pal: MapPalette
    var body: some View {
        Canvas { ctx, size in
            guard let p = m.frame?.pos, p.count >= 2, let la = p[0], let lo = p[1] else { return }
            let heading = (p.count > 2 ? p[2] : nil).flatMap { $0 >= 0 ? $0 : nil } ?? 0
            // Zoomed to keep the next turn (or the way back) in view, between a street and a few kilometres.
            let target = m.frame?.tn.map { $0.inM } ?? m.frame?.ptr.map { Self.metres(la, lo, $0[0], $0[1]) } ?? 600
            let mpp = max(0.8, min(12, target * 1.3 / Double(250 * k)))
            let centre = CGPoint(x: size.width / 2, y: size.height * 330 / 484)
            let rad = -heading * .pi / 180, cosL = cos(la * .pi / 180)
            func pt(_ a: [Double]) -> CGPoint {
                let x = (a[1] - lo) * cosL * 111_320 / mpp, y = -(a[0] - la) * 110_540 / mpp
                return CGPoint(x: centre.x + x * cos(rad) - y * sin(rad), y: centre.y + x * sin(rad) + y * cos(rad))
            }
            func line(_ pts: [[Double]]) -> Path { var path = Path(); for (i, a) in pts.enumerated() where a.count >= 2 { i == 0 ? path.move(to: pt(a)) : path.addLine(to: pt(a)) }; return path }
            let round = { (w: CGFloat) in StrokeStyle(lineWidth: w * k, lineCap: .round, lineJoin: .round) }
            for r in m.roads {
                let path = line(r)
                if let e = pal.roadEdge { ctx.stroke(path, with: .color(e), style: round(pal.roadEdgeW)) }
                ctx.stroke(path, with: .color(pal.road), style: round(pal.roadW))
            }
            if !m.routePts.isEmpty {
                let route = line(m.routePts)
                ctx.stroke(route, with: .color(pal.routeEdge), style: round(pal.routeW + 7))
                ctx.stroke(route, with: .color(pal.route), style: round(pal.routeW))
            }
            if m.trail.count > 1 {
                let ridden = line(m.trail)
                if let e = pal.riddenEdge { ctx.stroke(ridden, with: .color(e), style: round(pal.riddenW + 9)) }
                // In Red night the road ridden is told by its shape, a dotted line, not by its color.
                ctx.stroke(ridden, with: .color(pal.ridden), style: pal.riddenDots ? StrokeStyle(lineWidth: pal.riddenW * k, lineCap: .round, lineJoin: .round, dash: [2 * k, 16 * k]) : round(pal.riddenW))
            }
            if let b = m.frame?.ptr, b.count >= 2 {
                var path = Path(); path.move(to: centre); path.addLine(to: pt(b))
                ctx.stroke(path, with: .color(m.red ? pal.route : Ink.amber), style: StrokeStyle(lineWidth: 6 * k, lineCap: .round, dash: [14 * k, 12 * k]))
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
        Board(edge: saved ? Color(hex: 0x35d07f) : Ink.rim) { Inner(end: end) }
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
                        .stroke(Color(hex: 0x35d07f), style: StrokeStyle(lineWidth: 5 * k, lineCap: .round, lineJoin: .round)).frame(width: 30 * k, height: 24 * k)
                }
                Text(saved ? "RIDE SAVED" : end.how == "practice" ? "SIMULATED RIDE" : "RIDE DISCARDED").font(barlow(28, .bold, k)).tracking(3 * k)
                    .foregroundColor(saved ? Color(hex: 0x35d07f) : Ink.amber)
            }.padding(.top, 4 * k)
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
