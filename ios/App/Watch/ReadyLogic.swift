import Foundation

/*
 Ready's rules (brief of 11 Dec, "the watch as the control"), kept apart from the drawing so they can be tested on their
 own (ios/App/WatchTests/main.swift, run on the build machine): when the splash plays, the one state line, and how a
 card's name shortens.
 */
enum ReadyLogic {
    /// The splash plays when Cockpit is opened with no ride on, unless it played in the last 30 minutes; never when a
    /// ride is on. It stays fully visible for splashS (14 Dec: 4 seconds), counted from the moment it is actually on the
    /// screen; if it never appears, Ready follows anyway after splashFallbackS.
    static let splashGapS: TimeInterval = 30 * 60
    static let splashS: TimeInterval = 4
    static let splashFallbackS: TimeInterval = 10
    static func shouldSplash(now: Date, last: Date?, riding: Bool) -> Bool {
        guard !riding else { return false }
        guard let last = last else { return true }
        return now.timeIntervalSince(last) >= splashGapS
    }

    /// Always exactly one of three: Cockpit on the iPhone is talking to the watch; the iPhone is reached but Cockpit is
    /// not open on it; the iPhone is not reached at all. Start is dimmed in the last two.
    enum Link: Equatable { case withIPhone, openCockpit, outOfReach }
    static func link(framesFresh: Bool, reachable: Bool) -> Link {
        framesFresh ? .withIPhone : reachable ? .openCockpit : .outOfReach
    }
    static func words(_ l: Link) -> String {
        switch l {
        case .withIPhone: return "With iPhone"
        case .openCockpit: return "Open Cockpit on your iPhone"
        case .outOfReach: return "iPhone out of reach"
        }
    }
    static func startEnabled(_ l: Link) -> Bool { l == .withIPhone }

    /// A name, then shorter forms by rule, so the first that fits is shown and nothing is ever cut with dots: in full;
    /// up to a " · ", " (", ", " or " - "; its first three words; its first two.
    static func names(_ n: String) -> [String] {
        var out = [n]
        for cut in [" · ", " (", ", ", " - ", " – "] { if let r = n.range(of: cut) { out.append(String(n[..<r.lowerBound])) } }
        let words = n.split(separator: " ")
        if words.count > 3 { out.append(words.prefix(3).joined(separator: " ")) }
        if words.count > 2 { out.append(words.prefix(2).joined(separator: " ")) }
        var seen = Set<String>()
        return out.filter { !$0.isEmpty && seen.insert($0).inserted }
    }

    /// The caption for a kind of card.
    static func caption(_ kind: String) -> String {
        switch kind {
        case "loaded": return "LOADED ON IPHONE"
        case "today": return "TODAY"
        case "route": return "ROUTE"
        case "free": return "FREE RIDE"
        default: return "WORKOUT"
        }
    }
}
