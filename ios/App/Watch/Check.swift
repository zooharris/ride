import SwiftUI

/*
 The button check (brief section 9), inside the app: eleven checks the rider can run on the sofa with no ride on, so
 every way of working the watch is known to work before a ride depends on it. Nothing here starts, pauses or ends a
 ride, and nothing is sent to the phone but a "are you there?". Checks a watch cannot do (no Action button, no double
 tap) are marked "Not on my watch".
 */
struct CheckView: View {
    @EnvironmentObject var m: RideModel
    @Environment(\.k) var k

    var body: some View {
        GeometryReader { g in
            let k = min(g.size.width / 396, g.size.height / 484)
            ScrollView {
                VStack(spacing: 10 * k) {
                    Text("BUTTON CHECK").font(barlow(28, .bold, k)).tracking(3 * k).padding(.top, 24 * k)
                    let passed = CheckItem.allCases.filter { m.result($0) != .waiting }.count
                    Text("\(passed) of \(CheckItem.allCases.count) done").font(barlow(20, .semibold, k)).foregroundColor(Ink.soft)
                    // The buttons the checks ask for, as the ride's screens have them.
                    Pill(title: "START", fill: Ink.orange, ink: Ink.ink, height: 62, size: 26) { m.start() }
                    HStack(spacing: 8 * k) {
                        Pill(title: "PAUSE", fill: Ink.button, ink: .white, height: 54, size: 22) { m.pause() }
                        Pill(title: "RESUME", fill: Ink.button, ink: .white, height: 54, size: 22) { m.resume() }
                    }
                    Pill(title: "END RIDE", fill: Ink.button, ink: .white, height: 54, size: 22) { m.confirmingEnd = true }
                    if #available(watchOS 11.0, *) {
                        Pill(title: "DOUBLE TAP", fill: Ink.button, ink: .white, height: 54, size: 22, primary: true) { m.check(.doubleTap) }
                    }
                    ForEach(CheckItem.allCases) { item in CheckRow(item: item) }
                    Pill(title: "DONE", fill: Ink.orange, ink: Ink.ink, height: 62, size: 26) { m.closeCheck() }
                        .padding(.vertical, 16 * k)
                }
                .padding(.horizontal, 22 * k)
            }
            .environment(\.k, k)
            .sheet(isPresented: $m.confirmingEnd) { CheckEndQuestion().environment(\.k, k) }
            .sheet(isPresented: $crownOpen) { CrownTest(done: { m.check(.crown); crownOpen = false }).environment(\.k, k) }
            .onReceive(NotificationCenter.default.publisher(for: .crownCheck)) { _ in crownOpen = true }
        }
        .background(Color.black.ignoresSafeArea())
    }
    @State private var crownOpen = false
}

extension Notification.Name { static let crownCheck = Notification.Name("antogo.crownCheck") }

struct CheckRow: View {
    @EnvironmentObject var m: RideModel
    @Environment(\.k) var k
    var item: CheckItem
    var body: some View {
        let r = m.result(item)
        VStack(alignment: .leading, spacing: 4 * k) {
            HStack(spacing: 10 * k) {
                Circle().fill(r == .passed ? Ink.good : r == .skipped ? Ink.grey : Color.clear)
                    .overlay(Circle().strokeBorder(r == .waiting ? Ink.soft : Color.clear, lineWidth: 2 * k))
                    .frame(width: 18 * k, height: 18 * k)
                Text("\(item.rawValue + 1). \(item.title)").font(barlow(22, .bold, k)).lineLimit(2).minimumScaleFactor(0.8)
            }
            Text(r == .skipped ? "Not on this watch" : item.how).font(barlow(18, .medium, k)).foregroundColor(Ink.soft).fixedSize(horizontal: false, vertical: true)
            if item == .crown && r == .waiting {
                Button("Turn the crown") { NotificationCenter.default.post(name: .crownCheck, object: nil) }.font(barlow(20, .bold, k)).foregroundColor(Ink.orange)
            }
            if item.optional && r == .waiting {
                Button("Not on my watch") { m.skip(item) }.font(barlow(18, .semibold, k)).foregroundColor(Ink.grey)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(12 * k)
        .background(RoundedRectangle(cornerRadius: 20 * k).fill(Ink.dark))
    }
}

/// END RIDE's one question, in the check.
struct CheckEndQuestion: View {
    @EnvironmentObject var m: RideModel
    @Environment(\.k) var k
    var body: some View {
        VStack(spacing: 10 * k) {
            Text("END THE RIDE?").font(barlow(30, .bold, k))
            Pill(title: "END RIDE", fill: Ink.orange, ink: Ink.ink, height: 62, size: 26) { m.end() }
            Pill(title: "KEEP RIDING", fill: Ink.button, ink: .white, height: 54, size: 22) { m.confirmingEnd = false }
        }
    }
}

/// Turning the Digital Crown ticks the check.
struct CrownTest: View {
    @Environment(\.k) var k
    var done: () -> Void
    @State private var turned = 0.0
    var body: some View {
        VStack(spacing: 10 * k) {
            Text("TURN THE CROWN").font(barlow(28, .bold, k)).tracking(2 * k)
            Text(String(format: "%.0f", turned)).font(barlow(80, .bold, k)).foregroundColor(Ink.orange)
        }
        .focusable()
        .digitalCrownRotation($turned)
        .onChange(of: turned) { _, v in if abs(v) >= 5 { done() } }
    }
}
