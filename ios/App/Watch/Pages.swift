import SwiftUI

/*
 The watch's screens. Boards 12 to 15 (car behind with a turn close, Paused, Waiting for iPhone, wrist down) were
 approved by Todd on 10 Dec at 5:46 pm and are built to the boards. Boards 1 to 5 follow Fable's descriptions of them
 (10 Dec); board 6 (Remote) follows the brief, in the same structure, sizes and colors.
 */

struct RootView: View {
    @EnvironmentObject var m: RideModel
    @ObservedObject var check = RideModel.shared.check
    @Environment(\.isLuminanceReduced) var dimmed
    @Environment(\.scenePhase) var phase

    var body: some View {
        Group {
            if !m.opened { OpeningView() }
            else if check.open { CheckView() }
            else if !m.riding { ReadyView() }
            else if m.confirmingEnd { ConfirmEndView() }
            else if m.fresh, let car = m.frame?.car { CarView(car: car) }
            else if m.showRemote && !dimmed { RemoteView() }
            else if m.state == "paused" { PausedView() }
            else if m.waiting { WaitingView() }
            else if dimmed { WristDownView() }
            else { RidePager() }
        }
        .persistentSystemOverlays(.hidden)
        .onAppear { m.wristDown = dimmed; m.inFront = phase == .active }
        .onChange(of: dimmed) { _, v in m.wristDown = v }
        .onChange(of: phase) { _, p in m.inFront = p == .active }
    }
}

/// The plain quick opening: the wordmark on black.
struct OpeningView: View {
    var body: some View {
        ZStack {
            Color.black
            Image("Logo").resizable().scaledToFit().padding(.horizontal, 24)
        }.ignoresSafeArea()
    }
}

@MainActor private func zoneEdge(_ m: RideModel) -> Color { m.frame?.z.flatMap { Color(css: $0.col) } ?? Ink.rim }

/// Ride time and the time of day, across the top.
struct TopLine: View {
    @Environment(\.k) var k
    var time: Double
    var weight: Weight = .bold
    var body: some View {
        HStack {
            Text(Words.clock(time))
            Spacer()
            Text(Words.timeOfDay(Date()))
        }
        .font(barlow(28, weight, k)).lineLimit(1)
    }
}

// MARK: - The ride pages, in a circle, with their dots at the right edge

struct RidePager: View {
    @EnvironmentObject var m: RideModel
    @State private var crown = 0.0
    @State private var crownAt = 0.0

    var body: some View {
        ZStack(alignment: .trailing) {
            switch m.pageKind {
            case .key: KeyNumbersPage()
            case .workout: WorkoutPage()
            case .turn: TurnPage()
            }
            if m.pages.count > 1 {
                VStack(spacing: 5) {
                    ForEach(0..<m.pages.count, id: \.self) { i in
                        Circle().fill(i == m.pageIndex ? Color.white : Color.white.opacity(0.35)).frame(width: 5, height: 5)
                    }
                }.padding(.trailing, 4)
            }
        }
        .focusable()
        .digitalCrownRotation($crown, from: -100_000, through: 100_000, by: 1, sensitivity: .low, isContinuous: true, isHapticFeedbackEnabled: true)
        .onChange(of: crown) { _, v in
            let step = Int(v - crownAt)
            if step != 0 { crownAt = v; m.turn(step > 0 ? 1 : -1) }
        }
        .gesture(DragGesture(minimumDistance: 24).onEnded { g in
            let dx = g.translation.width, dy = g.translation.height
            if abs(dy) > abs(dx) { m.turn(dy < 0 ? 1 : -1) }
            else if dx > 40 { m.showRemote = true }
        })
        .ignoresSafeArea()
    }
}

// MARK: - Board 1: Ready

