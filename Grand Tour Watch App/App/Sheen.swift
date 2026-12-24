import CoreMotion
import Observation
import SwiftUI

/// Follows the tilt of the wrist, so light travels round the brushed dial.
@MainActor
@Observable
final class Tilt {
    private(set) var angle = 0.0
    @ObservationIgnored private let motion = CMMotionManager()

    func start() {
        guard motion.isDeviceMotionAvailable, !motion.isDeviceMotionActive else { return }
        motion.deviceMotionUpdateInterval = 1.0 / 15
        motion.startDeviceMotionUpdates(to: .main) { [weak self] sample, _ in
            guard let g = sample?.gravity else { return }
            let target = (g.x * 38 - g.y * 14).rounded(toStep: 0.25)
            MainActor.assumeIsolated {
                guard let self else { return }
                let next = self.angle + (target - self.angle) * 0.25
                if abs(next - self.angle) > 0.05 { self.angle = next }
            }
        }
    }

    func stop() { motion.stopDeviceMotionUpdates() }
}

private extension Double {
    func rounded(toStep s: Double) -> Double { (self / s).rounded() * s }
}

@MainActor
struct Sheen: View {
    let face: FaceStyle
    let scale: CGFloat
    @State private var tilt = Tilt()

    var body: some View {
        Image("sheen")
            .resizable()
            .frame(width: 320 * scale, height: 320 * scale)
            .rotationEffect(.degrees(tilt.angle))
            .opacity(face == .classic ? 0.11 : face == .horizon ? 0.07 : 0.07)
            .blendMode(.plusLighter)
            .allowsHitTesting(false)
            .onAppear { tilt.start() }
            .onDisappear { tilt.stop() }
    }
}
