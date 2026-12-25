import SwiftUI
import WidgetKit

/// Round Grand Tour dials for Apple's X-Large face. Tapping one opens the app.
@main
struct GrandTourWidgets: WidgetBundle {
    var body: some Widget {
        CurrentFaceWidget()
        NightWidget()
        TouringWidget()
        ClassicWidget()
        HorizonWidget()
    }
}

/// Whatever face and color were last chosen in the app.
struct CurrentFaceWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "GrandTour.current", provider: MinuteProvider()) { entry in
            DialView(kind: .current, date: entry.date, look: entry.look)
                .containerBackground(Color.black, for: .widget)
                .widgetURL(URL(string: "grandtour://open"))
        }
        .configurationDisplayName("Grand Tour")
        .description("Follows the face and color you last chose in the app.")
        .supportedFamilies([.accessoryCircular])
        .contentMarginsDisabled()
    }
}

/// The face and color the app last showed, left where the complication can read them.
struct Look {
    var face = "touring"
    var color = "black"

    static let group = "group.cycling.antogo.grandtour"
    static func saved() -> Look {
        guard let shared = UserDefaults(suiteName: group), let face = shared.string(forKey: "face") else { return Look() }
        return Look(face: face, color: shared.string(forKey: "color") ?? "black")
    }
}

struct NightWidget: Widget {
    var body: some WidgetConfiguration {
        dial(.night, "Grand Tour Night", "A dark dial with the time and date.")
    }
}
struct TouringWidget: Widget {
    var body: some WidgetConfiguration {
        dial(.touring, "Touring Dial", "The black dial with hands.")
    }
}
struct ClassicWidget: Widget {
    var body: some WidgetConfiguration {
        dial(.classic, "Classic Dial", "The silver dial with blue hands.")
    }
}
struct HorizonWidget: Widget {
    var body: some WidgetConfiguration {
        dial(.horizon, "Horizon Dial", "The midnight blue dial with hands.")
    }
}

enum DialKind: String { case night, touring, classic, horizon, current }

@MainActor
private func dial(_ kind: DialKind, _ name: String, _ about: String) -> some WidgetConfiguration {
    StaticConfiguration(kind: "GrandTour." + kind.rawValue, provider: MinuteProvider()) { entry in
        DialView(kind: kind, date: entry.date)
            .containerBackground(Color.black, for: .widget)
            .widgetURL(URL(string: "grandtour://" + kind.rawValue))
    }
    .configurationDisplayName(name)
    .description(about)
    .supportedFamilies([.accessoryCircular])
    .contentMarginsDisabled()
}

struct MinuteEntry: TimelineEntry {
    let date: Date
    var look = Look()
}

/// Hands over an hour of entries at a time, one a minute. The watch shows each on schedule
/// without waking us; twenty-four refills a day is well inside Apple's allowance.
struct MinuteProvider: TimelineProvider {
    func placeholder(in context: Context) -> MinuteEntry { MinuteEntry(date: MinuteProvider.sample) }

    func getSnapshot(in context: Context, completion: @escaping (MinuteEntry) -> Void) {
        completion(MinuteEntry(date: context.isPreview ? MinuteProvider.sample : Date(), look: Look.saved()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<MinuteEntry>) -> Void) {
        let start = Calendar.current.dateInterval(of: .minute, for: Date())?.start ?? Date()
        let look = Look.saved()
        let entries = (0..<60).map { MinuteEntry(date: start.addingTimeInterval(Double($0) * 60), look: look) }
        completion(Timeline(entries: entries, policy: .atEnd))
    }

    /// Eight minutes past ten, for the gallery.
    static var sample: Date {
        Calendar.current.date(bySettingHour: 10, minute: 8, second: 0, of: Date()) ?? Date()
    }
}

/// Drawn in a space 200 across, scaled to whatever circle the face provides.
struct DialView: View {
    let kind: DialKind
    let date: Date
    var look = Look()
    @Environment(\.isLuminanceReduced) private var dimmed

    var body: some View {
        GeometryReader { geo in
            let k = min(geo.size.width, geo.size.height) / 200
            ZStack {
                face(200 * k)
                if kind == .night {
                    digits(k)
                } else {
                    hands(k)
                }
            }
            .frame(width: geo.size.width, height: geo.size.height)
        }
        .unredacted()
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(date, style: .time))
    }

