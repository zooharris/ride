import Foundation
import Observation
import WatchKit
import WidgetKit

@MainActor
@Observable
final class AppModel {
    var config: FaceConfig { didSet { Self.save(config, "config"); shareLook() } }
    var snapshot: Snapshot { didSet { Self.save(snapshot, "snapshot") } }
    var face: FaceStyle {
        didSet {
            UserDefaults.standard.set(face.rawValue, forKey: "face")
            shareLook()
            Task { await refresh() }
        }
    }
    /// Tells the X-Large complication which face and color to show, when either has changed.
    private var shared = ""
    func shareLook() {
        let look = face.rawValue + "/" + config.color(face).rawValue
        guard look != shared else { return }
        shared = look
        SharedLook.write(look)
        WidgetCenter.shared.reloadAllTimelines()
    }

    /// Which service the weather on screen came from, for the credit in settings.
    private(set) var weatherFromApple = UserDefaults.standard.bool(forKey: "weatherFromApple") {
        didSet { UserDefaults.standard.set(weatherFromApple, forKey: "weatherFromApple") }
    }
    /// Why Apple's weather last failed, shown in settings so it can be reported.
    private(set) var appleWeatherNote: String?
    private var appleMissedAt: Date?
    let ride = RideMode()
    let chimes = ChimeService()
    let alarm = TimerAlarm.shared

    private let location = LocationService()
    private let health = HealthService()
    private let events = EventService()
    private var refreshing = false
    private var again = false
    private var lastTry: [Source: Date] = [:]

    init() {
        config = Self.load("config") ?? FaceConfig()
        snapshot = Self.load("snapshot") ?? Snapshot()
        face = FaceStyle(rawValue: UserDefaults.standard.string(forKey: "face") ?? "") ?? .touring
        WKInterfaceDevice.current().isBatteryMonitoringEnabled = true
        shareLook()
        // Stopped from Apple's alert: the timer is over, so it goes back to its length.
        alarm.stopped = { [weak self] in self?.setTimer(endsAt: nil) }
        alarm.began = { [weak self] in self?.chimes.quietTimerFollowUps() }
        watchTimer()
    }

    /// Starts, moves or clears the countdown timer, with its alarm and its back-up reminder.
    func setTimer(endsAt end: Date?) {
        config.timers.timerEnd = end
        alarm.book(for: end)
        Task { await chimes.timer(endsAt: end) }
        watchTimer()
    }

    /// Time is up and Grand Tour itself is tapping the wrist.
    private(set) var selfRinging = false
    /// The time is up and has not been stopped, whoever is doing the ringing.
    var timeIsUp: Bool { selfRinging || alarm.ringing }
    @ObservationIgnored private var ringer: Task<Void, Never>?

    /// Waits for the timer's end, then taps the wrist until it is stopped. This is the app's own ringing: it
    /// works whenever Grand Tour is on screen, whether or not the watch's alarm rings too. Away from the
    /// screen the watch does not let an app tap, so the waiting resumes when Grand Tour is opened again.
    private func watchTimer() {
        ringer?.cancel()
        selfRinging = false
        guard let end = config.timers.timerEnd else { return }
        ringer = Task { [weak self] in
            let wait = end.timeIntervalSinceNow
            if wait > 0 { try? await Task.sleep(for: .seconds(wait)) }
            // A moment for the watch's alarm to start; if it does, it does the ringing.
            try? await Task.sleep(for: .milliseconds(1500))
            let began = Date()
            while !Task.isCancelled, let self, !self.alarm.ringing, Date().timeIntervalSince(began) < 30 * 60 {
                if !self.selfRinging { self.selfRinging = true; self.chimes.quietTimerFollowUps() }
                if WKApplication.shared().applicationState == .active { WKInterfaceDevice.current().play(.notification) }
                try? await Task.sleep(for: .milliseconds(Date().timeIntervalSince(began) < 20 ? 2200 : 1200))
            }
            if !Task.isCancelled { self?.selfRinging = false }
        }
    }

    func set(_ metric: Metric, for slot: Slot, on face: FaceStyle) {
        config[face, slot] = metric
        lastTry[metric.source] = nil
        Task { await refresh() }
    }

    /// Checks once a minute while the app is running; each source has its own pace.
    func keepFresh() async {
        while !Task.isCancelled {
            await refresh()
            try? await Task.sleep(for: .seconds(60))
        }
    }

    func refresh() async {
        guard !refreshing else { again = true; return }
        refreshing = true
        defer {
            refreshing = false
            if again { again = false; Task { await refresh() } }
        }

        let level = Double(WKInterfaceDevice.current().batteryLevel)
        snapshot.battery = level >= 0 ? level : nil

        let needed = Set(config.slots(face).map { config[face, $0].source })
        if needed.contains(.weather), due(.weather, every: 15) {
            // Apple's weather first. If the account does not allow it yet, the free service fills in.
            let place = await location.current()
            var fresh: Snapshot?
            // After a miss, Apple is asked again half an hour later, not every time.
            if let place, appleMissedAt.map({ Date().timeIntervalSince($0) > 30 * 60 }) ?? true {
                do {
                    fresh = try await AppleWeather.fetch(at: place, into: snapshot)
                    weatherFromApple = true; appleMissedAt = nil; appleWeatherNote = nil
                } catch {
                    appleMissedAt = Date()
                    let e = error as NSError
                    appleWeatherNote = String("\(e.domain) \(e.code): \(e.localizedDescription)".prefix(220))
                }
            }
            if fresh == nil, let place {
                fresh = try? await WeatherService.fetch(at: place, into: snapshot)
                if fresh != nil { weatherFromApple = false }
            }
            if let fresh { snapshot = fresh } else { retrySoon(.weather) }
        }
        if needed.contains(.health), due(.health, every: 5) {
            snapshot = await health.read(into: snapshot)
        }
        if needed.contains(.calendar), due(.calendar, every: 5) {
            snapshot = await events.read(into: snapshot)
        }
    }

    private func due(_ source: Source, every minutes: Double) -> Bool {
        let now = Date()
        if let last = lastTry[source], now.timeIntervalSince(last) < minutes * 60 { return false }
        lastTry[source] = now
        return true
    }

    /// After a failure, try again in about two minutes rather than fifteen.
    private func retrySoon(_ source: Source) {
        lastTry[source] = Date().addingTimeInterval(-13 * 60)
    }

    private static func save<T: Encodable>(_ value: T, _ key: String) {
        if let data = try? JSONEncoder().encode(value) { UserDefaults.standard.set(data, forKey: key) }
    }
    private static func load<T: Decodable>(_ key: String) -> T? {
        UserDefaults.standard.data(forKey: key).flatMap { try? JSONDecoder().decode(T.self, from: $0) }
    }
}
