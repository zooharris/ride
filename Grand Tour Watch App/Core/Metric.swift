import Foundation

/// Everything a complication can show. Add a case here and it appears in the editor.
enum Metric: String, CaseIterable, Codable, Identifiable {
    case none, digitalTime, date, stopwatch, timer
    case temperature, feelsLike, wind, gusts, rain, humidity, uv, daylight
    case rideWindow, rainTiming, daylightLeft
    case christmas, newYear
    case heartRate, restingHeartRate, hrv, sleep, rings, steps, activeEnergy
    case weekMiles, todayMiles, nextEvent, moon, battery

    var id: String { rawValue }

    /// What the picker lists. Weekly cycling was retired; its name stays so older saved settings still open.
    static var offered: [Metric] { allCases.filter { $0 != .weekMiles } }

    var title: String {
        switch self {
        case .none: return "Off"
        case .digitalTime: return "Digital time"
        case .date: return "Date"
        case .stopwatch: return "Stopwatch"
        case .timer: return "Timer"
        case .temperature: return "Temperature"
        case .feelsLike: return "Feels like"
        case .wind: return "Wind"
        case .gusts: return "Wind gusts"
        case .rain: return "Chance of rain"
        case .humidity: return "Humidity"
        case .uv: return "UV index"
        case .daylight: return "Sunrise and sunset"
        case .christmas: return "Days to Christmas"
        case .newYear: return "New Year countdown"
        case .rideWindow: return "Best ride window"
        case .rainTiming: return "Rain timing"
        case .daylightLeft: return "Daylight left"
        case .weekMiles: return "Weekly cycling"
        case .todayMiles: return "Today's cycling"
        case .steps: return "Steps"
        case .activeEnergy: return "Active calories"
        case .heartRate: return "Heart rate"
        case .battery: return "Battery"
        case .restingHeartRate: return "Resting heart rate"
        case .hrv: return "HRV"
        case .sleep: return "Last night's sleep"
        case .rings: return "Activity rings"
        case .nextEvent: return "Next event"
        case .moon: return "Moon phase"
        }
    }
}

/// Where a metric comes from. Permission is asked for only when a face needs it.
enum Source { case clock, weather, health, calendar }

extension Metric {
    var source: Source {
        switch self {
        case .none, .digitalTime, .date, .stopwatch, .timer, .moon, .battery, .christmas, .newYear: return .clock
        case .temperature, .feelsLike, .wind, .gusts, .rain, .humidity, .uv, .daylight, .rideWindow, .rainTiming, .daylightLeft: return .weather
        case .nextEvent: return .calendar
        default: return .health
        }
    }
}

/// One hour of the forecast.
struct Hour: Codable, Equatable, Identifiable {
    var date: Date
    var temp: Double?
    var wind: Double?
    var gust: Double?
    var bearing: Double?
    /// Chance of rain, 0 to 100.
    var rain: Double?
    var code: Int?
    var day: Bool?
    var id: Date { date }
}

/// The latest known data. Saved between launches so the face is never blank.
struct Snapshot: Codable, Equatable {
    /// The coming hours, soonest first.
    var hours: [Hour]?
    var weatherDate: Date?
    var temperature: Double?
    var feelsLike: Double?
    var humidity: Double?
    var windSpeed: Double?
    var windGust: Double?
    var windBearing: Double?
    var rainChance: Double?
    var uv: Double?
    var weatherCode: Int?
    var isDay: Bool?
    var sunrise: Date?
    var sunset: Date?

    var healthDate: Date?
    var weekMiles: Double?
    var todayMiles: Double?
    var steps: Double?
    var activeEnergy: Double?
    var heartRate: Double?
    var restingHeartRate: Double?
    var hrv: Double?
    var sleepHours: Double?
    /// Move, exercise and stand, each as a share of its goal.
    var rings: [Double]?
    var battery: Double?

    var eventsDate: Date?
    var eventTitle: String?
    var eventStart: Date?
}

/// A metric turned into something a complication can draw.
struct Reading {
    var value = "--"
    var unit = ""
    var label = ""
    var symbol: String?
    var fraction: Double?
    var bearing: Double?
}

