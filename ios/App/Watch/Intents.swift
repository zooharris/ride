import AppIntents

/*
 The Action button (Apple Watch Ultra), as Apple lets a workout app use it:
 - first press: start a ride (the rider chooses Settings, Action Button, Workout, Cockpit);
 - a press during the ride: pause, or resume (Cockpit gives the Action button this as its "next action");
 - the Action and side buttons pressed together: pause, and resume.
 Watches without an Action button use the buttons on screen, and double tap where the watch has it. Apple gives apps
 no use of the side button alone, or of a press of the Digital Crown.
 */

enum RideKind: String, AppEnum {
    case ride
    static var typeDisplayRepresentation: TypeDisplayRepresentation = "Ride"
    static var caseDisplayRepresentations: [RideKind: DisplayRepresentation] = [.ride: DisplayRepresentation(title: "Ride", subtitle: "Antogo Cockpit")]
}

struct StartRideIntent: StartWorkoutIntent {
    static var title: LocalizedStringResource = "Start a ride"
    static var suggestedWorkouts: [StartRideIntent] = [StartRideIntent()]

    @Parameter(title: "Ride")
    var workoutStyle: RideKind

    init() { workoutStyle = .ride }

    var displayRepresentation: DisplayRepresentation {
        RideKind.caseDisplayRepresentations[workoutStyle] ?? DisplayRepresentation(title: "Ride")
    }

    static var openAppWhenRun: Bool { true }

    @MainActor
    func perform() async throws -> some IntentResult {
        RideModel.shared.actionStart()
        return .result()
    }
}

/// The Action button's press during a ride: pause, or resume.
struct PauseOrResumeIntent: AppIntent {
    static var title: LocalizedStringResource = "Pause or resume the ride"

    @MainActor
    func perform() async throws -> some IntentResult {
        RideModel.shared.actionNext()
        return .result()
    }
}

struct PauseRideIntent: PauseWorkoutIntent {
    static var title: LocalizedStringResource = "Pause the ride"

    @MainActor
    func perform() async throws -> some IntentResult {
        RideModel.shared.actionPause()
        return .result()
    }
}

struct ResumeRideIntent: ResumeWorkoutIntent {
    static var title: LocalizedStringResource = "Resume the ride"

    @MainActor
    func perform() async throws -> some IntentResult {
        RideModel.shared.actionResume()
        return .result()
    }
}

enum ActionButton {
    /// Once a session is running: the Action button's next press pauses or resumes.
    static func readyForRide() {
        Task { try? await StartRideIntent().donate(result: .result(actionButtonIntent: PauseOrResumeIntent())) }
    }
}
