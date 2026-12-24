import Foundation
import HealthKit

/// Reads from Apple Health. Nothing is written.
@MainActor
final class HealthService {
    private let store = HKHealthStore()
    private var asked = false

    private var readTypes: Set<HKObjectType> {
        [HKQuantityType(.distanceCycling), HKQuantityType(.stepCount), HKQuantityType(.activeEnergyBurned),
         HKQuantityType(.heartRate), HKQuantityType(.restingHeartRate), HKQuantityType(.heartRateVariabilitySDNN),
         HKCategoryType(.sleepAnalysis), HKObjectType.workoutType(), HKObjectType.activitySummaryType()]
    }

    func read(into old: Snapshot) async -> Snapshot {
        guard HKHealthStore.isHealthDataAvailable() else { return old }
        if !asked {
            try? await store.requestAuthorization(toShare: [], read: readTypes)
            asked = true
        }
        let now = Date(), calendar = Calendar.current
        let day = calendar.startOfDay(for: now), week = Metric.weekStart(now, calendar)
        let bpm = HKUnit.count().unitDivided(by: .minute())
        var s = old
        s.weekMiles = await rides(since: week)
        s.todayMiles = await rides(since: day)
        s.steps = await sum(.stepCount, .count(), since: day)
        s.activeEnergy = await sum(.activeEnergyBurned, .kilocalorie(), since: day)
        s.heartRate = await latest(.heartRate, bpm, since: day)
        s.restingHeartRate = await latest(.restingHeartRate, bpm, since: now.addingTimeInterval(-36 * 3600))
        s.hrv = await latest(.heartRateVariabilitySDNN, .secondUnit(with: .milli), since: now.addingTimeInterval(-36 * 3600))
        s.sleepHours = await sleep(since: day.addingTimeInterval(-6 * 3600))
        s.rings = await rings(now, calendar)
        s.healthDate = now
        return s
    }

    /// Some apps save ride distance as samples, others only on the workout. Take whichever is larger.
    private func rides(since start: Date) async -> Double? {
        let samples = await sum(.distanceCycling, .mile(), since: start)
        let query = HKSampleQueryDescriptor(
            predicates: [.workout(HKQuery.predicateForSamples(withStart: start, end: nil))],
            sortDescriptors: [SortDescriptor(\.startDate)])
        let workouts = ((try? await query.result(for: store)) ?? []).filter { $0.workoutActivityType == .cycling }
        let logged = workouts.compactMap { $0.totalDistance?.doubleValue(for: .mile()) }.reduce(0, +)
        return samples == nil && workouts.isEmpty ? nil : max(samples ?? 0, logged)
    }

    private func sum(_ id: HKQuantityTypeIdentifier, _ unit: HKUnit, since start: Date) async -> Double? {
        let query = HKStatisticsQueryDescriptor(
            predicate: .quantitySample(type: HKQuantityType(id), predicate: HKQuery.predicateForSamples(withStart: start, end: nil)),
            options: .cumulativeSum)
        let result = try? await query.result(for: store)
        return result?.sumQuantity()?.doubleValue(for: unit)
    }

    private func latest(_ id: HKQuantityTypeIdentifier, _ unit: HKUnit, since start: Date) async -> Double? {
        let query = HKSampleQueryDescriptor(
            predicates: [.quantitySample(type: HKQuantityType(id), predicate: HKQuery.predicateForSamples(withStart: start, end: nil))],
            sortDescriptors: [SortDescriptor(\.endDate, order: .reverse)],
            limit: 1)
        let found = try? await query.result(for: store)
        return found?.first?.quantity.doubleValue(for: unit)
    }

    private func sleep(since start: Date) async -> Double? {
        let query = HKSampleQueryDescriptor(
            predicates: [.categorySample(type: HKCategoryType(.sleepAnalysis), predicate: HKQuery.predicateForSamples(withStart: start, end: nil))],
            sortDescriptors: [SortDescriptor(\.startDate)])
        let asleep = Set(HKCategoryValueSleepAnalysis.allAsleepValues.map { $0.rawValue })
        let found = ((try? await query.result(for: store)) ?? []).filter { asleep.contains($0.value) }
        guard !found.isEmpty else { return nil }
        return Metric.hoursCovered(found.map { DateInterval(start: $0.startDate, end: $0.endDate) })
    }

    private func rings(_ now: Date, _ calendar: Calendar) async -> [Double]? {
        var day = calendar.dateComponents([.era, .year, .month, .day], from: now)
        day.calendar = calendar
        let query = HKActivitySummaryQueryDescriptor(predicate: HKQuery.predicateForActivitySummary(with: day))
        guard let today = try? await query.result(for: store).first else { return nil }
        func share(_ done: HKQuantity, _ goal: HKQuantity, _ unit: HKUnit) -> Double {
            let g = goal.doubleValue(for: unit)
            return g > 0 ? done.doubleValue(for: unit) / g : 0
        }
        return [share(today.activeEnergyBurned, today.activeEnergyBurnedGoal, .kilocalorie()),
                share(today.appleExerciseTime, today.appleExerciseTimeGoal, .minute()),
                share(today.appleStandHours, today.appleStandHoursGoal, .count())]
    }
}
