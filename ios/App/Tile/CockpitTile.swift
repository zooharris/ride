import WidgetKit
import SwiftUI

/*
 Antogo Cockpit's watch-face tile (board 17). Before a ride: the Antogo mark and the workout loaded for today with its
 length (today's calendar workout not yet loaded shows as on Ready; nothing at all: "Ready to ride"). During a ride:
 ride time, counting on by itself, and distance. A tap opens Cockpit on the watch.

 Offered in the four sizes Apple's watch faces take: rectangular, circular, corner and inline. Text is never clipped:
 each place tries the full words, then shorter ones by a fixed rule, and shows the first that fits (WordSteps).
 */

@main
struct CockpitTileBundle: WidgetBundle {
    var body: some Widget { CockpitTile() }
}

struct CockpitTile: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: TileState.kind, provider: Provider()) { entry in
            TileView(entry: entry).containerBackground(.black, for: .widget)
        }
        .configurationDisplayName("Antogo Cockpit")
        .description("Today's workout before a ride; ride time and distance during one.")
        .supportedFamilies([.accessoryRectangular, .accessoryCircular, .accessoryCorner, .accessoryInline])
    }
}

struct Entry: TimelineEntry {
    let date: Date
    let state: TileState?
}

struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> Entry {
        Entry(date: Date(), state: TileState(riding: false, paused: false, rideSecs: 0, at: Date(), dist: 0, imperial: true, name: "Sweet spot 3 × 12", mins: 75, notLoaded: false))
    }
    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
        completion(context.isPreview ? placeholder(in: context) : Entry(date: Date(), state: TileState.read()))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        let s = TileState.read()
        // The watch app asks for a fresh tile when anything changes; this is only a fallback.
        let next = Date().addingTimeInterval(s?.riding == true ? 5 * 60 : 30 * 60)
        completion(Timeline(entries: [Entry(date: Date(), state: s)], policy: .after(next)))
    }
}

/// The words for each place, longest first; the first that fits is shown, so nothing is ever cut off.
struct WordSteps: View {
    var steps: [String]
    var font: Font
    var body: some View {
        ViewThatFits(in: .horizontal) {
            ForEach(Array(steps.enumerated()), id: \.offset) { _, s in Text(s).font(font).lineLimit(1).fixedSize(horizontal: true, vertical: false) }
        }
    }
}

enum Words {
    /// A workout's name, shortened by rule: in full; up to a " · ", "(" or ","; its first two words; then "Workout".
    static func names(_ n: String) -> [String] {
        var out = [n]
        for cut in [" · ", " (", ","] { if let r = n.range(of: cut) { out.append(String(n[..<r.lowerBound])) } }
        let words = n.split(separator: " ")
        if words.count > 2 { out.append(words.prefix(2).joined(separator: " ")) }
        out.append("Workout")
        var seen = Set<String>()
        return out.filter { seen.insert($0).inserted }
    }
    /// A length: "1 h 15 min", then "1 h 15", then "75 min".
    static func lengths(_ mins: Double) -> [String] {
        let h = Int(mins) / 60, m = Int(mins) % 60
        return h > 0 ? ["\(h) h \(m) min", "\(h) h \(String(format: "%02d", m))", "\(Int(mins)) min"] : ["\(m) min"]
    }
    static func distance(_ metres: Double, _ imperial: Bool) -> String {
        imperial ? String(format: "%.1f mi", metres / 1609.344) : String(format: "%.1f km", metres / 1000)
    }
    static func clock(_ secs: Double) -> String {
        let s = max(0, Int(secs)), h = s / 3600, m = (s % 3600) / 60, x = s % 60
        return h > 0 ? String(format: "%d:%02d:%02d", h, m, x) : String(format: "%d:%02d", m, x)
    }
}

private func barlow(_ size: CGFloat, bold: Bool = true) -> Font { .custom(bold ? "BarlowSemiCondensed-Bold" : "BarlowSemiCondensed-SemiBold", size: size) }
private let orange = Color(red: 1, green: 0.478, blue: 0.102)
private let soft = Color(red: 0.788, green: 0.82, blue: 0.859)

/// The Antogo mark. On a face that shows full color, the mark in its own colors; on a tinted or one-color face, a
/// single-color mark that takes the face's tint. Both are stored small (64 by 33 dots): an image much bigger than the
/// place it fills can be left out of a watch-face tile altogether.
struct TileMark: View {
    @Environment(\.widgetRenderingMode) var mode
    var body: some View {
        if mode == .fullColor {
            Image("Mark").resizable().scaledToFit()
        } else {
            Image("MarkMono").renderingMode(.template).resizable().scaledToFit().widgetAccentable()
        }
    }
}

