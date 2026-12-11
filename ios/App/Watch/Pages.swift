import SwiftUI

/*
 The watch's screens. Boards 12 to 15 (car behind with a turn close, Paused, Waiting for iPhone, wrist down) were
 approved by Todd on 10 Dec at 5:46 pm and are built to the boards. Boards 1 to 8 are built to their own sources
 (all approved by Todd), with two decisions of his that differ: End is offered only while paused, and on the music page
 volume is two buttons on screen while the crown turns the pages.
 */

struct RootView: View {
    @EnvironmentObject var m: RideModel
    @ObservedObject var check = RideModel.shared.check
    @Environment(\.isLuminanceReduced) var dimmed
    @Environment(\.scenePhase) var phase

    var body: some View {
        Group {
            if let p = m.pictureScreen { PictureScreen(name: p) }
            else if !m.opened { SplashView() }
            else if check.open { CheckView() }
            else if let slot = m.choosing { FieldChooserView(slot: slot) }
            else if !m.riding, let e = m.rideEnd { SummaryView(end: e) }
            else if !m.riding { ReadyView() }
            else if m.confirmingEnd { ConfirmEndView() }
            else if m.fresh, let car = m.frame?.car { CarView(car: car) }
            else if m.showRemote && !dimmed { RemoteView() }
            else if m.showMusic && !dimmed { MusicView() }
            else if m.state == "paused" { PausedView() }
            else if m.waiting { WaitingView() }
            else if dimmed { WristDownView() }
            else { RidePager() }
        }
        .persistentSystemOverlays(.hidden)
        // Red night (item 5 of 10 Dec): every screen red on black, nothing white or colored left.
        .modifier(RedNight(on: m.red))
        .onAppear { m.wristDown = dimmed; m.inFront = phase == .active }
        .whenChanged(dimmed) { _, v in m.wristDown = v }
        .whenChanged(phase) { _, p in m.inFront = p == .active }
    }
}

/// Board 8, the splash: the wordmark and COCKPIT inside a ring of the zone colors round the watch's edge, with the road
/// line. The ring draws itself in (WatchConfig.ringDrawS), then Ready. A tap skips it; a ride on skips it altogether.
struct SplashView: View {
    @EnvironmentObject var m: RideModel
    @State private var drawn: CGFloat = 0
    static let ring: [Color] = [Color(hex: 0xe8edf2), Color(hex: 0x3ea6ff), Color(hex: 0x35d07f), Color(hex: 0xffb020), Color(hex: 0xff7a1a), Color(hex: 0xff4d6d), Color(hex: 0xff7a1a), Color(hex: 0xe8edf2)]
    var body: some View {
        GeometryReader { g in
            let k = min(g.size.width / 396, g.size.height / 484)
            ZStack {
                Color.black
                RoundedRectangle(cornerRadius: 94 * k, style: .continuous)
                    .trim(from: 0, to: drawn)
                    .stroke(AngularGradient(colors: m.red ? [.white, .white] : Self.ring, center: .center, angle: .degrees(200 - 90)), style: StrokeStyle(lineWidth: 10 * k, lineCap: .round))
                    .padding(4 * k)
                RoundedRectangle(cornerRadius: 84 * k, style: .continuous)
                    .strokeBorder(Ink.orange.opacity(0.35), lineWidth: 18 * k).blur(radius: 14 * k).padding(9 * k).opacity(Double(drawn))
                RoadLine().stroke(Ink.button, style: StrokeStyle(lineWidth: 20 * k, lineCap: .round))
                RoadLine().stroke(Ink.orange, style: StrokeStyle(lineWidth: 5 * k, lineCap: .round, dash: [26 * k, 18 * k]))
                VStack(spacing: 10 * k) {
                    LogoImage(name: "Logo").frame(width: 280 * k)
                    Text("COCKPIT").font(barlow(30, .bold, k)).tracking(12 * k).foregroundColor(Ink.orange)
                    Text("Elevate your ride").font(barlow(23, .semibold, k)).foregroundColor(.white).padding(.top, 6 * k)
                }
                .padding(.bottom, 70 * k)
            }
        }
        .ignoresSafeArea()
        .contentShape(Rectangle())
        .onTapGesture { m.opened = true }
        .onAppear { withAnimation(.easeOut(duration: WatchConfig.ringDrawS)) { drawn = 1 } }
    }
}

/// Board 8's road line, in the board's own coordinates (386 by 474), scaled to the screen.
struct RoadLine: Shape {
    func path(in r: CGRect) -> Path {
        let sx = r.width / 386, sy = r.height / 474
        func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: x * sx, y: y * sy) }
        var path = Path()
        path.move(to: p(-10, 420))
        path.addCurve(to: p(200, 318), control1: p(90, 400), control2: p(120, 330))
        path.addCurve(to: p(400, 190), control1: p(280, 306), control2: p(330, 270))
        return path
    }
}

/// The wordmark with COCKPIT beside it (boards 1, 6 and 7), from the real logo file.
/// The Antogo mark or wordmark: in its colors, or in Red night drawn in one color, which the filter turns red (its blue
/// and cyan would come out nearly black).
struct LogoImage: View {
    @EnvironmentObject var m: RideModel
    var name: String
    var body: some View {
        if m.red { Image(name).renderingMode(.template).resizable().scaledToFit().foregroundColor(.white) }
        else { Image(name).resizable().scaledToFit() }
    }
}

struct Wordmark: View {
    @Environment(\.k) var k
    var size: CGFloat = 30
    var cockpit = true
    var body: some View {
        HStack(alignment: .center, spacing: 8 * k) {
            LogoImage(name: "Logo").frame(height: size * k)
            if cockpit { Text("COCKPIT").font(barlow(17 * size / 30, .bold, k)).tracking(3 * k).foregroundColor(Ink.orange) }
        }
    }
}

