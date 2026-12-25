import SwiftUI

/// The next twelve hours, opened by tapping a weather complication.
struct ForecastView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        let now = Date()
        let hours = Self.coming(model.snapshot, now)
        let window = Outlook.rideWindow(model.snapshot.hours ?? [], now: now)
        List {
            if hours.isEmpty {
                Text("No forecast yet. It fills in the next time the weather updates.")
                    .font(.footnote)
            } else {
                Section {
                    Label(Self.rideText(window, now), systemImage: "bicycle")
                    Label(Self.rainText(model.snapshot, now), systemImage: "cloud.rain")
                    Label(Self.lightText(model.snapshot, now), systemImage: "sunset")
                }
                .font(.footnote)
                Section("Next 12 hours") {
                    ForEach(hours) { hour in
                        HourRow(hour: hour, best: Self.inside(window, hour))
                    }
                }
            }
        }
        .navigationTitle("Forecast")
    }

    static func coming(_ s: Snapshot, _ now: Date) -> [Hour] {
        guard let read = s.weatherDate, now.timeIntervalSince(read) < Metric.weatherLifetime else { return [] }
        let ahead = (s.hours ?? []).filter { $0.date.addingTimeInterval(3600) > now }
        return Array(ahead.prefix(12))
    }

    static func inside(_ window: Outlook.Window?, _ hour: Hour) -> Bool {
        guard let window else { return false }
        return hour.date >= window.start && hour.date < window.end
    }

    static func rideText(_ window: Outlook.Window?, _ now: Date) -> String {
        guard let window else { return "No good ride window" }
        let a = Outlook.hour(window.start, .current), b = Outlook.hour(window.end, .current)
        let day = Calendar.current.isDate(window.start, inSameDayAs: now) ? "" : " tomorrow"
        return "Best ride \(a.text)–\(b.text) \(b.half)\(day)"
    }

    static func rainText(_ s: Snapshot, _ now: Date) -> String {
        guard let timing = Outlook.rainTiming(s.hours ?? [], now: now, rainingNow: Outlook.wet(s.weatherCode)) else { return "Rain: no forecast" }
        switch timing {
        case .dryFor: return "Dry for 12 hours"
        case .rainFor: return "Rain for 12 hours"
        case .rainAt(let d): let h = Outlook.hour(d, .current); return "Rain around \(h.text) \(h.half)"
        case .dryAt(let d): let h = Outlook.hour(d, .current); return "Dry around \(h.text) \(h.half)"
        }
    }

    static func lightText(_ s: Snapshot, _ now: Date) -> String {
        let r = Metric.daylightLeft.reading(s, goals: Goals(), now: now)
        if r.value == "--" { return "Daylight: no forecast" }
        if r.value == "Dark" { return "The sun has set" }
        return r.label == "TO DAWN" ? "Sunrise in \(r.value)" : "Daylight left \(r.value)"
    }
}

struct HourRow: View {
    let hour: Hour
    let best: Bool

    var body: some View {
        let h = Outlook.hour(hour.date, .current)
        HStack(spacing: 6) {
            Text(h.text + (h.half == "AM" ? "a" : "p"))
                .frame(width: 34, alignment: .leading)
            Image(systemName: Self.picture(hour))
                .symbolRenderingMode(.multicolor)
                .frame(width: 24)
            Text(hour.temp.map { String(Int($0.rounded())) + "°" } ?? "--")
            Spacer(minLength: 2)
            VStack(alignment: .trailing, spacing: 0) {
                Text(Metric.compass(hour.bearing) + " " + (hour.wind.map { String(Int($0.rounded())) } ?? "--"))
                Text((hour.rain.map { String(Int($0.rounded())) } ?? "--") + "%")
                    .foregroundStyle(.blue)
            }
            .font(.system(size: 13))
        }
        .font(.system(size: 16))
        .monospacedDigit()
        .listRowBackground(best ? Color.green.opacity(0.32) : nil)
        .accessibilityElement(children: .combine)
    }

    static func picture(_ hour: Hour) -> String {
        switch Metric.symbol(hour.code, day: hour.day ?? true) ?? "cloud" {
        case "sun": return "sun.max.fill"
        case "moon": return "moon.fill"
        case "cloudsun": return "cloud.sun.fill"
        case "cloudmoon": return "cloud.moon.fill"
        case "fog": return "cloud.fog.fill"
        case "drizzle": return "cloud.drizzle.fill"
        case "rain": return "cloud.rain.fill"
        case "snow": return "cloud.snow.fill"
        case "storm": return "cloud.bolt.rain.fill"
        default: return "cloud.fill"
        }
    }
}