/// The stopwatch and the countdown timer. Saved, so they keep running while the app is away.
struct Timers: Codable, Equatable {
    /// When the stopwatch was last started; nil while it is stopped.
    var stopwatchStart: Date?
    /// Time counted before the last start.
    var stopwatchBanked: Double = 0
    var timerEnd: Date?
    var timerMinutes = 10

    var stopwatchRunning: Bool { stopwatchStart != nil }
    func stopwatch(_ now: Date) -> Double { stopwatchBanked + (stopwatchStart.map { max(now.timeIntervalSince($0), 0) } ?? 0) }
    mutating func toggleStopwatch(_ now: Date) {
        if let start = stopwatchStart { stopwatchBanked += max(now.timeIntervalSince(start), 0); stopwatchStart = nil } else { stopwatchStart = now }
    }
    mutating func resetStopwatch() { stopwatchStart = nil; stopwatchBanked = 0 }

    /// Seconds still to run, or nil when no timer is counting.
    func timerLeft(_ now: Date) -> Double? {
        guard let end = timerEnd, end > now else { return nil }
        return end.timeIntervalSince(now)
    }
    /// It has run out and has not been cleared yet.
    func timerDone(_ now: Date) -> Bool { timerEnd.map { $0 <= now } ?? false }
    /// Something on the face is counting by the second.
    func ticking(_ now: Date) -> Bool { stopwatchRunning || timerLeft(now) != nil }

    /// 0:07, 12:34, 1:02:03. A countdown shows the second it is in, so it reaches 0:00 as it ends.
    static func text(_ seconds: Double, down: Bool = false) -> String {
        let t = Int((down ? seconds.rounded(.up) : seconds.rounded(.down)))
        return t >= 3600 ? String(format: "%d:%02d:%02d", t / 3600, t % 3600 / 60, t % 60) : String(format: "%d:%02d", t / 60, t % 60)
    }
}

struct Goals: Codable, Equatable {
    var weekMiles: Double = 200
    var steps: Double = 10_000
}

extension Metric {
    static let weatherLifetime: TimeInterval = 3 * 3600