    /// Apple refuses any picture much larger than a small complication (about 100 pixels square) and then shows only a
    /// grey stand-in. So the dial is laid out as nine small tiles, each overlapping its neighbours by a pixel.
    private func face(_ side: CGFloat) -> some View {
        let cell = side / 3
        let tile = cell * 98 / 96
        let name = kind == .current
            ? "mini-\(look.face)-\(dimmed ? "dim" : look.color)"
            : "round-\(kind.rawValue)\(dimmed ? "-dim" : "")"
        return ZStack {
            ForEach(0..<9, id: \.self) { i in
                art("\(name)-\(i / 3)\(i % 3)")
                    .frame(width: tile, height: tile)
                    .offset(x: CGFloat(i % 3 - 1) * cell, y: CGFloat(i / 3 - 1) * cell)
            }
        }
        .frame(width: side, height: side)
        .clipShape(Circle())
    }

    /// On a tinted face the art turns to greys, which suits metal; otherwise it keeps its colours.
    /// (watchOS ignores .fullColor here and would flatten the image to one colour without this.)
    private func art(_ name: String) -> some View {
        Image(name)
            .resizable()
            .interpolation(.high)
            .widgetAccentedRenderingMode(.desaturated)
    }

    // MARK: Night

    private func digits(_ k: CGFloat) -> some View {
        let c = Calendar.current.dateComponents([.hour, .minute, .weekday, .day], from: date)
        let h = (c.hour ?? 0) % 12
        let days = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"]
        let time = String(format: "%d:%02d", h == 0 ? 12 : h, c.minute ?? 0)
        let day = days[((c.weekday ?? 1) - 1) % 7] + " " + String(c.day ?? 1)
        let ink = dimmed ? Color(red: 0.70, green: 0.70, blue: 0.69) : Color(red: 0.98, green: 0.97, blue: 0.95)
        return VStack(spacing: -4 * k) {
            Text(verbatim: time).font(.custom("GrandTourSerif-Light", fixedSize: 57 * k)).foregroundStyle(ink)
            Text(verbatim: day).font(.custom("GrandTourSerif-Regular", fixedSize: 16 * k)).foregroundStyle(ink.opacity(0.8))
        }
        .lineLimit(1)
        .minimumScaleFactor(0.7)
    }

    // MARK: Hands

    private func hands(_ k: CGFloat) -> some View {
        let c = Calendar.current.dateComponents([.hour, .minute], from: date)
        let minute = Double(c.minute ?? 0)
        let hour = Double((c.hour ?? 0) % 12) + minute / 60
        let holiday = look.face == "christmas" || look.face == "newyear"
        let tone: String = kind == .current
            ? (dimmed ? "silver" : look.color == "silver" ? "navy" : holiday ? "gold" : "silver")
            : (kind == .classic && !dimmed ? "navy" : "silver")
        let s = 0.84 * k
        return ZStack {
            hand("hour", 66, hour * 30, tone, s, drop: 2.6)
            hand("minute", 95, minute * 6, tone, s, drop: 3.4)
            art("hub-" + tone).frame(width: 20 * s, height: 20 * s)
        }
        .opacity(dimmed ? 0.75 : 1)
    }

    @ViewBuilder
    private func hand(_ name: String, _ reach: CGFloat, _ angle: Double, _ tone: String, _ s: CGFloat, drop: CGFloat) -> some View {
        let r = angle * .pi / 180
        let facing: Double = 0.2 * cos(r) + 0.98 * sin(r)
        let raw: Double = min(max(0.5 - 0.5 * facing, 0.0), 1.0)
        let lit: Double = raw * raw * (3.0 - 2.0 * raw)
        if !dimmed {
            piece(name + "-shadow", reach, angle, s).offset(x: drop * 0.62 * s, y: drop * s)
        }
        piece("\(name)-\(tone)-a", reach, angle, s)
        piece("\(name)-\(tone)-b", reach, angle, s).opacity(lit)
    }

    /// The hand's art has its pivot six units above the bottom edge.
    private func piece(_ name: String, _ reach: CGFloat, _ angle: Double, _ s: CGFloat) -> some View {
        art(name)
            .frame(width: 16 * s, height: (reach + 12) * s)
            .rotationEffect(.degrees(angle), anchor: UnitPoint(x: 0.5, y: (reach + 6) / (reach + 12)))
            .offset(y: -reach / 2 * s)
    }
}
