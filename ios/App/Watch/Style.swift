import SwiftUI

/*
 The watch's look, from the design canvas (boards drawn as 396 by 484 point screens): Barlow Semi Condensed on black,
 the zone's color on the edge, white captions, orange for the main button, amber for a car behind, dark blue for the
 lesser buttons. Every size below is the board's, scaled to the watch's screen, so each watch size shows the board.
 */

enum Ink {
    static let orange = Color(hex: 0xff7a1a)
    static let amber = Color(hex: 0xffb020)
    static let button = Color(hex: 0x22324f)
    static let ink = Color(hex: 0x141414)
    static let grey = Color(hex: 0x8a94a1)
    static let dim = Color(hex: 0x9aa3ad)
    static let soft = Color(hex: 0xc9d1db)
    static let rim = Color(hex: 0x3a3d44)
    static let dark = Color(hex: 0x17181b)
    static let good = Color(hex: 0x2EE6A6)
    static let bad = Color(hex: 0xFF4D6A)
    /// Red night (board 23): the edge and the zone pill.
    /// Red night's bright edge and zone pill, #ff3b30 on the boards. Every Red night screen passes through the red filter
    /// below, so it is written here as the color that comes out of that filter as #ff3b30.
    static let redEdge = Color(hex: 0xffa69f)
}

/// Red night (item 5 of 10 Dec; boards 23 to 25): every screen red on black. Each color is turned to its red, so white
/// numbers become bright red, grey captions a deeper red, button grounds a very dark red and the amber of a car behind
/// a bright red takeover; black stays black. One white or colored element would defeat it, so it covers everything.
struct RedNight: ViewModifier {
    var on: Bool
    func body(content: Content) -> some View {
        if on { content.colorMultiply(Color(hex: 0xff5a4d)) } else { content }
    }
}

extension Color {
    init(hex: UInt32) {
        self.init(red: Double((hex >> 16) & 0xff) / 255, green: Double((hex >> 8) & 0xff) / 255, blue: Double(hex & 0xff) / 255)
    }
    /// "#2EE6A6" and the like, as the phone sends a zone's color.
    init?(css: String) {
        let t = css.hasPrefix("#") ? String(css.dropFirst()) : css
        guard t.count == 6, let v = UInt32(t, radix: 16) else { return nil }
        self.init(hex: v)
    }
}

/// The board's scale on this watch: board points to watch points.
private struct ScaleKey: EnvironmentKey { static let defaultValue: CGFloat = 0.52 }
extension EnvironmentValues {
    var k: CGFloat { get { self[ScaleKey.self] } set { self[ScaleKey.self] = newValue } }
    /// The whole screen's size in points, for what keeps clear of the watch's clock (ClockCorner).
    var screen: CGSize { get { self[ScreenKey.self] } set { self[ScreenKey.self] = newValue } }
}
private struct ScreenKey: EnvironmentKey { static let defaultValue = CGSize(width: 198, height: 242) }

enum Weight { case medium, semibold, bold }

/// Barlow Semi Condensed, bundled with the app (SIL Open Font License 1.1, Fonts/BarlowSemiCondensed-OFL.txt).
func barlow(_ size: CGFloat, _ w: Weight, _ k: CGFloat) -> Font {
    let name: String
    switch w {
    case .medium: name = "BarlowSemiCondensed-Medium"
    case .semibold: name = "BarlowSemiCondensed-SemiBold"
    case .bold: name = "BarlowSemiCondensed-Bold"
    }
    return .custom(name, fixedSize: size * k)
}

/// One board: the screen's ground, its colored edge, and its padding, at the watch's scale.
struct Board<Content: View>: View {
    var edge: Color
    var ground: Color = .black
    var ink: Color = .white
    @ViewBuilder var content: () -> Content

    var body: some View {
        GeometryReader { g in
            let k = min(g.size.width / 396, g.size.height / 484)
            ZStack {
                ground
                VStack(spacing: 8 * k) { content() }
                    .padding(.top, 28 * k).padding(.horizontal, 30 * k).padding(.bottom, 24 * k)
                    .foregroundColor(ink)
                ScreenEdge(color: edge, k: k)
            }
            .environment(\.k, k).environment(\.screen, g.size)
        }
        .ignoresSafeArea()
    }
}

/// Keeps a line at the top of a screen clear of the watch's own clock at the top right (brief of 10 Dec, late night):
/// the line takes the width left of the clock (ClockCorner.keepClear), at its left or centred in that width.
struct ClearOfClock: ViewModifier {
    @Environment(\.k) var k
    @Environment(\.screen) var screen
    var center = false
    func body(content: Content) -> some View {
        content.frame(maxWidth: .infinity, alignment: center ? .center : .leading)
            .padding(.trailing, max(0, ClockCorner.keepClear(screen) - 30 * k))
    }
}
extension View {
    func clearOfClock(center: Bool = false) -> some View { modifier(ClearOfClock(center: center)) }
}

