import Foundation

struct Ink: Equatable {
    var r, g, b: Double
    var a: Double = 1
    init(_ hex: UInt32, _ a: Double = 1) {
        r = Double((hex >> 16) & 255) / 255; g = Double((hex >> 8) & 255) / 255; b = Double(hex & 255) / 255
        self.a = a
    }
    func fade(_ k: Double) -> Ink { var c = self; c.a *= k; return c }
}

enum Outline {
    case line([CGPoint])
    case polygon([CGPoint])
    case circle(CGPoint, CGFloat)
}

/// The cuts of the bundled typeface.
enum Cut: String { case light = "Light", regular = "Regular", bold = "Bold", italic = "Italic" }

/// A drawing surface. The watch uses SwiftUI's Canvas; previews use SVG.
protocol Pen {
    func fill(_ shape: Outline, _ ink: Ink)
    func stroke(_ shape: Outline, _ ink: Ink, _ width: CGFloat, round: Bool)
    /// A soft light that fades to nothing.
    func glow(_ center: CGPoint, _ radius: CGFloat, _ ink: Ink)
    /// `at` is the middle of the baseline. With `to`, colour runs from the top of the letters to the baseline.
    func text(_ s: String, at p: CGPoint, size: CGFloat, cut: Cut, ink: Ink, to: Ink?, angle: Double)
    func width(_ s: String, size: CGFloat, cut: Cut) -> CGFloat
    /// A rendered piece of the watch, turned about a point.
    func image(_ name: String, in rect: CGRect, opacity: Double, angle: Double, about: CGPoint)
}

extension Pen {
    func image(_ name: String, in rect: CGRect) {
        image(name, in: rect, opacity: 1, angle: 0, about: .zero)
    }
}