@MainActor private func zoneEdge(_ m: RideModel) -> Color { m.red ? Ink.redEdge : m.frame?.z.flatMap { Color(css: $0.col) } ?? Ink.rim }

/// Ride time and the time of day, across the top.
struct TopLine: View {
    @Environment(\.k) var k
    var time: Double
    var weight: Weight = .bold
    var body: some View {
        // The ride time at the left; the time of day is the watch's own clock, at the top right.
        HStack {
            Text(Words.clock(time))
            Spacer()
        }
        .font(barlow(28, weight, k)).lineLimit(1)
        // Clear of the screen's rounded corner on the smallest watch (11 Dec).
        .padding(.leading, 22 * k).padding(.top, 6 * k)
    }
}

// MARK: - The ride pages, in a circle, with their dots at the right edge

struct RidePager: View {
    @EnvironmentObject var m: RideModel
    @State private var crown = 0.0
    @State private var crownAt = 0.0

    var body: some View {
        RideFace()
        .crownTurns($crown, from: -100_000, through: 100_000, feel: .low, wraps: true)
        .whenChanged(crown) { _, v in
            let step = Int(v - crownAt)
            // On the map page, just after the map was tapped, the crown zooms; otherwise it turns the pages.
            if step != 0 { crownAt = v; if !m.mapCrown(step > 0 ? 1 : -1) { m.turn(step > 0 ? 1 : -1) } }
        }
        .gesture(DragGesture(minimumDistance: 24).onEnded { g in
            let dx = g.translation.width, dy = g.translation.height
            if abs(dy) > abs(dx) { m.turn(dy < 0 ? 1 : -1) }
            else if dx > 40 { m.showRemote = true }
            else if dx < -40 && m.musicShown { m.showMusic = true }
        })
        .ignoresSafeArea()
    }
}

/// The page dots at the right edge (board 2): the page shown a tall white bar, the others small and grey.
struct PageDots: View {
    var count: Int
    var at: Int
    var k: CGFloat
    var on: Color = .white
    var off: Color = Color(hex: 0x5b6b85)
    var body: some View {
        VStack(spacing: 5 * k) {
            ForEach(0..<count, id: \.self) { i in
                Capsule().fill(i == at ? on : off).frame(width: 7 * k, height: (i == at ? 16 : 7) * k)
            }
        }
        .padding(.top, 150 * k).padding(.trailing, 9 * k)
    }
}

/// The ride page in front, with its dots. The watch draws it in RidePager; the phone's Watch page draws the very same
/// view as its picture of the watch (WatchPicture, item 6 of 10 Dec), so the two can never disagree.
struct RideFace: View {
    @EnvironmentObject var m: RideModel
    var body: some View {
        GeometryReader { g in
            let k = min(g.size.width / 396, g.size.height / 484)
            ZStack(alignment: .topTrailing) {
                PageBody(page: m.currentPage)
                if m.pages.count > 1 {
                    let onMap = m.currentPage.kind == "map"
                    let pal = MapPalette.of(onMap ? m.mapLook : (m.red ? "red" : "black"))
                    PageDots(count: m.pages.count, at: m.pageIndex, k: k, on: pal.dotOn, off: pal.dotOff)
                }
            }
        }
    }
}

/// The phone's picture of the watch: the ride page as the watch draws it, in the watch's look. With `hits`, each field
/// is painted over in its own flat color instead, so the phone can tell which field a finger lands on.
struct WatchPicture: View {
    @EnvironmentObject var m: RideModel
    var body: some View {
        RideFace().background(Color.black).modifier(RedNight(on: m.red && !m.previewHits))
    }
}

// MARK: - Board 1: Ready

