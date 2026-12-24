import EventKit
import Foundation

@MainActor
final class EventService {
    private let store = EKEventStore()

    func read(into old: Snapshot) async -> Snapshot {
        guard (try? await store.requestFullAccessToEvents()) == true else { return old }
        let now = Date()
        let window = store.predicateForEvents(withStart: now, end: now.addingTimeInterval(24 * 3600), calendars: nil)
        let next = store.events(matching: window)
            .filter { !$0.isAllDay && $0.startDate > now }
            .min { $0.startDate < $1.startDate }
        var s = old
        s.eventsDate = now
        s.eventTitle = next?.title
        s.eventStart = next?.startDate
        return s
    }
}
