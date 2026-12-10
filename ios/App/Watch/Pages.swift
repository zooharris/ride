import SwiftUI

/*
 The watch's screens. Boards 12 to 15 (car behind with a turn close, Paused, Waiting for iPhone, wrist down) were
 approved by Todd on 10 Dec at 5:46 pm and are built to the boards. Boards 1 to 5 (Ready, the key numbers, the workout
 step, the next turn, car behind) are built in the same structure, sizes and colors.
 */

struct RootView: View {
    @EnvironmentObject var m: RideModel
    @Environment(\.isLuminanceReduced) var wristDown

    var body: some View {
        Group {
            if m.checkOpen { CheckView() }
            else if !m.riding { ReadyView() }
            else if m.confirmingEnd { ConfirmEndView() }
            else if m.fresh, let car = m.frame?.car { CarView(car: car) }
            else if m.state == "paused" { PausedView() }
            else if m.waiting { WaitingView() }
            else if wristDown { WristDownView() }
            else { RidePages() }
        }
        .persistentSystemOverlays(.hidden)
    }
}

/// The pages of a ride, turned with the Digital Crown or a swipe: the key numbers, the workout step, the next turn.
struct RidePages: View {
    @EnvironmentObject var m: RideModel
    var body: some View {
        TabView(selection: $m.page) {
            KeyNumbersPage().tag(0)
            if m.frame?.wk != nil { WorkoutPage().tag(1) }
            if m.frame?.tn != nil || m.frame?.off == true { TurnPage().tag(2) }
        }
        .tabViewStyle(.verticalPage)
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

// MARK: - Board 1: Ready

struct ReadyView: View {
    @EnvironmentObject var m: RideModel
    @Environment(\.k) var k
    var body: some View {
        Board(edge: Ink.rim) {
            Inner()
        }
    }
    private struct Inner: View {
        @EnvironmentObject var m: RideModel
        @Environment(\.k) var k
        var body: some View {
            Image("Logo").resizable().scaledToFit().frame(width: 250 * k).padding(.top, 10 * k)
            Text("READY TO RIDE").font(barlow(24, .bold, k)).tracking(3 * k).padding(.top, 6 * k)
            HStack(spacing: 8 * k) {
                Circle().fill(m.phoneReachable ? Ink.good : Ink.grey).frame(width: 12 * k, height: 12 * k)
                Text(m.phoneReachable ? "With iPhone" : "iPhone not reached").font(barlow(22, .semibold, k)).foregroundColor(Ink.soft)
            }
            if let n = m.note {
                Text(n).font(barlow(18, .medium, k)).foregroundColor(Ink.amber).multilineTextAlignment(.center).lineLimit(3).minimumScaleFactor(0.7)
            }
            Spacer(minLength: 0)
            Pill(title: "START", fill: Ink.orange, ink: Ink.ink, primary: true) { m.start() }
            Pill(title: "BUTTON CHECK", fill: Ink.button, ink: .white, height: 54, size: 22) { m.openCheck() }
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
        let ink = { (live: Bool) in live && !waiting ? Color.white : Ink.grey }
        // Board 14: the watch keeps its own clock, so ride time stays white.
        Text(Words.clock(m.rideTime)).font(barlow(34, .semibold, k)).lineLimit(1)
        if m.practice && !waiting { Caption(text: "PRACTICE", color: Ink.amber) }
        if pw.value != nil || !waiting && sp.value == nil {
            Caption(text: "POWER · 3 S", color: waiting ? Ink.grey : .white)
            BigNumber(text: Words.whole(pw.value), unit: "W", color: waiting ? Ink.grey : ink(pw.live))
            Grid2(left: ("HEART", Words.whole(hr.value), hr.live), right: (m.imperial ? "MPH" : "KM/H", Words.speed(sp.value, m.imperial), sp.live), waiting: waiting)
        } else {
            Caption(text: m.imperial ? "MPH" : "KM/H", color: waiting ? Ink.grey : .white)
            BigNumber(text: Words.speed(sp.value, m.imperial), unit: "", color: waiting ? Ink.grey : ink(sp.live))
            Grid2(left: ("HEART", Words.whole(hr.value), hr.live), right: (m.imperial ? "MILES" : "KM", Words.ridden(m.distance, m.imperial).components(separatedBy: " ").first ?? "", true), waiting: waiting)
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
            Pill(title: "PAUSE", fill: Ink.button, ink: .white, height: 62, size: 26, primary: true) { m.pause() }
        }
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

/// Board 14: the key-numbers page with the phone's numbers greyed, no buttons, no zone color on the edge.
struct WaitingView: View {
    var body: some View { Board(edge: Ink.rim) { KeyNumbers(waiting: true) } }
}

// MARK: - Board 3: the workout step

private func standingColor(_ s: String?) -> Color {
    switch s { case "on": return Ink.good; case "edge": return Ink.amber; case "off": return Ink.bad; default: return .white }
}

struct WorkoutPage: View {
    @EnvironmentObject var m: RideModel
    @Environment(\.k) var k
    var body: some View {
        Board(edge: zoneEdge(m)) { Inner() }
    }
    private struct Inner: View {
        @EnvironmentObject var m: RideModel
        @Environment(\.k) var k
        var body: some View {
            if let w = m.frame?.wk {
                let reading = w.unit == "bpm" ? m.heartRate.value : m.power.value
                TopLine(time: m.rideTime)
                Caption(text: w.step.uppercased())
                BigNumber(text: Words.whole(reading), unit: w.unit, size: 104, color: standingColor(w.standing))
                Text(w.high > 0 ? "\(Int(w.low))–\(Int(w.high)) \(w.unit)" : "Ride by feel").font(barlow(28, .semibold, k)).foregroundColor(Ink.soft)
                if w.done {
                    Text("WORKOUT DONE").font(barlow(30, .bold, k)).tracking(2 * k).foregroundColor(Ink.good)
                } else {
                    Caption(text: w.held ? "WAITING TO START" : "LEFT IN STEP")
                    Text(Words.clock(w.left)).font(barlow(48, .bold, k))
                }
                Spacer(minLength: 0)
                if let n = w.next, !w.done {
                    Text("NEXT · \(n)").font(barlow(20, .semibold, k)).foregroundColor(Ink.soft).lineLimit(1).minimumScaleFactor(0.7)
                }
            }
        }
    }
}

// MARK: - Board 4: the next turn

struct TurnPage: View {
    @EnvironmentObject var m: RideModel
    var body: some View { Board(edge: zoneEdge(m)) { Inner() } }
    private struct Inner: View {
        @EnvironmentObject var m: RideModel
        @Environment(\.k) var k
        var body: some View {
            TopLine(time: m.rideTime)
            if m.frame?.off == true {
                Spacer(minLength: 0)
                Text("OFF ROUTE").font(barlow(44, .bold, k)).tracking(3 * k).foregroundColor(Ink.amber)
                Text("Cockpit on your iPhone points the way back").font(barlow(22, .semibold, k)).foregroundColor(Ink.soft).multilineTextAlignment(.center)
                Spacer(minLength: 0)
            } else if let t = m.frame?.tn {
                TurnArrow(kind: t.kind).frame(width: 150 * k)
                Text(Words.toTurn(t.inM, m.imperial)).font(barlow(80, .bold, k)).lineLimit(1)
                Text(t.road ?? t.words.capitalizingFirst).font(barlow(30, .semibold, k)).lineLimit(2).multilineTextAlignment(.center).minimumScaleFactor(0.7)
                Spacer(minLength: 0)
            }
        }
    }
}

extension String { var capitalizingFirst: String { prefix(1).uppercased() + dropFirst() } }

// MARK: - Boards 5 and 12: car behind (with a turn close, or off route, the band shows that too)

struct CarView: View {
    @EnvironmentObject var m: RideModel
    var car: Frame.Car
    var body: some View {
        Board(edge: Ink.ink, ground: Ink.amber, ink: Ink.ink) { Inner(car: car) }
    }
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

// MARK: - Board 13: Paused

struct PausedView: View {
    @EnvironmentObject var m: RideModel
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
            Pill(title: "RESUME", fill: Ink.orange, ink: Ink.ink, primary: true) { m.resume() }
            Pill(title: "END RIDE", fill: Ink.button, ink: .white, height: 62, size: 26) { m.confirmingEnd = true }.padding(.top, 2 * k)
        }
    }
}

/// END RIDE asks once (board 13).
struct ConfirmEndView: View {
    @EnvironmentObject var m: RideModel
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
            switch m.page {
            case 1 where m.frame?.wk != nil: WorkoutDown()
            case 2 where m.frame?.tn != nil || m.frame?.off == true: TurnDown()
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
            if m.power.value != nil {
                Caption(text: "POWER · 3 S", color: Ink.dim)
                BigNumber(text: Words.whole(m.power.value), unit: "W", size: 150, unitSize: 32, weight: .semibold, color: Ink.dim)
            } else {
                Caption(text: m.imperial ? "MPH" : "KM/H", color: Ink.dim)
                BigNumber(text: Words.speed(m.speed.value, m.imperial), unit: "", size: 150, weight: .semibold, color: Ink.dim)
            }
            if let z = m.frame?.z { ZoneTag(z: z) }
            Spacer(minLength: 0).layoutPriority(-1)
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