/// The colored edge round a screen (the zone, the look). It follows the screen's rounded corners and, where the watch's
/// own clock would touch it, ends in a round tip on each side of the digits (25 Dec; ClockCorner has the measures).
struct ScreenEdge: View {
    var color: Color
    var k: CGFloat
    var body: some View {
        EdgeLine(k: k).stroke(color, style: StrokeStyle(lineWidth: 5 * k, lineCap: .round, lineJoin: .round))
    }
}
struct EdgeLine: Shape {
    var k: CGFloat
    func path(in r: CGRect) -> Path {
        let e = ClockCorner.edge(r.size, radius: 98 * k, width: 5 * k)
        var p = Path()
        p.addLines(e.points)
        if e.closed { p.closeSubpath() }
        return p
    }
}

/// The cue that something lies to the side (25 Dec): a small, dim, still arrowhead at the left edge, the right, or both.
struct SideCues: View {
    var left = false
    var right = false
    var color: Color
    /// On the map, a thin rim of the map's ground, so it reads over a road.
    var rim: Color?
    /// Red night comes out of the red filter darker, so there it is drawn in a lighter grey.
    static func color(red: Bool) -> Color { red ? Color(hex: 0xc4c4c4) : Ink.grey }
    var body: some View {
        GeometryReader { g in
            let k = min(g.size.width / 396, g.size.height / 484)
            let line = Path { p in
                if left { p.addLines(SideCue.points(g.size, k: k, left: true)) }
                if right { p.addLines(SideCue.points(g.size, k: k, left: false)) }
            }
            ZStack {
                if let rim = rim { line.stroke(rim, style: StrokeStyle(lineWidth: (SideCue.line + 4) * k, lineCap: .round, lineJoin: .round)) }
                line.stroke(color, style: StrokeStyle(lineWidth: SideCue.line * k, lineCap: .round, lineJoin: .round))
            }
        }
        .ignoresSafeArea()
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

/// A caption over a number: 19 points, letter-spaced.
struct Caption: View {
    @Environment(\.k) var k
    var text: String
    var color: Color = .white
    // Shrinks a little rather than ever being cut with dots (11 Dec).
    var body: some View { Text(text).font(barlow(19, .semibold, k)).tracking(1.5 * k).foregroundColor(color).lineLimit(1).minimumScaleFactor(0.7) }
}

/// A big number with its unit beside it.
struct BigNumber: View {
    @Environment(\.k) var k
    var text: String
    var unit: String
    var size: CGFloat = 116
    var unitSize: CGFloat = 30
    var weight: Weight = .bold
    var color: Color = .white
    var unitColor: Color?
    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 8 * k) {
            Text(text).font(barlow(size, weight, k)).lineLimit(1).minimumScaleFactor(0.5).foregroundColor(color)
            if !unit.isEmpty { Text(unit).font(barlow(unitSize, .semibold, k)).foregroundColor(unitColor ?? color) }
        }
    }
}

/// A pill button as the boards draw them.
struct Pill: View {
    @Environment(\.k) var k
    var title: String
    var fill: Color
    var ink: Color
    var height: CGFloat = 80
    var size: CGFloat = 32
    var primary = false
    var action: () -> Void
    var body: some View {
        Button(action: action) {
            Text(title).font(barlow(size, .bold, k)).tracking(2 * k).foregroundColor(ink)
                .frame(maxWidth: .infinity).frame(height: height * k)
                .background(Capsule().fill(fill))
        }
        .buttonStyle(.plain)
        .modifier(PrimaryAction(on: primary))
    }
}

/// Double tap (Series 9, Ultra 2 and later, watchOS 11 and later) presses the screen's main button.
struct PrimaryAction: ViewModifier {
    var on: Bool
    func body(content: Content) -> some View {
        #if os(watchOS)
        if #available(watchOS 11.0, *) {
            content.handGestureShortcut(.primaryAction, isEnabled: on)
        } else {
            content
        }
        #else
        content
        #endif
    }
}

/*
 The same drawing serves the watch and the picture of the watch on the phone's Watch page (10 Dec, item 6): these
 helpers are the watch's own on the watch, and do nothing on the phone, where the picture is only looked at.
 */
enum CrownFeel { case low, medium }

extension View {
    /// The Digital Crown turning a value, one step for each click felt on the wrist.
    @ViewBuilder func crownTurns(_ value: Binding<Double>, from: Double, through: Double, feel: CrownFeel, wraps: Bool) -> some View {
        #if os(watchOS)
        self.focusable().digitalCrownRotation(value, from: from, through: through, by: 1, sensitivity: feel == .low ? .low : .medium, isContinuous: wraps, isHapticFeedbackEnabled: true)
        #else
        self
        #endif
    }
    /// A change of a value, with what it was before.
    func whenChanged<V: Equatable>(_ value: V, perform: @escaping (V, V) -> Void) -> some View { modifier(Changed(value: value, perform: perform)) }
}