struct ReadyView: View {
    var body: some View { Board(edge: Ink.rim) { Inner() } }
    private struct Inner: View {
        @EnvironmentObject var m: RideModel
        @Environment(\.k) var k
        var body: some View {
            let r = m.frame?.rdy
            Image("Logo").resizable().scaledToFit().frame(width: 170 * k)
            Caption(text: (m.frame?.prof ?? "Ride").uppercased(), color: Ink.soft)
            if let w = r?.wk {
                Text(w.name).font(barlow(26, .bold, k)).lineLimit(1).minimumScaleFactor(0.7)
                WorkoutShape(shape: w.shape).frame(height: 44 * k)
                Text("\(Int(w.mins)) min").font(barlow(18, .semibold, k)).foregroundColor(Ink.soft)
            } else {
                Text("Free ride").font(barlow(26, .bold, k))
            }
            if let rt = r?.rt {
                Text("Route · \(rt.name) · \(Words.ridden(rt.m, m.imperial))").font(barlow(18, .semibold, k)).foregroundColor(Ink.soft).lineLimit(1).minimumScaleFactor(0.7)
            }
            if let n = m.note {
                Text(n).font(barlow(17, .medium, k)).foregroundColor(Ink.amber).multilineTextAlignment(.center).lineLimit(3).minimumScaleFactor(0.7)
            }
            Spacer(minLength: 0)
            Pill(title: "START", fill: Ink.orange, ink: Ink.ink, height: 72, size: 30, primary: true) { m.start(from: "START on screen (a touch, or double tap)") }
            HStack(spacing: 8 * k) {
                Circle().fill(m.phoneReachable ? Ink.good : Ink.grey).frame(width: 10 * k, height: 10 * k)
                Text(m.phoneReachable ? "With iPhone" : "iPhone not reached").font(barlow(19, .semibold, k)).foregroundColor(Ink.soft)
            }
        }
    }
}

/// A workout's shape: bars as wide as each part's time and as tall as its effort.
struct WorkoutShape: View {
    var shape: [[Double]]
    var body: some View {
        GeometryReader { g in
            let top = max(1.2, shape.map { $0.count > 1 ? $0[1] : 0 }.max() ?? 1)
            HStack(alignment: .bottom, spacing: 1) {
                ForEach(Array(shape.enumerated()), id: \.offset) { _, bar in
                    let level = bar.count > 1 ? bar[1] : 0
                    Rectangle().fill(level >= 1.05 ? Ink.bad : level >= 0.9 ? Color(hex: 0xFF9636) : level >= 0.75 ? Color(hex: 0xFFC53D) : level >= 0.55 ? Ink.good : Color(hex: 0x3B8FFF))
                        .frame(width: max(1, g.size.width * (bar.first ?? 0) - 1), height: max(2, g.size.height * level / top))
                }
            }
        }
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
        if m.practice && !waiting { Caption(text: "PRACTICE", color: Ink.amber) }
        // The large number: power; with no power meter, heart rate; with neither, speed. Never empty.
        if pw.value != nil {
            Caption(text: "POWER · 3 S", color: waiting ? Ink.grey : .white)
            BigNumber(text: Words.whole(pw.value), unit: "W", size: 132, unitSize: 26, color: shade(pw.live))
        } else if hr.value != nil {
            Caption(text: "HEART RATE", color: waiting ? Ink.grey : .white)
            BigNumber(text: Words.whole(hr.value), unit: "bpm", size: 132, unitSize: 26, color: shade(hr.live))
        } else {
            Caption(text: speedCap, color: waiting ? Ink.grey : .white)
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
            HStack(spacing: 8 * k) {
                Pill(title: "LAP", fill: Ink.button, ink: .white, height: 62, size: 26) { m.lap() }
                Pill(title: "PAUSE", fill: Ink.button, ink: .white, height: 62, size: 26, primary: true) { m.pause(from: "PAUSE on screen (a touch, or double tap)") }
            }
        }
    }
}

/// The zone in words, in a filled pill of its color (board 2).
struct ZonePill: View {
    @Environment(\.k) var k
    var z: Frame.Zone
    var body: some View {
        Text("ZONE \(z.n) · \(z.name.uppercased())").font(barlow(21, .bold, k)).tracking(1 * k)
            .foregroundColor(Ink.ink)
            .padding(.vertical, 4 * k).padding(.horizontal, 16 * k)
            .background(Capsule().fill(Color(css: z.col) ?? Ink.soft))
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
            Caption(text: c.0, color: waiting ? Ink.grey : .white)
            Text(c.1).font(barlow(48, .bold, k)).foregroundColor(ink).lineLimit(1).minimumScaleFactor(0.6)
        }
    }
}

