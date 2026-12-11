import Foundation
@preconcurrency import HealthKit
import CoreLocation

/*
 The watch's workout session. It is what lets a watch app stay on screen through a ride, keep running with the wrist
 down, and read the watch's own heart rate; with it the watch also takes its own position.

 Nothing is ever written to Apple Health from the watch: the session's workout is always discarded, never finished,
 so the only ride in Health is the one Cockpit on the iPhone writes, and only with its "Save rides to Apple Health"
 switch on (src/health.ts). A practice ride is never written by either. (While any workout session runs, the watch
 itself keeps its usual heart-rate and activity measurements, as it does all day; those are Apple's, not Cockpit's.)
 */
/// What the watch asks of Cockpit's workout: to pause or resume it (the Digital Crown and side button together, on
/// watches that pass that on), or that it has paused or resumed it by itself.
enum SessionRequest { case pauseOrResume, changedByWatch(paused: Bool) }

#if os(watchOS)
final class WorkoutSession: NSObject, HKWorkoutSessionDelegate, HKLiveWorkoutBuilderDelegate, CLLocationManagerDelegate {
    private let store = HKHealthStore()
    private var session: HKWorkoutSession?
    private var builder: HKLiveWorkoutBuilder?
    private let location = CLLocationManager()

    var onHeart: ((Double) -> Void)?
    var onFix: ((CLLocation) -> Void)?
    var onRequest: ((SessionRequest) -> Void)?
    /// The state Cockpit last asked for, so a change the watch makes by itself can be told apart.
    private var asked: HKWorkoutSessionState = .running
    var running: Bool { session != nil }

    override init() {
        super.init()
        location.delegate = self
        location.desiredAccuracy = kCLLocationAccuracyBest
        location.activityType = .fitness
    }

    func start() {
        guard session == nil, HKHealthStore.isHealthDataAvailable() else { return }
        let config = HKWorkoutConfiguration()
        config.activityType = .cycling
        config.locationType = .outdoor
        guard let s = try? HKWorkoutSession(healthStore: store, configuration: config) else { return }
        s.delegate = self
        session = s
        asked = .running
        s.startActivity(with: Date())
        ActionButton.readyForRide()
        location.requestWhenInUseAuthorization()
        location.startUpdatingLocation()
        // Apple's order: the session first, then permission, then the heart rate.
        Task {
            let read: Set<HKObjectType> = [HKQuantityType(.heartRate)]
            let share: Set<HKSampleType> = [HKObjectType.workoutType()]
            try? await store.requestAuthorization(toShare: share, read: read)
            DispatchQueue.main.async { self.collect(config) }
        }
    }

    private func collect(_ config: HKWorkoutConfiguration) {
        guard let s = session, builder == nil else { return }
        let b = s.associatedWorkoutBuilder()
        b.dataSource = HKLiveWorkoutDataSource(healthStore: store, workoutConfiguration: config)
        b.delegate = self
        builder = b
        b.beginCollection(withStart: Date()) { _, _ in }
    }

    func pause() { asked = .paused; session?.pause() }
    func resume() { asked = .running; session?.resume() }

    /// The ride is over: the session ends and its workout is thrown away, never saved.
    func end() {
        location.stopUpdatingLocation()
        guard let s = session else { return }
        s.end()
        builder?.discardWorkout()
        builder = nil
        session = nil
    }

    // MARK: HKLiveWorkoutBuilderDelegate

    func workoutBuilder(_ workoutBuilder: HKLiveWorkoutBuilder, didCollectDataOf collectedTypes: Set<HKSampleType>) {
        let hr = HKQuantityType(.heartRate)
        guard collectedTypes.contains(hr), let q = workoutBuilder.statistics(for: hr)?.mostRecentQuantity() else { return }
        let bpm = q.doubleValue(for: HKUnit.count().unitDivided(by: .minute()))
        DispatchQueue.main.async { self.onHeart?(bpm) }
    }
    func workoutBuilderDidCollectEvent(_ workoutBuilder: HKLiveWorkoutBuilder) {}

    // MARK: HKWorkoutSessionDelegate

    func workoutSession(_ workoutSession: HKWorkoutSession, didChangeTo toState: HKWorkoutSessionState, from fromState: HKWorkoutSessionState, date: Date) {
        guard toState == .paused || toState == .running, fromState == .paused || fromState == .running, toState != asked else { return }
        let paused = toState == .paused
        DispatchQueue.main.async { self.asked = toState; self.onRequest?(.changedByWatch(paused: paused)) }
    }
    /// The watch's pause-or-resume request (Apple's HKWorkoutEventType.pauseOrResumeRequest).
    func workoutSession(_ workoutSession: HKWorkoutSession, didGenerate event: HKWorkoutEvent) {
        guard event.type == .pauseOrResumeRequest else { return }
        DispatchQueue.main.async { self.onRequest?(.pauseOrResume) }
    }
    func workoutSession(_ workoutSession: HKWorkoutSession, didFailWithError error: Error) {
        DispatchQueue.main.async { if self.session === workoutSession { self.session = nil; self.builder = nil } }
    }

    // MARK: CLLocationManagerDelegate

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let l = locations.last else { return }
        DispatchQueue.main.async { self.onFix?(l) }
    }
    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {}
}
#else
/// The phone's picture of the watch runs no workout.
final class WorkoutSession: NSObject {
    var onHeart: ((Double) -> Void)?
    var onFix: ((CLLocation) -> Void)?
    var onRequest: ((SessionRequest) -> Void)?
    var running: Bool { false }
    func start() {}
    func pause() {}
    func resume() {}
    func end() {}
}
#endif
