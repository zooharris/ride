import Foundation

/// Dates the holiday faces count down to. Each rolls on to next year once it has passed.
enum Holiday {
    /// Whole days until the next 25 December; zero on the day itself.
    static func daysToChristmas(_ now: Date, _ calendar: Calendar) -> Int {
        let today = calendar.startOfDay(for: now), year = calendar.component(.year, from: now)
        var day = calendar.date(from: DateComponents(year: year, month: 12, day: 25)) ?? today
        if day < today { day = calendar.date(from: DateComponents(year: year + 1, month: 12, day: 25)) ?? today }
        return calendar.dateComponents([.day], from: today, to: day).day ?? 0
    }

    /// The next midnight that starts a year.
    static func newYear(after now: Date, _ calendar: Calendar) -> Date {
        calendar.date(from: DateComponents(year: calendar.component(.year, from: now) + 1, month: 1, day: 1)) ?? now
    }

    /// Seconds since the year turned, while the celebration lasts; nil the rest of the year.
    static func sinceMidnight(_ now: Date, _ calendar: Calendar) -> Double? {
        let c = calendar.dateComponents([.month, .day, .hour, .minute, .second, .nanosecond], from: now)
        guard c.month == 1, c.day == 1, c.hour == 0, (c.minute ?? 9) < 2 else { return nil }
        return Double((c.minute ?? 0) * 60 + (c.second ?? 0)) + Double(c.nanosecond ?? 0) / 1e9
    }
}