struct ReadyView: View {
    var body: some View { Board(edge: .black) { Inner() } }
    private struct Inner: View {
        @EnvironmentObject var m: RideModel
        @Environment(\.k) var k
        var body: some View {
            let r = m.frame?.rdy
            // The header (brief of 10 Dec, late night): the Antogo mark and wordmark at the top left, stopping short of
            // the watch's own clock at the top right; where the wordmark would not fit beside it, the mark alone.
            // COCKPIT moves to the line below, beside the profile's name.
            ViewThatFits(in: .horizontal) {
                LogoImage(name: "Logo").frame(height: 30 * k)
                LogoImage(name: "Mark").frame(height: 30 * k)
            }
            .frame(width: 396 * k * (1 - MapLogic.clockShare) - 30 * k - 10 * k, alignment: .leading)
            .frame(maxWidth: .infinity, alignment: .leading)
            // The profile's name is never shown on the watch (Todd, 11 Dec): the line reads COCKPIT alone.
            Caption(text: "COCKPIT", color: Ink.soft)
                .frame(maxWidth: .infinity, alignment: .leading).minimumScaleFactor(0.7)
            VStack(alignment: .leading, spacing: 8 * k) {
                if let w = r?.wk {
                    Caption(text: w.notLoaded == true ? "TODAY · NOT LOADED YET" : "TODAY", color: Ink.soft)
                    Text(w.name).font(barlow(32, .bold, k)).lineLimit(1).minimumScaleFactor(0.6)
                    WorkoutShape(shape: w.shape).frame(height: 62 * k)
                    Text(Self.line(w.mins, r?.rt, m.imperial, notLoaded: w.notLoaded == true)).font(barlow(22, .medium, k)).foregroundColor(Ink.soft).lineLimit(1).minimumScaleFactor(0.6)
                } else {
                    Caption(text: "TODAY", color: Ink.soft)
                    Text("Free ride").font(barlow(32, .bold, k))
                    if let rt = r?.rt { Text("With route, \(Words.ridden(rt.m, m.imperial))").font(barlow(22, .medium, k)).foregroundColor(Ink.soft) }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.vertical, 14 * k).padding(.horizontal, 16 * k)
            .background(RoundedRectangle(cornerRadius: 22 * k).fill(Color(hex: 0x14213a)))
            if let n = m.note {
                Text(n).font(barlow(17, .medium, k)).foregroundColor(Ink.amber).multilineTextAlignment(.center).lineLimit(3).minimumScaleFactor(0.7)
            }
            Spacer(minLength: 0)
            // With the iPhone not reached, Start is dimmed and the line below says why.
            Pill(title: "START", fill: m.phoneReachable ? Ink.orange : Ink.button, ink: m.phoneReachable ? Ink.ink : Ink.dim, height: 84, size: 38, primary: true) { m.start(from: "START on screen (a touch, or double tap)") }
            Text(m.phoneReachable ? "With iPhone" : "iPhone not reached · open Cockpit on your iPhone").font(barlow(17, .semibold, k))
                .foregroundColor(m.phoneReachable ? Ink.soft : Ink.amber).multilineTextAlignment(.center).lineLimit(2).minimumScaleFactor(0.8)
        }
        /// "1 h 05 · with route, 31 mi" (board 1); a calendar workout not loaded says Start rides free.
        static func line(_ mins: Double, _ rt: Frame.Ready.R?, _ imperial: Bool, notLoaded: Bool) -> String {
            let h = Int(mins) / 60, mm = Int(mins) % 60
            var t = h > 0 ? "\(h) h \(String(format: "%02d", mm))" : "\(mm) min"
            if let rt = rt { t += " · with route, \(Words.ridden(rt.m, imperial))" }
            if notLoaded { t += " · load it on your iPhone" }
            return t
        }
    }
}

/// A workout's shape (board 1): a bar for each part, as wide as its time and as tall as its effort, in the zone colors.
struct WorkoutShape: View {
    @EnvironmentObject var m: RideModel
    var shape: [[Double]]
    var body: some View {
        GeometryReader { g in
            let top = max(1.1, shape.map { $0.count > 1 ? $0[1] : 0 }.max() ?? 1)
            HStack(alignment: .bottom, spacing: 3) {
                ForEach(Array(shape.enumerated()), id: \.offset) { _, bar in
                    let level = bar.count > 1 ? bar[1] : 0
                    RoundedRectangle(cornerRadius: 3).fill(fill(level))
                        .frame(width: max(2, (g.size.width - CGFloat(shape.count) * 3) * (bar.first ?? 0)), height: max(4, g.size.height * level / top))
                }
            }
        }
    }
    /// In Red night, white of a strength by effort, which the filter turns red; else the zone's color.
    private func fill(_ level: Double) -> Color {
        if m.red { return Color.white.opacity(0.5 + min(0.5, level * 0.4)) }
        return Self.color(level)
    }
    static func color(_ level: Double) -> Color {
        level >= 1.2 ? Color(hex: 0xff4d6d) : level >= 1.05 ? Ink.orange : level >= 0.9 ? Color(hex: 0xffb020) : level >= 0.76 ? Color(hex: 0x35d07f) : level >= 0.56 ? Color(hex: 0x3ea6ff) : Color(hex: 0xe8edf2)
    }
}

// MARK: - Board 2: the key numbers (and board 14, Waiting for iPhone, on the same layout)

struct KeyNumbersPage: View {
    @EnvironmentObject var m: RideModel
    var body: some View { Board(edge: zoneEdge(m)) { KeyNumbers(waiting: false) } }
}

struct KeyNumbers: View {
    @EnvironmentObject var m: RideModel
    @Environment(\.k) var k
    var waiting: Bool

