import SwiftUI

/// Draws on the watch screen, scaling the 200 x 244 design space to fill it.
struct CanvasPen: Pen {
    let context: GraphicsContext

    init(_ context: GraphicsContext, size: CGSize) {
        let space = FaceRenderer.size, k = max(size.width / space.width, size.height / space.height)
        var scaled = context
        // Screens differ slightly in shape; centre the dial and let the edge run off.
        scaled.translateBy(x: (size.width - space.width * k) / 2, y: (size.height - space.height * k) / 2)
        scaled.scaleBy(x: k, y: k)
        self.context = scaled
    }

    private func color(_ i: Ink) -> Color { Color(.sRGB, red: i.r, green: i.g, blue: i.b, opacity: i.a) }

    private func path(_ shape: Outline) -> Path {
        var p = Path()
        switch shape {
        case .line(let points): p.addLines(points)
        case .polygon(let points): p.addLines(points); p.closeSubpath()
        case .circle(let c, let r): p.addEllipse(in: CGRect(x: c.x - r, y: c.y - r, width: r * 2, height: r * 2))
        }
        return p
    }

    func fill(_ shape: Outline, _ ink: Ink) {
        context.fill(path(shape), with: .color(color(ink)))
    }

    func stroke(_ shape: Outline, _ ink: Ink, _ width: CGFloat, round: Bool) {
        context.stroke(path(shape), with: .color(color(ink)),
                       style: StrokeStyle(lineWidth: width, lineCap: round ? .round : .butt, lineJoin: .round))
    }

    func glow(_ center: CGPoint, _ radius: CGFloat, _ ink: Ink) {
        context.fill(path(.circle(center, radius)),
                     with: .radialGradient(Gradient(colors: [color(ink), color(ink.fade(0.32)), color(ink.fade(0))]),
                                           center: center, startRadius: 0, endRadius: radius))
    }

    private func resolved(_ s: String, _ size: CGFloat, _ cut: Cut) -> GraphicsContext.ResolvedText {
        context.resolve(Text(verbatim: s).font(.custom("GrandTourSerif-" + cut.rawValue, fixedSize: size)))
    }

    func text(_ s: String, at p: CGPoint, size: CGFloat, cut: Cut, ink: Ink, to low: Ink?, angle: Double) {
        guard !s.isEmpty else { return }
        var words = resolved(s, size, cut)
        let room = CGSize(width: 1000, height: 200)
        let box = words.measure(in: room), rise = words.firstBaseline(in: room)
        var spot = context
        spot.translateBy(x: p.x, y: p.y)
        if angle != 0 { spot.rotate(by: .degrees(angle)) }
        if let low {
            words.shading = .linearGradient(Gradient(colors: [color(ink), color(low)]),
                                            startPoint: CGPoint(x: 0, y: -size * 0.66), endPoint: .zero)
        } else {
            words.shading = .color(color(ink))
        }
        spot.draw(words, in: CGRect(x: -box.width / 2, y: -rise, width: box.width + 1, height: box.height + 1))
    }

    func width(_ s: String, size: CGFloat, cut: Cut) -> CGFloat {
        resolved(s, size, cut).measure(in: CGSize(width: 1000, height: 200)).width
    }

    func image(_ name: String, in rect: CGRect, opacity: Double, angle: Double, about p: CGPoint) {
        guard opacity > 0.004 else { return }
        var spot = context
        spot.opacity = opacity
        if angle != 0 {
            spot.translateBy(x: p.x, y: p.y)
            spot.rotate(by: .degrees(angle))
            spot.translateBy(x: -p.x, y: -p.y)
        }
        spot.draw(spot.resolve(Image(name).interpolation(.high).antialiased(true)), in: rect)
    }
}
