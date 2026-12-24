import CoreLocation
import Observation

/// Which way the top of the watch points, while someone is looking at it.
@MainActor
@Observable
final class Compass: NSObject, CLLocationManagerDelegate {
    /// Degrees clockwise from true north, or nil when unknown.
    private(set) var heading: Double?
    @ObservationIgnored private let manager = CLLocationManager()
    @ObservationIgnored private var running = false

    override init() {
        super.init()
        manager.delegate = self
        manager.headingFilter = 2
    }

    func run(_ on: Bool) {
        guard on != running, CLLocationManager.headingAvailable() else { return }
        running = on
        if on {
            manager.startUpdatingHeading()
        } else {
            manager.stopUpdatingHeading()
            heading = nil
        }
    }

    private func settle(_ new: Double) {
        guard running else { return }
        heading = heading.map { Compass.ease(from: $0, to: new) } ?? new
    }

    /// Moves part of the way there, always by the shorter way round.
    nonisolated static func ease(from old: Double, to new: Double) -> Double {
        let turn = (new - old + 540).truncatingRemainder(dividingBy: 360) - 180
        return (old + turn * 0.45 + 360).truncatingRemainder(dividingBy: 360)
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateHeading newHeading: CLHeading) {
        guard newHeading.headingAccuracy >= 0 else { return }
        let degrees = newHeading.trueHeading >= 0 ? newHeading.trueHeading : newHeading.magneticHeading
        Task { @MainActor in self.settle(degrees) }
    }
}
