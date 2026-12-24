import Foundation
import HealthKit
import Observation

/// watchOS returns to its own clock after an hour at most, except during a workout session.
/// Ride mode runs one, so the face stays up. It never saves a workout.
@MainActor
@Observable
final class RideMode: NSObject, HKWorkoutSessionDelegate {
    private(set) var isOn = false
    private(set) var problem: String?
    @ObservationIgnored private let store = HKHealthStore()
    @ObservationIgnored private var session: HKWorkoutSession?
    @ObservationIgnored private var timer: Task<Void, Never>?

    @ObservationIgnored private var wanted = false
    private static let help = "Ride mode couldn't start. Allow Workouts for Grand Tour in Health settings, then try again."

    func set(_ on: Bool) async {
        problem = nil
        wanted = on
        guard on else { stop(); return }
        guard session == nil else { return }
        do {
            try await store.requestAuthorization(toShare: [HKObjectType.workoutType()], read: [])
            // The switch may have changed while the permission sheet was up.
            guard wanted, session == nil else { return }
            let plan = HKWorkoutConfiguration()
            plan.activityType = .cycling
            plan.locationType = .outdoor
            let new = try HKWorkoutSession(healthStore: store, configuration: plan)
            new.delegate = self
            session = new
            new.startActivity(with: Date())
            isOn = true
            timer = Task { [weak self] in
                try? await Task.sleep(for: .seconds(6 * 3600))
                if !Task.isCancelled { self?.stop() }
            }
        } catch {
            stop()
            problem = Self.help
        }
    }

    private func stop() {
        timer?.cancel()
        timer = nil
        session?.end()
        session = nil
        isOn = false
    }

    private func finished(_ old: HKWorkoutSession, failed: Bool) {
        guard old === session else { return }
        stop()
        if failed { problem = Self.help }
    }

    nonisolated func workoutSession(_ workoutSession: HKWorkoutSession, didChangeTo toState: HKWorkoutSessionState,
                                    from fromState: HKWorkoutSessionState, date: Date) {
        // Starting a workout in another app ends this one.
        if toState == .ended { Task { @MainActor in self.finished(workoutSession, failed: false) } }
    }
    nonisolated func workoutSession(_ workoutSession: HKWorkoutSession, didFailWithError error: Error) {
        Task { @MainActor in self.finished(workoutSession, failed: true) }
    }
}