/// Board 14: the key-numbers page with the phone's numbers greyed (numbers the watch measures itself stay white), no
/// buttons, no zone color on the edge.
struct WaitingView: View {
    var body: some View { Board(edge: Ink.rim) { KeyNumbers(waiting: true) } }
}

// MARK: - Board 3: the workout step

private func standingColor(_ s: String?) -> Color {
    switch s { case "on": return Ink.good; case "edge": return Ink.amber; case "off": return Ink.bad; default: return .white }
}

struct WorkoutPage: View {
    @EnvironmentObject var m: RideModel
    var body: some View { Board(edge: zoneEdge(m)) { Inner() } }
    private struct Inner: View {
        @EnvironmentObject var m: RideModel
        @Environment(\.k) var k
        var body: some View {
            if let w = m.frame?.wk {
                // With the phone's screens asleep, the step is the last they gave: grey; the live power stays white.
                let old = m.screensAsleep
                let reading = w.unit == "bpm" ? m.heartRate : m.power
                let share = (w.dur ?? 0) > 0 ? max(0, min(1, w.left / w.dur!)) : 0
                let ring = old ? Ink.grey : standingColor(w.standing)
                Caption(text: w.step.uppercased(), color: old ? Ink.grey : .white)
                ZStack {
                    Circle().stroke(Color.white.opacity(0.15), lineWidth: 16 * k)
                    Circle().trim(from: 0, to: share).stroke(ring, style: StrokeStyle(lineWidth: 16 * k, lineCap: .round)).rotationEffect(.degrees(-90))
                    VStack(spacing: 0) {
                        BigNumber(text: Words.whole(reading.value), unit: w.unit, size: 84, unitSize: 22, color: old ? .white : standingColor(w.standing))
                        Text(w.high > 0 ? "\(Int(w.low))–\(Int(w.high)) \(w.unit)" : "Ride by feel").font(barlow(22, .semibold, k)).foregroundColor(old ? Ink.grey : Ink.soft)
                        Text(w.done ? "DONE" : w.held ? "WAITING" : Words.clock(w.left)).font(barlow(34, .bold, k)).foregroundColor(old ? Ink.grey : .white)
                    }
                }
                .frame(width: 270 * k, height: 270 * k)
                Spacer(minLength: 0)
                if let n = w.next, !w.done {
                    Text("NEXT · \(n)").font(barlow(20, .semibold, k)).foregroundColor(old ? Ink.grey : Ink.soft).lineLimit(1).minimumScaleFactor(0.7)
                }
            }
        }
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
                Caption(text: "NEXT TURN", color: old ? Ink.grey : .white)
                TurnArrow(kind: t.kind, color: old ? Ink.grey : Ink.orange).frame(width: 130 * k)
                let parts = Words.toTurn(t.inM, m.imperial).split(separator: " ")
                BigNumber(text: String(parts.first ?? ""), unit: parts.count > 1 ? String(parts[1]) : "", size: 96, unitSize: 30, color: old ? Ink.grey : .white)
                Text(t.words.capitalizingFirst).font(barlow(26, .semibold, k)).lineLimit(1).minimumScaleFactor(0.6).foregroundColor(old ? Ink.grey : .white)
                GeometryReader { g in
                    ZStack(alignment: .leading) {
                        Capsule().fill(Color.white.opacity(0.18))
                        Capsule().fill(old ? Ink.grey : Ink.orange).frame(width: g.size.width * done)
                    }
                }.frame(height: 6 * k)
                Spacer(minLength: 0)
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
            Text("CAR BEHIND").font(barlow(26, .bold, k)).tracking(3 * k).padding(.top, band ? 4 * k : 18 * k)
            // Smaller when the band takes room (board 12) than alone (board 5).
            BigNumber(text: car.eta.map { String(max(1, Int($0.rounded()))) } ?? "–", unit: "sec", size: band ? 132 : 170, unitSize: 40, color: Ink.ink)
            HStack(spacing: 6 * k) {
                ForEach(0..<8, id: \.self) { i in
                    Capsule().fill(i < car.lit ? Ink.ink : Ink.ink.opacity(0.25)).frame(height: 14 * k)
                }
            }.padding(.top, 6 * k)
            Spacer(minLength: 0)
            if car.n > 1 { Text("\(car.n - 1) more behind it").font(barlow(24, .bold, k)) }
        }
    }
}

