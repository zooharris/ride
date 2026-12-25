#if os(watchOS)
import WatchKit
#endif

/// The wrist taps (brief of 10 Dec), one table so each can be tuned after a ride.
enum Tap: CaseIterable { case stepChange, turnAhead, turnNow, carBehind, offRoute, paused, resumed, phonePage }

#if os(watchOS)
enum Haptics {
    /// Each tap: what plays, and when (seconds after the first).
    static let table: [Tap: [(WKHapticType, Double)]] = [
        // A workout step changes: two quick taps.
        .stepChange: [(.click, 0), (.click, 0.18)],
        // A turn ahead: one long tap; and a second at the turn.
        .turnAhead: [(.notification, 0)],
        .turnNow: [(.notification, 0)],
        // A car behind: a firm double tap, once for each car.
        .carBehind: [(.directionDown, 0), (.directionDown, 0.22)],
        // Off the route: three taps.
        .offRoute: [(.directionDown, 0), (.directionDown, 0.22), (.directionDown, 0.44)],
        // Paused and resumed: one tap each.
        .paused: [(.stop, 0)],
        .resumed: [(.start, 0)],
        // The phone has turned its page, asked for on the Remote: one light tap.
        .phonePage: [(.click, 0)],
    ]

    static func play(_ t: Tap) {
        for (kind, after) in table[t] ?? [] {
            if after == 0 { WKInterfaceDevice.current().play(kind) }
            else { DispatchQueue.main.asyncAfter(deadline: .now() + after) { WKInterfaceDevice.current().play(kind) } }
        }
    }
}
#else
/// The phone's picture of the watch makes no taps.
enum Haptics { static func play(_ t: Tap) {} }
#endif