    var body: some View {
        let pw = m.power, hr = m.heartRate, sp = m.speed
        let shade = { (live: Bool) in live && !waiting ? Color.white : Ink.grey }
        let speedCap = m.imperial ? "MPH" : "KM/H"
        // Board 14: the watch keeps its own clock, so ride time stays white.
        Text(Words.clock(m.rideTime)).font(barlow(34, .semibold, k)).lineLimit(1)
        if m.practice && !waiting { Caption(text: "SIMULATED", color: Ink.amber) }
        // The large number: power; with no power meter, heart rate; with neither, speed. Never empty.
        if pw.value != nil {
            Caption(text: "POWER · 3 S", color: waiting ? Ink.grey : Ink.soft)
            BigNumber(text: Words.whole(pw.value), unit: "W", size: 132, unitSize: 30, color: shade(pw.live), unitColor: Ink.soft)
        } else if hr.value != nil {
            Caption(text: "HEART RATE", color: waiting ? Ink.grey : Ink.soft)
            BigNumber(text: Words.whole(hr.value), unit: "bpm", size: 132, unitSize: 30, color: shade(hr.live), unitColor: Ink.soft)
        } else {
            Caption(text: speedCap, color: waiting ? Ink.grey : Ink.soft)
            BigNumber(text: Words.speed(sp.value, m.imperial), unit: "", size: 132, color: shade(sp.live))
        }
        if let z = m.frame?.z, !waiting { ZonePill(z: z) }
        if pw.value != nil {
            Grid2(left: ("HEART", Words.whole(hr.value), hr.live), right: (speedCap, Words.speed(sp.value, m.imperial), sp.live), waiting: waiting)
        } else if hr.value != nil {
            Grid2(left: (speedCap, Words.speed(sp.value, m.imperial), sp.live), right: (m.imperial ? "MILES" : "KM", Words.distanceNumber(m.distance, m.imperial), true), waiting: waiting)
        } else {
            Grid2(left: (m.imperial ? "MILES" : "KM", Words.distanceNumber(m.distance, m.imperial), true), right: ("CADENCE", Words.whole(m.cadence.value), m.cadence.live), waiting: waiting)
        }
        Spacer(minLength: 0)
        if waiting {
            VStack(spacing: 4 * k) {
                Text("WAITING FOR IPHONE").font(barlow(24, .bold, k)).tracking(1.5 * k).foregroundColor(Ink.amber)
                Text("Your ride is still recording").font(barlow(20, .semibold, k)).foregroundColor(.white)
            }
            .frame(maxWidth: .infinity).padding(.vertical, 10 * k).padding(.horizontal, 12 * k)
            .overlay(RoundedRectangle(cornerRadius: 26 * k).strokeBorder(Ink.amber, lineWidth: 3 * k))
        } else {
            HStack(spacing: 10 * k) {
                Pill(title: "LAP", fill: Ink.button, ink: .white, height: 62, size: 26) { m.lap() }
                Pill(title: "PAUSE", fill: Ink.button, ink: .white, height: 62, size: 26, primary: true) { m.pause(from: "PAUSE on screen (a touch, or double tap)") }
            }
        }
    }
}

/// The zone in words, in a filled pill of its color (board 2).
struct ZonePill: View {
    @EnvironmentObject var m: RideModel
    @Environment(\.k) var k
    var z: Frame.Zone
    var body: some View {
        // In Red night the zones cannot be told apart by color: the zone is in words in a red pill (board 23).
        Text("ZONE \(z.n) · \(z.name.uppercased())").font(barlow(21, .bold, k)).tracking(1 * k)
            .foregroundColor(m.red ? .black : Color(hex: 0x06210f))
            .padding(.vertical, 4 * k).padding(.horizontal, 16 * k)
            .background(RoundedRectangle(cornerRadius: 16 * k).fill(m.red ? Ink.redEdge : Color(css: z.col) ?? Ink.soft))
    }
}

struct Grid2: View {
    @Environment(\.k) var k
    var left: (String, String, Bool)
    var right: (String, String, Bool)
    var waiting: Bool
    var body: some View {
        HStack(spacing: 8 * k) {
            cell(left).frame(maxWidth: .infinity)
            cell(right).frame(maxWidth: .infinity)
        }.padding(.top, 4 * k)
    }
    private func cell(_ c: (String, String, Bool)) -> some View {
        let ink = c.2 && !waiting ? Color.white : Ink.grey
        return VStack(spacing: 0) {
            Caption(text: c.0, color: waiting ? Ink.grey : Ink.soft)
            Text(c.1).font(barlow(52, .bold, k)).foregroundColor(ink).lineLimit(1).minimumScaleFactor(0.6)
        }
    }
}

/// Board 14: the key-numbers page with the phone's numbers greyed (numbers the watch measures itself stay white), no
/// buttons, no zone color on the edge.
struct WaitingView: View {
    var body: some View { Board(edge: Ink.rim) { KeyNumbers(waiting: true) } }
}

// MARK: - Board 3: the workout step

private func standingColor(_ s: String?, red: Bool = false) -> Color {
    // In Red night every standing is drawn white, which the red filter turns bright red: green, amber and pink would
    // come out dark. The standing is still told by its word and the ring's style (11 Dec).
    if red { return .white }
    switch s { case "on": return Ink.good; case "edge": return Ink.amber; case "off": return Ink.bad; default: return .white }
}

struct WorkoutPage: View {
    @EnvironmentObject var m: RideModel
    var body: some View { Board(edge: zoneEdge(m)) { Inner() } }
    struct Inner: View {
        @EnvironmentObject var m: RideModel
        @Environment(\.k) var k
        var body: some View {
            if let w = m.frame?.wk {
                // With the phone's screens asleep, the step is the last they gave: grey; the live power stays white.
                let old = m.screensAsleep
                let reading = w.unit == "bpm" ? m.heartRate : m.power
                let share = (w.dur ?? 0) > 0 ? max(0, min(1, w.left / w.dur!)) : 0
                let ring = old ? Ink.grey : standingColor(w.standing, red: m.red)
                let of = w.i.map { i in w.n.map { " · \(i + 1) OF \($0)" } ?? "" } ?? ""
                // A turn close, or off the route: the turn band, as on board 12, then it clears (item 3 of 10 Dec).
                let band = !old && (m.frame?.off == true || m.frame?.tn?.near == true)
                if band { TurnBand(dark: Color(hex: 0x14213a)).padding(.leading, 16 * k).padding(.top, 4 * k).clearOfClock() }
                Caption(text: w.step.uppercased() + of, color: old ? Ink.grey : Ink.soft)
                ZStack {
                    Circle().stroke(Ink.button, lineWidth: 16 * k)
                    // In Red night the three standings differ by the ring's fill as well as in words: solid, dashed, thin.
                    Circle().trim(from: 0, to: share).stroke(ring, style: Self.ringStyle(m.red ? w.standing : nil, k)).rotationEffect(.degrees(-90))
                    VStack(spacing: 0) {
                        Text(w.done ? "DONE" : w.held ? "WAIT" : Words.clock(w.left)).font(barlow(76, .bold, k)).foregroundColor(old ? Ink.grey : .white).lineLimit(1).minimumScaleFactor(0.5)
                        Text(w.held ? "PRESS LAP TO START" : "LEFT IN STEP").font(barlow(20, .semibold, k)).foregroundColor(Ink.soft)
                    }
                }
                // A smaller ring while the turn band shows, so the word for the standing and the next step still fit
                // above the screen's rounded foot on the smallest watch (11 Dec).
                .frame(width: (band ? 140 : 176) * k, height: (band ? 140 : 176) * k).padding((band ? 6 : 10) * k)
                HStack(alignment: .firstTextBaseline, spacing: 10 * k) {
                    Text(Words.whole(reading.value)).font(barlow(60, .bold, k)).foregroundColor(old ? .white : standingColor(w.standing, red: m.red))
                    Text(w.high > 0 ? "\(w.unit) · target \(Int(w.low))–\(Int(w.high))" : "\(w.unit) · ride by feel").font(barlow(24, .semibold, k)).foregroundColor(Ink.soft)
                }
                // The color also said in a word, for every rider.
                if let st = w.standing, !old { Text(st == "on" ? "ON TARGET" : st == "edge" ? "NEAR THE EDGE" : "OFF TARGET").font(barlow(17, .bold, k)).tracking(1.5 * k).foregroundColor(standingColor(st, red: m.red))
                    // Clear of the screen's rounded foot on the smallest watch (11 Dec).
                    .padding(.bottom, w.next == nil || w.done ? 12 * k : 0) }
                Spacer(minLength: 0)
                if let n = w.next, !w.done {
                    let parts = n.components(separatedBy: " · ")
                    HStack {
                        Text("NEXT").foregroundColor(Ink.soft)
                        Spacer()
                        Text(parts.joined(separator: " · ")).lineLimit(1).minimumScaleFactor(0.6)
                    }
                    .font(barlow(24, .semibold, k)).foregroundColor(old ? Ink.grey : .white)
                    .padding(.vertical, 10 * k).padding(.horizontal, 18 * k)
                    .background(RoundedRectangle(cornerRadius: 22 * k).fill(Color(hex: 0x14213a)))
                    .padding(.horizontal, 10 * k).padding(.bottom, 8 * k)
                }
            }
        }
    }
}

extension WorkoutPage.Inner {
    static func ringStyle(_ standing: String?, _ k: CGFloat) -> StrokeStyle {
        switch standing {
        case "edge": return StrokeStyle(lineWidth: 16 * k, lineCap: .butt, dash: [14 * k, 8 * k])
        case "off": return StrokeStyle(lineWidth: 6 * k, lineCap: .round)
        default: return StrokeStyle(lineWidth: 16 * k, lineCap: .round)
        }
    }
}

/// Board 12's band: the next turn's arrow, how far, and the words; or Off route.
struct TurnBand: View {
    @EnvironmentObject var m: RideModel
    @Environment(\.k) var k
    var dark: Color
    var body: some View {
        HStack(spacing: 12 * k) {
            if m.frame?.off == true {
                Text("OFF ROUTE").font(barlow(30, .bold, k)).tracking(2 * k).frame(maxWidth: .infinity)
            } else if let t = m.frame?.tn {
                TurnArrow(kind: t.kind).frame(width: 44 * k)
                VStack(alignment: .leading, spacing: 0) {
                    Text(Words.toTurn(t.inM, m.imperial)).font(barlow(30, .bold, k))
                    // Never cut with dots: the words in full, then with the road abbreviated as signs are, then the road
                    // alone (11 Dec).
                    ViewThatFits(in: .horizontal) {
                        Text(t.words.capitalizingFirst).font(barlow(20, .semibold, k)).lineLimit(1).fixedSize()
                        Text(MapLogic.abbreviate(t.words.capitalizingFirst)).font(barlow(20, .semibold, k)).lineLimit(1).fixedSize()
                        Text(MapLogic.abbreviate(t.road ?? t.words.capitalizingFirst)).font(barlow(20, .semibold, k)).lineLimit(1).minimumScaleFactor(0.7)
                    }
                }
                Spacer(minLength: 0)
            }
        }
        .foregroundColor(.white)
        .padding(.vertical, 6 * k).padding(.horizontal, 14 * k)
        .frame(maxWidth: .infinity)
        .background(RoundedRectangle(cornerRadius: 22 * k).fill(dark))
    }
}

// MARK: - Board 4: the next turn

struct TurnPage: View {
    @EnvironmentObject var m: RideModel
    var body: some View { Board(edge: Ink.orange) { Inner() } }
    private struct Inner: View {
        @EnvironmentObject var m: RideModel
        @Environment(\.k) var k
        var body: some View {
            let old = m.screensAsleep
            if m.frame?.off == true {
                Caption(text: "NEXT TURN", color: old ? Ink.grey : .white)
                Spacer(minLength: 0)
                Text("OFF ROUTE").font(barlow(48, .bold, k)).tracking(3 * k).foregroundColor(old ? Ink.grey : Ink.amber)
                Text("Cockpit on your iPhone points the way back").font(barlow(22, .semibold, k)).foregroundColor(Ink.soft).multilineTextAlignment(.center)
                Spacer(minLength: 0)
            } else if let t = m.frame?.tn {
                let from = max(t.inM, t.id.flatMap { m.turnFrom[$0] } ?? t.inM)
                let done = from > 0 ? max(0, min(1, 1 - t.inM / from)) : 0
                Caption(text: "NEXT TURN", color: old ? Ink.grey : Ink.soft)
                TurnArrow(kind: t.kind, color: old ? Ink.grey : Ink.orange).frame(width: 150 * k)
                let parts = Words.toTurn(t.inM, m.imperial).split(separator: " ")
                HStack(alignment: .firstTextBaseline, spacing: 10 * k) {
                    Text(String(parts.first ?? "")).font(barlow(104, .bold, k)).lineLimit(1).minimumScaleFactor(0.5)
                    if parts.count > 1 { Text(String(parts[1])).font(barlow(34, .semibold, k)).foregroundColor(Ink.soft) }
                }.foregroundColor(old ? Ink.grey : .white)
                Text(t.words.capitalizingFirst).font(barlow(32, .bold, k)).lineLimit(2).multilineTextAlignment(.center).minimumScaleFactor(0.6).foregroundColor(old ? Ink.grey : .white)
                Spacer(minLength: 0)
                GeometryReader { g in
                    ZStack(alignment: .leading) {
                        Capsule().fill(Ink.button)
                        Capsule().fill(old ? Ink.grey : Ink.orange).frame(width: g.size.width * done)
                    }
                }.frame(height: 10 * k)
                if let left = m.frame?.rl {
                    Text("\(Words.ridden(left, m.imperial)) left\(m.frame?.eta.map { " · arrive \(Words.minutesOfDay($0))" } ?? "")").font(barlow(22, .semibold, k)).foregroundColor(Ink.soft)
                }
            }
        }
    }
}

extension String { var capitalizingFirst: String { prefix(1).uppercased() + dropFirst() } }

// MARK: - Boards 5 and 12: car behind (with a turn close, or off route, the band shows that too)

struct CarView: View {
    var car: Frame.Car
    var body: some View { Board(edge: Ink.ink, ground: Ink.amber, ink: Ink.ink) { Inner(car: car) } }
    private struct Inner: View {
        @EnvironmentObject var m: RideModel
        @Environment(\.k) var k
        var car: Frame.Car
        var body: some View {
            let off = m.frame?.off == true
            let turn = m.frame?.tn.flatMap { $0.near ? $0 : nil }
            let band = off || turn != nil
            TopLine(time: m.rideTime)
            if band {
                HStack(spacing: 14 * k) {
                    if off {
                        Text("OFF ROUTE").font(barlow(40, .bold, k)).tracking(2 * k).frame(maxWidth: .infinity)
                    } else if let t = turn {
                        TurnArrow(kind: t.kind).frame(width: 62 * k)
                        VStack(alignment: .leading, spacing: 2 * k) {
                            Text(Words.toTurn(t.inM, m.imperial)).font(barlow(40, .bold, k))
                            Text(t.words.capitalizingFirst).font(barlow(24, .semibold, k)).lineLimit(1).minimumScaleFactor(0.7)
                        }
                        Spacer(minLength: 0)
                    }
                }
                .foregroundColor(.white)
                .padding(.vertical, 10 * k).padding(.horizontal, 16 * k)
                .frame(maxWidth: .infinity)
                .background(RoundedRectangle(cornerRadius: 26 * k).fill(Ink.ink))
            }
            Text("CAR BEHIND").font(barlow(band ? 26 : 30, .bold, k)).tracking(3 * k).padding(.top, band ? 4 * k : 10 * k)
            // Smaller when the band takes room (board 12) than alone (board 5).
            BigNumber(text: car.eta.map { String(max(1, Int($0.rounded()))) } ?? "–", unit: "sec", size: band ? 132 : 170, unitSize: band ? 40 : 44, color: Ink.ink)
            HStack(spacing: 6 * k) {
                ForEach(0..<8, id: \.self) { i in
                    Capsule().fill(i < car.lit ? Ink.ink : Ink.ink.opacity(0.25)).frame(height: (band ? 14 : 16) * k)
                }
            }.padding(.top, (band ? 6 : 8) * k)
            Spacer(minLength: 0)
            if car.n > 1 { Text("\(car.n - 1) more behind it").font(barlow(band ? 24 : 26, .bold, k)) }
            if !band { Text("Wrist tap for each car").font(barlow(21, .semibold, k)) }
        }
    }
}

// MARK: - Board 6: the Remote, to the left of the ride pages

struct RemoteView: View {
    @EnvironmentObject var m: RideModel
    var body: some View {
        Board(edge: .black) { Inner() }
            .gesture(DragGesture(minimumDistance: 24).onEnded { g in if g.translation.width < -40 { m.showRemote = false } })
    }
    private struct Inner: View {
        @EnvironmentObject var m: RideModel
        @Environment(\.k) var k
        var body: some View {
            let paused = m.state == "paused"
            // Press and hold the top line: the button check.
            HStack(alignment: .center, spacing: 10 * k) {
                Wordmark(size: 24, cockpit: false)
                Text(Words.clock(m.rideTime)).font(barlow(22, .semibold, k)).foregroundColor(Ink.soft)
            }
            .clearOfClock()
            .contentShape(Rectangle())
            .onLongPressGesture(minimumDuration: 1.2) { RideModel.shared.check.openCheck() }
            let cols = [GridItem(.flexible(), spacing: 10 * k), GridItem(.flexible(), spacing: 10 * k)]
            LazyVGrid(columns: cols, spacing: 10 * k) {
                Tile(title: paused ? "RESUME" : "PAUSE", sub: "ride", fill: Ink.button, primary: true) { m.pauseOrResume(from: "\(paused ? "RESUME" : "PAUSE") on the Remote (a touch, or double tap)") }
                Tile(title: "LAP", sub: "lap \((m.frame?.lap ?? 0) + 1)", fill: Ink.button, dim: paused) { m.lap() }
                if let lt = m.frame?.lt { Tile(title: "LIGHTS", sub: lt.set.map { "\($0) set" } ?? "next set", fill: Ink.button) { m.lights() } }
                // End: offered only while paused (Todd's rule); held to end.
                HoldTile(title: "END", sub: paused ? "hold to end" : "pause first", enabled: paused) { m.end() }
            }
            Spacer(minLength: 0)
            HStack(spacing: 10 * k) {
                Pill(title: "‹", fill: Ink.button, ink: .white, height: 58, size: 30) { m.phonePage(-1) }.frame(width: 84 * k)
                Text("PHONE PAGE").font(barlow(21, .semibold, k)).foregroundColor(Ink.soft).frame(maxWidth: .infinity)
                Pill(title: "›", fill: Ink.button, ink: .white, height: 58, size: 30) { m.phonePage(1) }.frame(width: 84 * k)
            }
        }
    }
}

/// One of the Remote's four tiles (board 6).
struct Tile: View {
    @Environment(\.k) var k
    var title: String
    var sub: String
    var fill: Color
    var dim = false
    var primary = false
    var action: () -> Void
    var body: some View {
        Button(action: action) {
            VStack(spacing: 2 * k) {
                Text(title).font(barlow(32, .bold, k)).tracking(1 * k).lineLimit(1).minimumScaleFactor(0.6)
                Text(sub).font(barlow(19, .semibold, k)).lineLimit(1).minimumScaleFactor(0.6)
            }
            .foregroundColor(dim ? Ink.grey : .white)
            .frame(maxWidth: .infinity).frame(height: 126 * k)
            .background(RoundedRectangle(cornerRadius: 28 * k).fill(fill))
        }
        .buttonStyle(.plain)
        .modifier(PrimaryAction(on: primary))
    }
}

/// The Remote's END tile: pressed and held to end, and only while paused.
struct HoldTile: View {
    @Environment(\.k) var k
    var title: String
    var sub: String
    var enabled: Bool
    var action: () -> Void
    var body: some View {
        VStack(spacing: 2 * k) {
            Text(title).font(barlow(32, .bold, k)).tracking(1 * k)
            Text(sub).font(barlow(19, .semibold, k))
        }
        .foregroundColor(enabled ? .white : Ink.grey)
        .frame(maxWidth: .infinity).frame(height: 126 * k)
        .background(RoundedRectangle(cornerRadius: 28 * k).fill(enabled ? Color(hex: 0x7a1d2b) : Color(hex: 0x2a1a1e)))
        .onLongPressGesture(minimumDuration: 1.5) { if enabled { action() } }
    }
}

// MARK: - Board 7: Music, to the far side of the ride pages from the Remote

/// The music Cockpit plays on the phone, as on Cockpit's own music page. Todd's decision (10 Dec): the crown still turns
/// the pages here, and volume is two buttons on screen.
struct MusicView: View {
    @EnvironmentObject var m: RideModel
    @State private var crown = 0.0
    var body: some View {
        Board(edge: .black) { Inner() }
            .gesture(DragGesture(minimumDistance: 24).onEnded { g in if g.translation.width > 40 { m.showMusic = false } })
            .crownTurns($crown, from: -100_000, through: 100_000, feel: .low, wraps: true)
            .whenChanged(crown) { old, v in
                // The crown turns the pages: from Music it goes back into the ride pages' circle.
                if Int(v) != Int(old) { m.showMusic = false; m.turn(v > old ? 1 : -1) }
            }
    }
    private struct Inner: View {
        @EnvironmentObject var m: RideModel
        @Environment(\.k) var k
        var body: some View {
            let mu = m.music
            HStack(alignment: .center, spacing: 10 * k) {
                Wordmark(size: 24, cockpit: false)
                Caption(text: "MUSIC", color: Ink.soft)
            }
            .clearOfClock()
            ZStack {
                RoundedRectangle(cornerRadius: 20 * k).fill(Color(hex: 0x14213a))
                Image(systemName: "music.note").font(.system(size: 44 * k, weight: .semibold)).foregroundColor(Ink.orange)
            }.frame(width: 92 * k, height: 92 * k)
            if mu?.ok == false {
                Text("Allow Cockpit on your iPhone to use Apple Music").font(barlow(22, .semibold, k)).multilineTextAlignment(.center).foregroundColor(Ink.soft)
            } else {
                Text(mu?.t ?? "Nothing playing").font(barlow(34, .bold, k)).lineLimit(1).minimumScaleFactor(0.6)
                Text(mu?.a ?? " ").font(barlow(24, .medium, k)).foregroundColor(Ink.soft).lineLimit(1).minimumScaleFactor(0.6)
            }
            HStack(spacing: 12 * k) {
                Round(icon: "backward.end.fill", size: 66, fill: Ink.button, ink: .white, label: "Previous track") { m.musicButton("prev") }
                Round(icon: mu?.p == true ? "pause.fill" : "play.fill", size: 84, fill: Ink.orange, ink: Ink.ink, label: mu?.p == true ? "Pause music" : "Play music") { m.musicButton("toggle") }
                Round(icon: "forward.end.fill", size: 66, fill: Ink.button, ink: .white, label: "Next track") { m.musicButton("next") }
            }.padding(.top, 6 * k)
            Spacer(minLength: 0)
            // Volume: two buttons on screen (Todd, 10 Dec), with the level between them.
            HStack(spacing: 10 * k) {
                Round(icon: "speaker.minus.fill", size: 58, fill: Ink.button, ink: .white, label: "Volume down") { m.musicButton("down") }
                GeometryReader { g in
                    ZStack(alignment: .leading) {
                        Capsule().fill(Ink.button)
                        Capsule().fill(Color.white).frame(width: g.size.width * CGFloat(max(0, min(1, mu?.v ?? 0))))
                    }
                }.frame(height: 10 * k)
                Round(icon: "speaker.plus.fill", size: 58, fill: Ink.button, ink: .white, label: "Volume up") { m.musicButton("up") }
            }
        }
    }
}

/// A round button with a symbol (board 7).
struct Round: View {
    @Environment(\.k) var k
    var icon: String
    var size: CGFloat
    var fill: Color
    var ink: Color
    var label: String
    var action: () -> Void
    var body: some View {
        Button(action: action) {
            Image(systemName: icon).font(.system(size: size * 0.42 * k, weight: .bold)).foregroundColor(ink)
                .frame(width: size * k, height: size * k).background(Circle().fill(fill))
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
    }
}

// MARK: - Board 13: Paused

struct PausedView: View {
    var body: some View { Board(edge: Ink.soft) { Inner() } }
    private struct Inner: View {
        @EnvironmentObject var m: RideModel
        @Environment(\.k) var k
        var body: some View {
            HStack(spacing: 12 * k) {
                HStack(spacing: 6 * k) {
                    RoundedRectangle(cornerRadius: 2 * k).fill(Ink.amber).frame(width: 8 * k, height: 26 * k)
                    RoundedRectangle(cornerRadius: 2 * k).fill(Ink.amber).frame(width: 8 * k, height: 26 * k)
                }
                Text("PAUSED").font(barlow(30, .bold, k)).tracking(3 * k).foregroundColor(Ink.amber)
            }.padding(.top, 4 * k)
            Text(Words.clock(m.rideTime)).font(barlow(92, .bold, k)).lineLimit(1).minimumScaleFactor(0.6)
            Text("\(Words.ridden(m.distance, m.imperial)) · \(Words.timeOfDay(Date()))").font(barlow(24, .semibold, k)).foregroundColor(Ink.soft)
            Spacer(minLength: 0)
            Pill(title: "RESUME", fill: Ink.orange, ink: Ink.ink, primary: true) { m.resume(from: "RESUME on screen (a touch, or double tap)") }
            Pill(title: "END RIDE", fill: Ink.button, ink: .white, height: 62, size: 26) { m.confirmingEnd = true }.padding(.top, 2 * k)
        }
    }
}

/// END RIDE asks once (board 13).
struct ConfirmEndView: View {
    var body: some View { Board(edge: Ink.soft) { Inner() } }
    private struct Inner: View {
        @EnvironmentObject var m: RideModel
        @Environment(\.k) var k
        var body: some View {
            Text("END THE RIDE?").font(barlow(34, .bold, k)).tracking(2 * k).lineLimit(1).minimumScaleFactor(0.8).clearOfClock(center: true).padding(.top, 20 * k)
            Text(m.practice ? "A simulated ride is not saved." : "Cockpit on your iPhone saves it.").font(barlow(22, .semibold, k)).foregroundColor(Ink.soft).multilineTextAlignment(.center)
            Spacer(minLength: 0)
            Pill(title: "END RIDE", fill: Ink.orange, ink: Ink.ink) { m.end() }
            Pill(title: "KEEP RIDING", fill: Ink.button, ink: .white, height: 62, size: 26) { m.confirmingEnd = false }.padding(.top, 2 * k)
        }
    }
}

// MARK: - Board 15: wrist down

/// Dim: ride time and clock on top, the page's one main number with its caption, the zone in words in a thin outline.
/// No buttons, no page dots, no colored edge. Each ride page has its own on this pattern. With Always On turned off
/// the watch simply darkens the screen.
struct WristDownView: View {
    @EnvironmentObject var m: RideModel
    var body: some View {
        Board(edge: Ink.dark, ink: Ink.dim) {
            switch m.pageKind {
            case "workout": WorkoutDown()
            case "turn", "map": TurnDown()
            default: KeyDown()
            }
        }
    }