    func reading(_ s: Snapshot, goals: Goals, timers: Timers = Timers(), now: Date, calendar: Calendar = .current) -> Reading {
        // Old weather is worse than none, so it blanks out after three hours.
        let fresh = s.weatherDate.map { now.timeIntervalSince($0) < Metric.weatherLifetime } ?? false
        // Totals belong to the day or week in which they were read.
        let sameDay = s.healthDate.map { calendar.isDate($0, inSameDayAs: now) } ?? false
        let sameWeek = s.healthDate.map { $0 >= Metric.weekStart(now, calendar) } ?? false
        func whole(_ v: Double?, _ ok: Bool) -> String { ok ? v.map { String(Int($0.rounded())) } ?? "--" : "--" }
        func miles(_ v: Double?, _ ok: Bool) -> String {
            guard ok, let v else { return "--" }
            return v < 9.95 ? String(format: "%.1f", v) : String(Int(v.rounded()))
        }
        func part(_ v: Double?, of total: Double, _ ok: Bool) -> Double? {
            guard ok, let v, total > 0 else { return nil }
            return min(max(v / total, 0), 1)
        }

        switch self {
        case .none:
            return Reading(value: "")
        case .digitalTime:
            return Reading(value: Metric.clock(now, calendar), label: "TIME")
        case .date:
            let c = calendar.dateComponents([.weekday, .day], from: now)
            let days = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"]
            return Reading(value: String(c.day ?? 1), label: days[((c.weekday ?? 1) - 1) % 7])
        case .stopwatch:
            return Reading(value: Timers.text(timers.stopwatch(now)), label: "STOPWATCH")
        case .timer:
            if timers.timerDone(now) { return Reading(value: "Done", label: "TIMER") }
            return Reading(value: Timers.text(timers.timerLeft(now) ?? Double(timers.timerMinutes * 60), down: true), label: "TIMER",
                           fraction: timers.timerLeft(now).map { $0 / max(Double(timers.timerMinutes * 60), 1) })
        case .temperature:
            return Reading(value: whole(s.temperature, fresh) + "°", unit: "F", label: "TEMP",
                           symbol: fresh ? Metric.symbol(s.weatherCode, day: s.isDay ?? true) : nil)
        case .feelsLike:
            return Reading(value: whole(s.feelsLike, fresh) + "°", unit: "F", label: "FEELS")
        case .wind:
            return Reading(value: whole(s.windSpeed, fresh), unit: "MPH",
                           label: fresh ? Metric.compass(s.windBearing) : "WIND",
                           bearing: fresh ? s.windBearing : nil)
        case .gusts:
            return Reading(value: whole(s.windGust, fresh), unit: "MPH", label: "GUST")
        case .rain:
            return Reading(value: whole(s.rainChance, fresh) + "%", label: "RAIN", fraction: part(s.rainChance, of: 100, fresh))
        case .humidity:
            return Reading(value: whole(s.humidity, fresh) + "%", label: "HUMID", fraction: part(s.humidity, of: 100, fresh))
        case .uv:
            return Reading(value: whole(s.uv, fresh), label: "UV", fraction: part(s.uv, of: 11, fresh))
        case .daylight:
            guard let rise = s.sunrise, let set = s.sunset, calendar.isDate(set, inSameDayAs: now) else {
                return Reading(label: "SUN")
            }
            let next = now < rise ? rise : set
            return Reading(value: Metric.clock(next, calendar), label: now < rise ? "SUNRISE" : "SUNSET",
                           fraction: part(now.timeIntervalSince(rise), of: set.timeIntervalSince(rise), true))
        case .christmas:
            let days = Holiday.daysToChristmas(now, calendar)
            return days == 0 ? Reading(value: "Merry", label: "CHRISTMAS") : Reading(value: String(days), unit: days == 1 ? "DAY" : "DAYS", label: "CHRISTMAS")
        case .newYear:
            if calendar.component(.month, from: now) == 1, calendar.component(.day, from: now) == 1 { return Reading(value: "Happy", label: "NEW YEAR") }
            let m = Int(Holiday.newYear(after: now, calendar).timeIntervalSince(now) / 60)
            return Reading(value: m >= 1440 ? "\(m / 1440)d \(m % 1440 / 60)h" : String(format: "%d:%02d", m / 60, m % 60), label: "NEW YEAR")
        case .rideWindow:
            guard fresh, let w = Outlook.rideWindow(s.hours ?? [], now: now, calendar: calendar) else { return Reading(value: fresh ? "None" : "--", label: "RIDE") }
            let a = Outlook.hour(w.start, calendar), b = Outlook.hour(w.end, calendar)
            return Reading(value: a.text + "–" + b.text, unit: b.half, label: calendar.isDate(w.start, inSameDayAs: now) ? "RIDE" : "RIDE TMRW")
        case .rainTiming:
            guard fresh, let t = Outlook.rainTiming(s.hours ?? [], now: now, rainingNow: Outlook.wet(s.weatherCode)) else { return Reading(label: "RAIN") }
            switch t {
            case .dryFor: return Reading(value: "Dry", label: "12 HRS")
            case .rainFor: return Reading(value: "Rain", label: "12 HRS")
            case .rainAt(let d): let h = Outlook.hour(d, calendar); return Reading(value: h.text, unit: h.half, label: "RAIN AT")
            case .dryAt(let d): let h = Outlook.hour(d, calendar); return Reading(value: h.text, unit: h.half, label: "DRY AT")
            }
        case .daylightLeft:
            guard let rise = s.sunrise, let set = s.sunset, calendar.isDate(set, inSameDayAs: now) else { return Reading(label: "LIGHT") }
            if now >= set { return Reading(value: "Dark", label: "LIGHT", fraction: 0) }
            let before = now < rise
            let m = Int(((before ? rise : set).timeIntervalSince(now) / 60).rounded())
            return Reading(value: String(format: "%d:%02d", m / 60, m % 60), label: before ? "TO DAWN" : "LIGHT",
                           fraction: before ? 0 : part(set.timeIntervalSince(now), of: set.timeIntervalSince(rise), true))
        case .weekMiles:
            return Reading(value: miles(s.weekMiles, sameWeek), unit: "MI", label: "WEEK", fraction: part(s.weekMiles, of: goals.weekMiles, sameWeek))
        case .todayMiles:
            return Reading(value: miles(s.todayMiles, sameDay), unit: "MI", label: "TODAY")
        case .steps:
            var text = whole(s.steps, sameDay)
            if sameDay, let n = s.steps, n >= 1000 { text = String(format: "%.1fk", n / 1000) }
            return Reading(value: text, label: "STEPS", fraction: part(s.steps, of: goals.steps, sameDay))
        case .activeEnergy:
            return Reading(value: whole(s.activeEnergy, sameDay), unit: "CAL", label: "ACTIVE")
        case .heartRate:
            return Reading(value: whole(s.heartRate, sameDay), unit: "BPM", label: "HEART")
        case .restingHeartRate:
            return Reading(value: whole(s.restingHeartRate, sameDay), unit: "BPM", label: "REST")
        case .hrv:
            return Reading(value: whole(s.hrv, sameDay), unit: "MS", label: "HRV")
        case .sleep:
            guard sameDay, let h = s.sleepHours else { return Reading(label: "SLEEP") }
            let m = Int((h * 60).rounded())
            return Reading(value: String(format: "%d:%02d", m / 60, m % 60), unit: "HRS", label: "SLEEP")
        case .rings:
            let move = sameDay ? s.rings?.first : nil
            return Reading(value: whole(move.map { $0 * 100 }, true) + "%", label: "MOVE", fraction: part(move, of: 1, true))
        case .nextEvent:
            guard let read = s.eventsDate, now.timeIntervalSince(read) < Metric.weatherLifetime else { return Reading(label: "NEXT") }
            guard let start = s.eventStart, start > now else { return Reading(value: "Clear", label: "NEXT") }
            return Reading(value: Metric.clock(start, calendar), label: String((s.eventTitle ?? "NEXT").uppercased().prefix(12)))
        case .moon:
            let age = Metric.moonAge(now)
            let lit = (1 - cos(age * 2 * .pi)) / 2
            return Reading(value: String(Int((lit * 100).rounded())) + "%", label: "MOON",
                           symbol: "moon\(Int((age * 8).rounded()) % 8)")
        case .battery:
            return Reading(value: whole(s.battery.map { $0 * 100 }, true) + "%", label: "BATT", fraction: s.battery)
        }
    }

