import Foundation

/// What the coming hours mean for a ride.
enum Outlook {
    struct Window: Equatable { var start, end: Date }
    enum Rain: Equatable { case dryFor, rainFor, rainAt(Date), dryAt(Date) }

    /// How unpleasant an hour is to ride in; nil when it should not be ridden at all.
    static func cost(_ h: Hour) -> Double? {
        guard h.day ?? true else { return nil }
        let rain = h.rain ?? 0, wind = h.wind ?? 0, temp = h.temp ?? 60
        if rain >= 50 || wind >= 25 || temp < 32 || temp > 98 || wet(h.code) { return nil }
        let cold = max(0, 58 - temp), hot = max(0, temp - 80)
        return rain + max(0, wind - 6) * 2.5 + cold * 1.6 + hot * 2
    }

    /// The best two daylight hours in a row that have not started yet (the current hour counts until half past).
    static func rideWindow(_ hours: [Hour], now: Date, calendar: Calendar = .current) -> Window? {
        let ahead = hours.filter { $0.date.addingTimeInterval(1800) > now && $0.date < now.addingTimeInterval(30 * 3600) }
        var best: (Double, Window)?
        for (i, first) in ahead.enumerated().dropLast() {
            let second = ahead[i + 1]
            guard abs(second.date.timeIntervalSince(first.date) - 3600) < 60, let a = cost(first), let b = cost(second) else { continue }
            // Today is preferred to tomorrow unless tomorrow is clearly better.
            let later = calendar.isDate(first.date, inSameDayAs: now) ? 0.0 : 12.0
            let total = a + b + later
            if best == nil || total < best!.0 - 0.001 { best = (total, Window(start: first.date, end: second.date.addingTimeInterval(3600))) }
        }
        return best?.1
    }

    /// When rain starts, or when it stops, over the next twelve hours.
    static func rainTiming(_ hours: [Hour], now: Date, rainingNow: Bool) -> Rain? {
        let ahead = hours.filter { $0.date.addingTimeInterval(3600) > now && $0.date < now.addingTimeInterval(12 * 3600) }
        guard ahead.count >= 3 else { return nil }
        func rainy(_ h: Hour) -> Bool { (h.rain ?? 0) >= 50 || wet(h.code) }
        if rainingNow || rainy(ahead[0]) {
            guard let stop = ahead.dropFirst().first(where: { (($0.rain ?? 0) < 30) && !wet($0.code) }) else { return .rainFor }
            return .dryAt(stop.date)
        }
        guard let start = ahead.dropFirst().first(where: rainy) else { return .dryFor }
        return .rainAt(start.date)
    }

    static func wet(_ code: Int?) -> Bool {
        guard let code else { return false }
        return (51...67).contains(code) || (71...77).contains(code) || code >= 80
    }

    /// "3" and "PM".
    static func hour(_ d: Date, _ calendar: Calendar) -> (text: String, half: String) {
        let h = calendar.component(.hour, from: d)
        return (String(h % 12 == 0 ? 12 : h % 12), h < 12 ? "AM" : "PM")
    }
}