    private struct KeyDown: View {
        @EnvironmentObject var m: RideModel
        @Environment(\.k) var k
        var body: some View {
            TopLine(time: m.rideTime, weight: .semibold)
            Spacer(minLength: 0)
            let main = m.mainField(of: m.currentPage)
            let r = m.reading(main)
            Caption(text: r.name.uppercased(), color: Ink.dim)
            BigNumber(text: r.text, unit: r.unit, size: 150, unitSize: 32, weight: .semibold, color: Ink.dim)
            if let z = m.frame?.z { ZoneTag(z: z) }
            Spacer(minLength: 0)
            Spacer(minLength: 0)
        }
    }

    private struct WorkoutDown: View {
        @EnvironmentObject var m: RideModel
        @Environment(\.k) var k
        var body: some View {
            if let w = m.frame?.wk {
                let reading = w.unit == "bpm" ? m.heartRate.value : m.power.value
                TopLine(time: m.rideTime, weight: .semibold)
                Spacer(minLength: 0)
                Caption(text: "LEFT IN STEP", color: Ink.dim)
                Text(Words.clock(w.left)).font(barlow(120, .semibold, k)).lineLimit(1).minimumScaleFactor(0.6)
                Text(Self.against(reading, w)).font(barlow(24, .bold, k)).tracking(1 * k)
                    .padding(.vertical, 4 * k).padding(.horizontal, 16 * k)
                    .overlay(RoundedRectangle(cornerRadius: 16 * k).strokeBorder(standingColor(w.standing, red: m.red).opacity(0.6), lineWidth: 2 * k))
                    .foregroundColor(standingColor(w.standing, red: m.red).opacity(0.85))
                Spacer(minLength: 0)
            }
        }
        /// Power against the target, in words.
        static func against(_ v: Double?, _ w: Frame.Workout) -> String {
            guard let v = v, w.high > 0 else { return "\(Words.whole(v)) \(w.unit)" }
            let n = Int(v.rounded())
            if v < w.low { return "\(n) \(w.unit) · UNDER TARGET" }
            if v > w.high { return "\(n) \(w.unit) · OVER TARGET" }
            return "\(n) \(w.unit) · ON TARGET"
        }
    }

