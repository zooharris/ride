import SwiftUI

/*
 The button check (brief section 9; the eleven checks of the 9 Dec research). It opens over a ride (a practice ride on
 the sofa is best) by pressing and holding the Remote. The rider picks a check, does what it says, and the check
 records in plain words each request that arrived, what it asked, how the watch stood (screen dimmed, Cockpit in front
 or not), and whether it reached the phone and how quickly. The ride carries on underneath, so every request does what
 it would do on a ride, except in check 7, where "Don't act" lets the rider see what the watch does by itself.
 */
@MainActor
final class ButtonCheck: ObservableObject {
    enum Item: Int, CaseIterable, Identifiable {
        case crownSide = 1, screenshots, workoutSetting, dimmed, notInFront, waterLock, dontAct, action, doubleTap, siri, reachPhone
        var id: Int { rawValue }
        var title: String {
            switch self {
            case .crownSide: return "Crown and side together, during a ride"
            case .screenshots: return "The same, with screenshots on, then off"
            case .workoutSetting: return "The same, with a Workout setting changed"
            case .dimmed: return "The same, screen dimmed, wrist down"
            case .notInFront: return "The same, with Cockpit not in front"
            case .waterLock: return "The same, with Water Lock on"
            case .dontAct: return "When Cockpit does not act on the request"
            case .action: return "The Action button (Apple Watch Ultra)"
            case .doubleTap: return "Double tap, screen bright and dimmed"
            case .siri: return "Start, pause and resume by Siri"
            case .reachPhone: return "A pause reaching the phone, and how quickly"
            }
        }
        var how: String {
            switch self {
            case .crownSide: return "Press the Digital Crown and the side button together, once to pause and once to resume."
            case .screenshots: return "In the Watch app on your iPhone, General, turn Enable Screenshots on and press both; then turn it off and press both again."
            case .workoutSetting: return "In the watch's Settings, Workout, change one setting (such as Auto-Pause or Workout View), then press both."
            case .dimmed: return "Lower your wrist until the screen dims, then press both."
            case .notInFront: return "Press the Digital Crown once to go to the watch face, then press both. Come back to Cockpit to read the result."
            case .waterLock: return "Turn on Water Lock in Control Center, press both, then turn the crown to unlock."
            case .dontAct: return "Turn on Don't act below, press both, and see what the watch does by itself. Turn it off when done."
            case .action: return "Set Settings, Action Button, to Workout, then Cockpit. End this ride, press the Action button (first press), press it again during the ride (later presses), then press the Action and side buttons together."
            case .doubleTap: return "Double-tap with the screen bright, then lower your wrist and double-tap with it dimmed. A double tap presses the button marked as the main one, so it shows here the same as a touch of that button."
            case .siri: return "Say \"Pause my ride in Cockpit\", then \"Resume my ride in Cockpit\". With no ride on, \"Start a ride in Cockpit\"."
            case .reachPhone: return "Tap PAUSE below, then RESUME. Each says whether it reached the phone and how long it took."
            }
        }
    }

    @Published var open = false
    @Published var current: Item = .crownSide
    @Published var dontActOn = false
    @Published private(set) var log: [Item: [String]] = [:]
    @Published private(set) var phoneAnswers: Bool?
    @Published private(set) var numbersArrive = false

    /// Check 7 only: requests are recorded, not acted on.
    var dontAct: Bool { open && current == .dontAct && dontActOn }

    func openCheck() {
        open = true
        phoneAnswers = nil
        PhoneLink.shared.ping { ok in DispatchQueue.main.async { self.phoneAnswers = ok } }
    }
    func close() { open = false; dontActOn = false }

    func request(_ source: String, what: String, model: RideModel) {
        guard open else { return }
        let f = DateFormatter(); f.dateFormat = "HH:mm:ss"
        var line = "\(f.string(from: Date())) · \(source): asked to \(what)"
        if model.wristDown { line += " · screen dimmed" }
        if !model.inFront { line += " · Cockpit not in front" }
        log[current, default: []].append(line)
    }
    func note(_ text: String) { append(" · \(text)") }
    func reached(_ r: PhoneLink.Reply) {
        append(r.reached ? (r.ok ? " · reached the phone in \(r.ms) ms" : " · reached the phone, but Cockpit there has been closed") : " · did not reach the phone (it goes when the two meet again)")
    }
    func sawFrame() { if open { numbersArrive = true } }

