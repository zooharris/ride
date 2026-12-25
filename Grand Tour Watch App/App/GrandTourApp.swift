import SwiftUI
import WatchKit

@main @MainActor
struct GrandTourApp: App {
    @State private var model = AppModel()
    @WKApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            FacePager()
                .environment(model)
                .task { await model.keepFresh() }
                .task { await model.chimes.schedule() }
                .onOpenURL { url in
                    if let face = FaceStyle(rawValue: url.host() ?? "") { model.face = face }
                }
                .onChange(of: phase) { _, now in
                    if now == .active { Task { await model.refresh() } }
                }
        }
    }
}
