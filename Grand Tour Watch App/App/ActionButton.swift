import AppIntents
import HealthKit

/// Opens Grand Tour from a shortcut, which the Action button can run.
struct OpenGrandTour: AppIntent {
    static let title: LocalizedStringResource = "Open Grand Tour"
    static let description = IntentDescription("Brings up the Grand Tour watch face.")
    static let openAppWhenRun = true

    @MainActor
    func perform() async throws -> some IntentResult { .result() }
}

struct GrandTourShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: OpenGrandTour(), phrases: ["Show \(.applicationName)"],
                    shortTitle: "Open Grand Tour", systemImageName: "clock")
    }
}

enum FaceStart: String, AppEnum {
    case face
    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Watch face"
    static let caseDisplayRepresentations: [FaceStart: DisplayRepresentation] =
        [.face: DisplayRepresentation(title: "Open the face", subtitle: "Grand Tour")]
}

/// The other way in: Settings, Action Button, Workout, Grand Tour. Apple expects a workout to begin when an app is
/// opened this way, so one is started and ended at once. Nothing is recorded or saved.
struct OpenFromActionButton: StartWorkoutIntent {
    static let title: LocalizedStringResource = "Open Grand Tour"
    static var suggestedWorkouts: [OpenFromActionButton] { [OpenFromActionButton()] }

    @Parameter(title: "Watch face")
    var workoutStyle: FaceStart

    init() { workoutStyle = .face }

    var displayRepresentation: DisplayRepresentation {
        FaceStart.caseDisplayRepresentations[workoutStyle] ?? DisplayRepresentation(title: "Open the face")
    }

    @MainActor
    func perform() async throws -> some IntentResult {
        let plan = HKWorkoutConfiguration()
        plan.activityType = .other
        plan.locationType = .unknown
        if let session = try? HKWorkoutSession(healthStore: HKHealthStore(), configuration: plan) {
            session.startActivity(with: Date())
            try? await Task.sleep(for: .milliseconds(400))
            session.end()
        }
        return .result()
    }
}