    private func append(_ text: String) {
        guard open, var lines = log[current], !lines.isEmpty else { return }
        lines[lines.count - 1] += text
        log[current] = lines
    }
}

struct CheckView: View {
    /// The same words as the phone's activity page (src/watch/frame.ts, diagWords).
    static func diag(_ d: Frame.Diag?) -> String {
        guard let d = d else { return "Not measured on this ride" }
        if d.n == 0 { return "Cockpit's screens were never paused during this ride" }
        let len = d.s >= 60 ? "\(d.s / 60) min \(d.s % 60) s" : "\(d.s) s"
        return "Cockpit's screens were paused \(d.n) \(d.n == 1 ? "time" : "times") during this ride; the longest pause was \(len)"
    }

    @EnvironmentObject var m: RideModel
    @ObservedObject var check = RideModel.shared.check

    var body: some View {
        GeometryReader { g in
            let k = min(g.size.width / 396, g.size.height / 484)
            ScrollView {
                VStack(spacing: 10 * k) {
                    Text("BUTTON CHECK").font(barlow(28, .bold, k)).tracking(3 * k).padding(.top, 24 * k)
                    Text("Now: \(check.current.rawValue). \(check.current.title)").font(barlow(22, .bold, k)).foregroundColor(Ink.orange).multilineTextAlignment(.center)
                    Text(check.current.how).font(barlow(18, .medium, k)).foregroundColor(Ink.soft).multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
                    if check.current == .dontAct {
                        Toggle("Don't act", isOn: $check.dontActOn).font(barlow(20, .bold, k))
                    }
                    // The ride's own pause and resume, marked as the main button so double tap presses it (checks 9 and 11).
                    Pill(title: m.state == "paused" ? "RESUME" : "PAUSE", fill: Ink.orange, ink: Ink.ink, height: 62, size: 26, primary: true) {
                        m.pauseOrResume(from: "PAUSE/RESUME on screen (a touch, or double tap)")
                    }
                    ForEach(check.log[check.current] ?? [], id: \.self) { line in
                        Text(line).font(barlow(17, .medium, k)).foregroundColor(.white).frame(maxWidth: .infinity, alignment: .leading).fixedSize(horizontal: false, vertical: true)
                    }
                    ForEach(ButtonCheck.Item.allCases) { item in
                        Button { check.current = item } label: {
                            HStack(spacing: 10 * k) {
                                Circle().fill((check.log[item]?.isEmpty == false) ? (RideModel.shared.red ? Color.white : Ink.good) : Color.clear)
                                    .overlay(Circle().strokeBorder(Ink.soft, lineWidth: 2 * k)).frame(width: 18 * k, height: 18 * k)
                                Text("\(item.rawValue). \(item.title)").font(barlow(19, .bold, k)).foregroundColor(item == check.current ? Ink.orange : .white)
                                    .frame(maxWidth: .infinity, alignment: .leading).fixedSize(horizontal: false, vertical: true)
                            }
                            .padding(10 * k).background(RoundedRectangle(cornerRadius: 18 * k).fill(Ink.dark))
                        }.buttonStyle(.plain)
                    }
                    // The link checks, kept as extras.
                    Text("Also").font(barlow(20, .bold, k)).frame(maxWidth: .infinity, alignment: .leading).padding(.top, 6 * k)
                    Text("iPhone answers: \(check.phoneAnswers == nil ? "asking…" : check.phoneAnswers! ? "yes" : "no")").font(barlow(18, .medium, k)).foregroundColor(Ink.soft).frame(maxWidth: .infinity, alignment: .leading)
                    // Diagnostics (10 Dec, removed before public release): were the phone's screens paused during this ride?
                    Text("Diagnostics: \(Self.diag(m.frame?.dg ?? m.frame?.fin?.dg))").font(barlow(18, .medium, k)).foregroundColor(Ink.soft).frame(maxWidth: .infinity, alignment: .leading).fixedSize(horizontal: false, vertical: true)
                    Text("iPhone's numbers arrive: \(check.numbersArrive ? "yes" : "not yet")").font(barlow(18, .medium, k)).foregroundColor(Ink.soft).frame(maxWidth: .infinity, alignment: .leading)
                    Pill(title: "DONE", fill: Ink.button, ink: .white, height: 54, size: 22) { check.close() }.padding(.vertical, 16 * k)
                }
                .padding(.horizontal, 22 * k)
            }
            .environment(\.k, k)
        }
        .background(Color.black.ignoresSafeArea())
    }
}