    private struct TurnDown: View {
        @EnvironmentObject var m: RideModel
        @Environment(\.k) var k
        var body: some View {
            TopLine(time: m.rideTime, weight: .semibold)
            Spacer(minLength: 0)
            if m.frame?.off == true {
                Text("OFF ROUTE").font(barlow(44, .bold, k)).tracking(3 * k)
            } else if let t = m.frame?.tn {
                TurnArrow(kind: t.kind, color: Ink.dim).frame(width: 120 * k)
                Text(Words.toTurn(t.inM, m.imperial)).font(barlow(80, .semibold, k))
                Text(t.road ?? t.words.capitalizingFirst).font(barlow(28, .semibold, k)).lineLimit(1).minimumScaleFactor(0.7)
            }
            Spacer(minLength: 0)
        }
    }
}

/// Wrist down: the zone in words inside a thin outline (board 15).
struct ZoneTag: View {
    @Environment(\.k) var k
    var z: Frame.Zone
    var body: some View {
        let c = Color(css: z.col) ?? Ink.dim
        Text("ZONE \(z.n) · \(z.name.uppercased())").font(barlow(21, .bold, k)).tracking(1 * k)
            .foregroundColor(c.opacity(0.85))
            .padding(.vertical, 4 * k).padding(.horizontal, 16 * k)
            .overlay(RoundedRectangle(cornerRadius: 16 * k).strokeBorder(c.opacity(0.6), lineWidth: 2 * k))
            .padding(.top, 8 * k)
    }
}