// MARK: - Board 6: the Remote, to the left of the ride pages

struct RemoteView: View {
    @EnvironmentObject var m: RideModel
    var body: some View {
        Board(edge: Ink.rim) { Inner() }
            .gesture(DragGesture(minimumDistance: 24).onEnded { g in if g.translation.width < -40 { m.showRemote = false } })
            // Press and hold the Remote: the button check.
            .onLongPressGesture(minimumDuration: 1.2) { RideModel.shared.check.openCheck() }
    }
    private struct Inner: View {
        @EnvironmentObject var m: RideModel
        @Environment(\.k) var k
        var body: some View {
            let paused = m.state == "paused"
            Text("REMOTE").font(barlow(26, .bold, k)).tracking(3 * k).foregroundColor(Ink.soft)
            HStack(spacing: 8 * k) {
                Pill(title: paused ? "RESUME" : "PAUSE", fill: Ink.orange, ink: Ink.ink, height: 70, size: 26, primary: true) {
                    m.pauseOrResume(from: "\(paused ? "RESUME" : "PAUSE") on the Remote (a touch, or double tap)")
                }
                Pill(title: "LAP", fill: Ink.button, ink: .white, height: 70, size: 26) { m.lap() }
            }
            if let lt = m.frame?.lt {
                Pill(title: "LIGHTS · \((lt.set ?? "next set").uppercased())", fill: Ink.button, ink: .white, height: 58, size: 22) { m.lights() }
            }
            // The phone's ride pages, one back and one on.
            HStack(spacing: 8 * k) {
                Pill(title: "‹ PAGE", fill: Ink.button, ink: .white, height: 58, size: 22) { m.phonePage(-1) }
                Pill(title: "PAGE ›", fill: Ink.button, ink: .white, height: 58, size: 22) { m.phonePage(1) }
            }
            Spacer(minLength: 0)
            if paused {
                Pill(title: "END RIDE", fill: Ink.button, ink: .white, height: 58, size: 22) { m.confirmingEnd = true }
            }
        }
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
            Text("END THE RIDE?").font(barlow(34, .bold, k)).tracking(2 * k).padding(.top, 20 * k)
            Text(m.practice ? "A practice ride is not saved." : "Cockpit on your iPhone saves it.").font(barlow(22, .semibold, k)).foregroundColor(Ink.soft).multilineTextAlignment(.center)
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
            case .workout: WorkoutDown()
            case .turn: TurnDown()
            case .key: KeyDown()
            }
        }
    }

    private struct KeyDown: View {
        @EnvironmentObject var m: RideModel
        @Environment(\.k) var k
        var body: some View {
            TopLine(time: m.rideTime, weight: .semibold)
            Spacer(minLength: 0)
            if m.power.value != nil {
                Caption(text: "POWER · 3 S", color: Ink.dim)
                BigNumber(text: Words.whole(m.power.value), unit: "W", size: 150, unitSize: 32, weight: .semibold, color: Ink.dim)
            } else if m.heartRate.value != nil {
                Caption(text: "HEART RATE", color: Ink.dim)
                BigNumber(text: Words.whole(m.heartRate.value), unit: "bpm", size: 150, unitSize: 32, weight: .semibold, color: Ink.dim)
            } else {
                Caption(text: m.imperial ? "MPH" : "KM/H", color: Ink.dim)
                BigNumber(text: Words.speed(m.speed.value, m.imperial), unit: "", size: 150, weight: .semibold, color: Ink.dim)
            }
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
                    .overlay(RoundedRectangle(cornerRadius: 16 * k).strokeBorder(standingColor(w.standing).opacity(0.6), lineWidth: 2 * k))
                    .foregroundColor(standingColor(w.standing).opacity(0.85))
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
