import CoreLocation

/// Gives one rough location when the weather needs it.
@MainActor
final class LocationService: NSObject, CLLocationManagerDelegate {
    private let manager = CLLocationManager()
    private var waiting: [CheckedContinuation<CLLocationCoordinate2D?, Never>] = []
    private var timeout: Task<Void, Never>?

    override init() {
        super.init()
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyKilometer
    }

    func current() async -> CLLocationCoordinate2D? {
        switch manager.authorizationStatus {
        case .denied, .restricted: return nil
        default: break
        }
        if let known = manager.location, Date().timeIntervalSince(known.timestamp) < 15 * 60 {
            return known.coordinate
        }
        return await withCheckedContinuation { c in
            waiting.append(c)
            guard waiting.count == 1 else { return }
            // An unanswered permission prompt must not hold up everything else.
            timeout = Task { [weak self] in
                try? await Task.sleep(for: .seconds(45))
                if !Task.isCancelled { self?.finish(nil) }
            }
            if manager.authorizationStatus == .notDetermined {
                manager.requestWhenInUseAuthorization()
            } else {
                manager.requestLocation()
            }
        }
    }

    private func finish(_ place: CLLocationCoordinate2D?) {
        timeout?.cancel()
        timeout = nil
        let all = waiting
        waiting = []
        for c in all { c.resume(returning: place) }
    }

    private func permissionChanged() {
        guard !waiting.isEmpty else { return }
        switch manager.authorizationStatus {
        case .notDetermined: break
        case .denied, .restricted: finish(nil)
        default: manager.requestLocation()
        }
    }

    nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        Task { @MainActor in self.permissionChanged() }
    }
    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        let place = locations.last?.coordinate
        Task { @MainActor in self.finish(place) }
    }
    nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        Task { @MainActor in self.finish(manager.location?.coordinate) }
    }
}