private struct Changed<V: Equatable>: ViewModifier {
    let value: V
    let perform: (V, V) -> Void
    @State private var old: V?
    func body(content: Content) -> some View {
        content.onAppear { old = value }.onChange(of: value) { new in perform(old ?? new, new); old = new }
    }
}

/// The board's turn arrow, drawn for each kind of turn (the right turn is the board's own; the rest turn or mirror it).
struct TurnArrow: View {
    var kind: String
    var color: Color = Ink.orange
    var body: some View {
        GeometryReader { g in
            let w = g.size.width / 150
            ArrowShape(kind: kind).stroke(color, style: StrokeStyle(lineWidth: 22 * w, lineCap: .round, lineJoin: .round))
        }
        .aspectRatio(150.0 / 130.0, contentMode: .fit)
    }
}

struct ArrowShape: Shape {
    var kind: String
    func path(in r: CGRect) -> Path {
        let s = r.width / 150
        func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: x * s, y: y * s) }
        var path = Path()
        switch kind {
        case "straight":
            path.move(to: p(75, 124)); path.addLine(to: p(75, 18))
            path.move(to: p(41, 50)); path.addLine(to: p(75, 16)); path.addLine(to: p(109, 50))
        case "u-turn":
            path.move(to: p(100, 124)); path.addLine(to: p(100, 60))
            path.addQuadCurve(to: p(50, 60), control: p(75, 10))
            path.addLine(to: p(50, 110))
            path.move(to: p(22, 84)); path.addLine(to: p(50, 112)); path.addLine(to: p(78, 84))
        default:
            // The board's right turn.
            path.move(to: p(40, 124)); path.addLine(to: p(40, 66))
            path.addQuadCurve(to: p(62, 44), control: p(40, 44))
            path.addLine(to: p(112, 44))
            path.move(to: p(92, 14)); path.addLine(to: p(126, 44)); path.addLine(to: p(92, 74))
        }
        var t = CGAffineTransform.identity
        let left = kind.contains("left")
        if left { t = t.translatedBy(x: r.width, y: 0).scaledBy(x: -1, y: 1) }
        if kind.hasPrefix("slight") {
            // A bear left or right: the arrow tilted part way.
            let c = CGPoint(x: r.width / 2, y: r.height / 2)
            t = t.translatedBy(x: c.x, y: c.y).rotated(by: -.pi / 5).translatedBy(x: -c.x, y: -c.y)
        }
        return path.applying(t)
    }
}

enum Words {
    static func clock(_ secs: Double) -> String {
        let s = max(0, Int(secs.rounded(.down)))
        let h = s / 3600, m = (s % 3600) / 60, x = s % 60
        return h > 0 ? String(format: "%d:%02d:%02d", h, m, x) : String(format: "%d:%02d", m, x)
    }
    static func timeOfDay(_ d: Date) -> String {
        let f = DateFormatter()
        f.locale = Locale.current
        f.setLocalizedDateFormatFromTemplate("h:mm")
        return f.string(from: d).replacingOccurrences(of: " AM", with: "").replacingOccurrences(of: " PM", with: "")
    }
    /// Distance ridden: "18.6 mi", "29.9 km".
    static func ridden(_ m: Double, _ imperial: Bool) -> String {
        imperial ? String(format: "%.1f mi", m / 1609.344) : String(format: "%.1f km", m / 1000)
    }
    /// Distance to a turn: "600 ft", "0.4 mi", "300 m", "1.2 km".
    static func toTurn(_ m: Double, _ imperial: Bool) -> String {
        if imperial {
            let ft = m * 3.28084
            if ft < 1000 { return "\(max(50, Int((ft / 50).rounded()) * 50)) ft" }
            return String(format: "%.1f mi", m / 1609.344)
        }
        if m < 1000 { return "\(max(50, Int((m / 50).rounded()) * 50)) m" }
        return String(format: "%.1f km", m / 1000)
    }
    static func speed(_ mps: Double?, _ imperial: Bool) -> String {
        guard let v = mps else { return "–" }
        return String(format: "%.1f", imperial ? v * 2.236936 : v * 3.6)
    }
    /// Distance ridden as a number only: "18.6".
    static func distanceNumber(_ m: Double, _ imperial: Bool) -> String { String(format: "%.1f", imperial ? m / 1609.344 : m / 1000) }
    /// A time of day given as minutes past midnight (the phone's arrival time), in the watch's own style.
    static func minutesOfDay(_ mins: Double) -> String {
        var c = Calendar.current.dateComponents([.year, .month, .day], from: Date())
        c.hour = Int(mins) / 60 % 24; c.minute = Int(mins) % 60
        return timeOfDay(Calendar.current.date(from: c) ?? Date())
    }
    static func whole(_ v: Double?) -> String { v.map { String(Int($0.rounded())) } ?? "–" }
}