    /// Weeks start on Monday, as cycling platforms count them.
    static func weekStart(_ now: Date, _ calendar: Calendar) -> Date {
        var c = calendar
        c.firstWeekday = 2
        return c.dateInterval(of: .weekOfYear, for: now)?.start ?? c.startOfDay(for: now)
    }

    /// 0 is new, 0.5 is full.
    static func moonAge(_ d: Date) -> Double {
        let newMoon = 947_182_440.0 // 6 January 2000, 18:14 UTC
        let turns = (d.timeIntervalSince1970 - newMoon) / (29.530588853 * 86_400)
        return turns - turns.rounded(.down)
    }

    /// Hours covered by a set of spans, counting overlaps once (two trackers, one night).
    static func hoursCovered(_ spans: [DateInterval]) -> Double {
        var total = 0.0, end = Date.distantPast
        for s in spans.sorted(by: { $0.start < $1.start }) where s.end > end {
            total += s.end.timeIntervalSince(max(s.start, end))
            end = s.end
        }
        return total / 3600
    }

    static func clock(_ d: Date, _ calendar: Calendar) -> String {
        let c = calendar.dateComponents([.hour, .minute], from: d)
        let h = (c.hour ?? 0) % 12
        return String(format: "%d:%02d", h == 0 ? 12 : h, c.minute ?? 0)
    }

    static func compass(_ degrees: Double?) -> String {
        guard let degrees else { return "--" }
        let names = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"]
        let turn = (degrees.truncatingRemainder(dividingBy: 360) + 360).truncatingRemainder(dividingBy: 360)
        return names[Int((turn / 45).rounded()) % 8]
    }

    static func symbol(_ code: Int?, day: Bool) -> String? {
        guard let code else { return nil }
        switch code {
        case 0: return day ? "sun" : "moon"
        case 1, 2: return day ? "cloudsun" : "cloudmoon"
        case 3: return "cloud"
        case 45, 48: return "fog"
        case 51...57: return "drizzle"
        case 61...67, 80...82: return "rain"
        case 71...77, 85, 86: return "snow"
        case 95...: return "storm"
        default: return "cloud"
        }
    }
}
