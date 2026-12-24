import Foundation

/// When the watch taps the wrist, like a striking clock.
enum Chime: String, CaseIterable, Identifiable {
    case off, hours, halves
    var id: String { rawValue }
    var title: String {
        switch self {
        case .off: return "Off"
        case .hours: return "On the hour"
        case .halves: return "Hour and half hour"
        }
    }

    /// Two taps at two o'clock, twelve at noon and midnight, and one on any half hour.
    static func taps(hour: Int, minute: Int) -> Int {
        guard minute < 15 || minute >= 45 else { return 1 }
        let h = (minute >= 45 ? hour + 1 : hour) % 12
        return h == 0 ? 12 : h
    }

    /// The times of day to chime, from the first hour through the last.
    func times(from first: Int, through last: Int) -> [DateComponents] {
        guard self != .off else { return [] }
        let hours = first <= last ? Array(first...last) : Array(first...23) + Array(0...last)
        var all: [DateComponents] = []
        for h in hours {
            all.append(DateComponents(hour: h, minute: 0))
            if self == .halves, h != last { all.append(DateComponents(hour: h, minute: 30)) }
        }
        return all
    }
}