/// Ride time: counting on by itself while riding, still while paused.
struct RideClock: View {
    var s: TileState
    var font: Font
    var body: some View {
        if s.paused { Text(Words.clock(s.rideSecs)).font(font) }
        else { Text(timerInterval: s.rideStart...Date.distantFuture, countsDown: false).font(font).monospacedDigit() }
    }
}

struct TileView: View {
    @Environment(\.widgetFamily) var family
    var entry: Entry

    var body: some View {
        let s = entry.state
        switch family {
        case .accessoryRectangular: rectangular(s)
        case .accessoryCircular: circular(s)
        case .accessoryCorner: corner(s)
        default: inline(s)
        }
    }

    /// Board 17: the mark, then COCKPIT · TODAY (or RIDING), the workout or the ride time, and its length or distance.
    private func rectangular(_ s: TileState?) -> some View {
        HStack(spacing: 7) {
            TileMark().frame(width: 30)
            VStack(alignment: .leading, spacing: 1) {
                if let s = s, s.riding {
                    WordSteps(steps: [s.paused ? "COCKPIT · PAUSED" : "COCKPIT · RIDING", s.paused ? "PAUSED" : "RIDING"], font: barlow(13, bold: false)).foregroundColor(orange)
                    RideClock(s: s, font: barlow(22))
                    Text(Words.distance(s.dist, s.imperial)).font(barlow(15, bold: false)).foregroundColor(soft)
                } else if let s = s, let name = s.name {
                    WordSteps(steps: s.notLoaded ? ["COCKPIT · TODAY · NOT LOADED", "TODAY · NOT LOADED", "NOT LOADED"] : ["COCKPIT · TODAY", "TODAY"], font: barlow(13, bold: false)).foregroundColor(orange)
                    WordSteps(steps: Words.names(name), font: barlow(20))
                    if let mins = s.mins { WordSteps(steps: Words.lengths(mins), font: barlow(15, bold: false)).foregroundColor(soft) }
                } else {
                    WordSteps(steps: ["COCKPIT"], font: barlow(13, bold: false)).foregroundColor(orange)
                    WordSteps(steps: ["Ready to ride", "Ready"], font: barlow(20))
                }
            }
            Spacer(minLength: 0)
        }
    }

    /// The mark, with the ride time or the workout's length beneath it.
    private func circular(_ s: TileState?) -> some View {
        ZStack {
            AccessoryWidgetBackground()
            VStack(spacing: 0) {
                TileMark().frame(width: 26)
                if let s = s, s.riding {
                    if s.paused { WordSteps(steps: [Words.clock(s.rideSecs), "Paused"], font: barlow(12)) }
                    else { Text(timerInterval: s.rideStart...Date.distantFuture, countsDown: false).font(barlow(12)).monospacedDigit().multilineTextAlignment(.center) }
                } else if let mins = s?.mins, s?.name != nil {
                    WordSteps(steps: ["\(Int(mins)) min", "\(Int(mins))m"], font: barlow(12))
                } else {
                    WordSteps(steps: ["Ride", ""], font: barlow(12))
                }
            }
        }
    }

    /// The mark in the corner, with a short label along the edge.
    private func corner(_ s: TileState?) -> some View {
        TileMark().padding(4)
            .widgetLabel {
                if let s = s, s.riding { Text(Words.distance(s.dist, s.imperial)) }
                else if let s = s, let name = s.name { Text(Words.names(name).last(where: { $0.count <= 14 }) ?? "Workout") }
                else { Text("Ready to ride") }
            }
    }

    /// One line of text, shortened by rule to fit the face.
    @ViewBuilder private func inline(_ s: TileState?) -> some View {
        if let s = s, s.riding {
            if s.paused { Text("Paused · \(Words.clock(s.rideSecs)) · \(Words.distance(s.dist, s.imperial))") }
            else { Text(timerInterval: s.rideStart...Date.distantFuture, countsDown: false) + Text(" · \(Words.distance(s.dist, s.imperial))") }
        } else if let s = s, let name = s.name {
            let len = s.mins.map { Words.lengths($0).last ?? "" } ?? ""
            ViewThatFits(in: .horizontal) {
                ForEach(Array(Words.names(name).enumerated()), id: \.offset) { _, n in Text(len.isEmpty ? n : "\(n) · \(len)").lineLimit(1).fixedSize() }
                Text("Cockpit · \(len)").lineLimit(1).fixedSize()
            }
        } else {
            ViewThatFits(in: .horizontal) { Text("Cockpit · Ready to ride").fixedSize(); Text("Ready to ride").fixedSize() }
        }
    }
}
