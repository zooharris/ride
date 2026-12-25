import Foundation

struct Theme {
    /// Main lettering, quieter lettering, printed ticks, accent, gold.
    var ink, inkLow, soft, faint, accent, gold: Ink
    /// Offset copy behind lettering: a shadow on dark dials, a lit lower edge on the silver one.
    var press: Ink

    static func of(_ face: FaceStyle, dimmed: Bool) -> Theme {
        if dimmed {
            return Theme(ink: Ink(0xB4B4B2), inkLow: Ink(0x9A9A98), soft: Ink(0x8C8C8A), faint: Ink(0x55565A),
                         accent: Ink(0x4C7FC4), gold: Ink(0x9A7A3A), press: Ink(0, 0))
        }
        switch face {
        case .touring, .horizon, .pilot, .chrono, .diver, .christmas, .newyear:
            return Theme(ink: Ink(0xFBF9F4), inkLow: Ink(0xC9C4BA), soft: Ink(0xE6E2D9), faint: Ink(0x8E8D8A),
                         accent: Ink(0x4A93F5), gold: Ink(0xF3BE57), press: Ink(0, 0.75))
        case .classic:
            return Theme(ink: Ink(0x101216), inkLow: Ink(0x23262C), soft: Ink(0x1B1E24), faint: Ink(0x8A8780),
                         accent: Ink(0x1F57C8), gold: Ink(0xE9A41C), press: Ink(0xFFFFFF, 0.85))
        }
    }
}

/// Composes a face from rendered parts (dial, frames, hands) and live lettering.
/// Works in a space 200 wide and 244 tall.
struct FaceRenderer {
    static let size = CGSize(width: 200, height: 244)
    static let center = CGPoint(x: 100, y: 118)

    let face: FaceStyle
    let config: FaceConfig
    let data: Snapshot
    let dimmed: Bool
    var calendar: Calendar = .current
    /// Set while drawing Chrono's small dials, whose floors are the opposite tone of the main dial.
    var inset: Bool?

    private typealias Item = (metric: Metric, read: Reading)
    private var color: DialColor { config.color(face) }
    /// A silver dial is light, with dark lettering and blued hands; every other color is a dark dial with steel hands.
    private var silver: Bool { color == .silver && !dimmed }
    private var light: Bool { inset ?? silver }
    /// The positions in use on this face.
    var slots: [Slot] { config.slots(face) }
    private func shows(_ slot: Slot) -> Bool { slots.contains(slot) && has(slot) }
    /// Chrono's three small dials.
    private static let dials: [(Slot, CGPoint)] = [(.left, CGPoint(x: 51, y: 118)), (.right, CGPoint(x: 149, y: 118)), (.bottom, CGPoint(x: 100, y: 167))]
    private static let dialScale: CGFloat = 0.76
    /// Blue clashes with red and green, so on those dials the second hand and Horizon's arc are steel.
    private var redDial: Bool { (color == .red || color == .green) && !dimmed }
    private var t: Theme {
        var theme = Theme.of(light ? .classic : (face == .horizon ? .horizon : .touring), dimmed: dimmed)
        if redDial, face == .horizon { theme.accent = Ink(0xEDEAE3) }
        return theme
    }
    /// A face's original color uses the original art; with the display dimmed every color is the same dark dial.
    private var art: String {
        let original = dimmed || color == face.colors[0]
        return (original ? "" : color.rawValue + "-") + face.rawValue + (dimmed ? "-dim" : "")
    }

    private func item(_ slot: Slot, _ now: Date) -> Item {
        let m = config[face, slot]
        return (m, m.reading(data, goals: config.goals, timers: config.timers, now: now, calendar: calendar))
    }
    private func has(_ slot: Slot) -> Bool { config[face, slot] != .none }

    // MARK: The dial itself

    func drawBase(_ pen: Pen) {
        pen.image(art, in: CGRect(origin: .zero, size: Self.size))
        switch face {
        case .touring:
            if has(.left) { pen.image(art + "-left", in: CGRect(x: 13, y: 105, width: 75, height: 76)) }
            if has(.right) { pen.image(art + "-right", in: CGRect(x: 112, y: 105, width: 75, height: 76)) }
        case .classic:
            if has(.left) { pen.image(art + "-left", in: CGRect(x: 0, y: 80, width: 80, height: 76)) }
            if has(.window) { pen.image(art + "-window", in: CGRect(x: 154, y: 100, width: 46, height: 36)) }
            if has(.pillLeft) || has(.pillRight) { pen.image(art + "-pill", in: CGRect(x: 38, y: 169, width: 124, height: 42)) }
        case .horizon:
            if has(.arc) { pen.image(art + "-arc", in: CGRect(x: 0, y: 0, width: 200, height: 100)) }
        case .chrono:
            if shows(.left) { pen.image(art + "-left", in: CGRect(x: 17, y: 84, width: 68, height: 68)) }
            if shows(.right) { pen.image(art + "-right", in: CGRect(x: 115, y: 84, width: 68, height: 68)) }
            if shows(.bottom) { pen.image(art + "-bottom", in: CGRect(x: 66, y: 133, width: 68, height: 68)) }
        case .pilot, .diver, .christmas, .newyear:
            break
        }
        // The rider emblem. On the newer faces it is a raised piece, set as far above the center as the data sits below.
        if config.showEmblem, face.choosesFields {
            let y: CGFloat = face == .pilot ? 70 : face == .chrono ? 78 : face == .newyear ? 74 : 72
            pen.image(silver ? "emblem2-navy" : face.holiday ? "emblem2-gold" : "emblem2-silver", in: CGRect(x: 83.5, y: y - 9.93, width: 33, height: 19.85),
                      opacity: dimmed ? 0.5 : 1, angle: 0, about: .zero)
        } else if config.showEmblem {
            pen.image(light ? "emblem-navy" : "emblem-silver", in: CGRect(x: 85.5, y: face == .horizon ? 88.6 : 82.6, width: 29, height: 17.8),
                      opacity: dimmed ? 0.5 : 1, angle: 0, about: .zero)
        }
    }

    // MARK: Live information

    func drawContent(_ pen: Pen, now: Date) {
        if !face.choosesFields { top(pen, item(.top, now)) }
        switch face {
        case .chrono:
            // The small dials are silver on a dark dial and dark on the silver one.
            var small = self
            small.inset = dimmed ? false : !silver
            for (slot, o) in Self.dials where slots.contains(slot) {
                small.subdial(ScaledPen(pen: pen, o: o, k: Self.dialScale), item(slot, now), o)
            }
        case .christmas, .newyear:
            cell(pen, item(.left, now), 54, 114.2, 128.5, 42)
            if slots.contains(.right) { cell(pen, item(.right, now), 146, 114.2, 128.5, 42) }
            if face == .christmas {
                // The countdown dial is a quiet sunken floor in the dial's own color, lettered like the rest of the face.
                let days = Holiday.daysToChristmas(now, calendar)
                if days == 0 {
                    say(pen, "MERRY", 100, 171, 8.4, .bold, room: 40)
                    say(pen, "CHRISTMAS", 100, 180.4, 5.6, room: 40)
                } else {
                    say(pen, String(days), 100, 176.4, 20, .bold, room: 36)
                    say(pen, days == 1 ? "DAY" : "DAYS", 100, 185.6, 5.8, room: 26)
                }
            } else {
                // The year, one numeral to a panel.
                let year = String(calendar.component(.year, from: now))
                for (i, digit) in year.suffix(4).enumerated() {
                    pen.text(String(digit), at: CGPoint(x: 76.8 + CGFloat(i) * 15.5, y: 180.5), size: 24, cut: .bold,
                             ink: dimmed ? Ink(0x8E8D8A) : Ink(0xF2D58A), to: nil, angle: 0)
                }
            }
        case .pilot where slots.contains(.left):
            cell(pen, item(.left, now), 61, 112.2, 126.5, 36)
            cell(pen, item(.right, now), 139, 112.2, 126.5, 36)
            cell(pen, item(.bottom, now), 100, 170.7, 185, 44)
        case .pilot, .diver:
            let y: CGFloat = face == .pilot ? 177 : 176, n = slots.count
            let wide: CGFloat = n == 1 ? 60 : n == 2 ? 94 : (face == .pilot ? 120 : 112), each = wide / CGFloat(n)
            for (i, slot) in slots.enumerated() {
                let x = 100 - wide / 2 + each * (CGFloat(i) + 0.5)
                cell(pen, item(slot, now), x, y - 6.3, y + 8, each - 6)
                if i > 0, has(slot), has(slots[i - 1]) { divider(pen, x - each / 2, y - 12, y + 11) }
            }
        case .touring:
            subdial(pen, item(.left, now), CGPoint(x: 50.5, y: 143))
            subdial(pen, item(.right, now), CGPoint(x: 149.5, y: 143))
            bottom(pen, item(.bottom, now), now)
        case .classic:
            subdial(pen, item(.left, now), CGPoint(x: 42, y: 118))
            window(pen, item(.window, now))
            pill(pen, item(.pillLeft, now), item(.pillRight, now))
        case .horizon:
            outerArc(pen, item(.arc, now))
            cell(pen, item(.cellLeft, now), 48, 158.7, 173, 42)
            cell(pen, item(.cellMiddle, now), 100, 158.7, 173, 48)
            cell(pen, item(.cellRight, now), 152, 158.7, 173, 42)
            if has(.cellLeft), has(.cellMiddle) { divider(pen, 72, 151, 178) }
            if has(.cellMiddle), has(.cellRight) { divider(pen, 128, 151, 178) }
            bottom(pen, item(.bottom, now), now)
        }
    }

    // MARK: Lettering

    /// Prints on the dial with a pressed edge, shrinking to fit the room available.
    private func say(_ pen: Pen, _ s: String, _ x: CGFloat, _ y: CGFloat, _ size: CGFloat, _ cut: Cut = .regular,
                     ink: Ink? = nil, room: CGFloat = 200, graded: Bool = false) {
        guard !s.isEmpty else { return }
        let cut = weight(cut, size)
        let w = pen.width(s, size: size, cut: cut), z = w > room ? size * room / w : size
        press(pen, s, CGPoint(x: x, y: y), z, cut, ink ?? t.ink, graded ? t.inkLow : nil, 0)
    }

    /// Large numerals are set lighter; small lettering keeps its weight so it stays readable.
    private func weight(_ cut: Cut, _ size: CGFloat) -> Cut { cut == .regular && size >= 13.5 ? .light : cut }

    private func press(_ pen: Pen, _ s: String, _ p: CGPoint, _ size: CGFloat, _ cut: Cut, _ ink: Ink, _ low: Ink?, _ angle: Double) {
        if t.press.a > 0 {
            let d: CGFloat = light ? 0.45 : max(0.4, size * 0.028)
            pen.text(s, at: CGPoint(x: p.x + (light ? 0.1 : d * 0.7), y: p.y + d), size: size, cut: cut, ink: t.press, to: nil, angle: angle)
        }
        pen.text(s, at: p, size: size, cut: cut, ink: ink, to: low, angle: angle)
    }

    /// A number with a smaller unit on the same baseline.
    private func measure(_ pen: Pen, _ c: Item, _ x: CGFloat, _ y: CGFloat, _ size: CGFloat, _ room: CGFloat, small: Bool = false) {
        let r = c.read
        guard !r.unit.isEmpty else { return say(pen, r.value, x, y, size, room: room) }
        if r.value.hasSuffix("°") { return say(pen, r.value + r.unit, x, y, size, room: room) }
        let cut: Cut = small ? .italic : .regular, unit = small ? r.unit.lowercased() : r.unit
        let k: CGFloat = small ? 0.86 : 0.68, gap = size * 0.24
        let a = pen.width(r.value, size: size, cut: weight(.regular, size)), b = pen.width(unit, size: size * k, cut: cut)
        let z = min(1, room / (a + gap + b)), left = x - (a + gap + b) * z / 2
        say(pen, r.value, left + a * z / 2, y, size * z)
        say(pen, unit, left + (a + gap + b / 2) * z, y, size * k * z, cut, ink: t.soft)
    }

    private func icon(_ pen: Pen, _ name: String, _ x: CGFloat, _ y: CGFloat, _ size: CGFloat) {
        let box = CGRect(x: x - size / 2, y: y - size / 2, width: size, height: size)
        pen.image("wx-\(name)-\(light ? "dark" : "light")", in: box, opacity: dimmed ? 0.6 : 1, angle: 0, about: .zero)
    }

    private func divider(_ pen: Pen, _ x: CGFloat, _ y0: CGFloat, _ y1: CGFloat) {
        pen.stroke(.line([CGPoint(x: x, y: y0), CGPoint(x: x, y: y1)]), t.faint.fade(0.8), 0.6, round: false)
        if light { pen.stroke(.line([CGPoint(x: x + 0.6, y: y0), CGPoint(x: x + 0.6, y: y1)]), Ink(0xFFFFFF, 0.8), 0.5, round: false) }
    }

    // MARK: Complications

    private func top(_ pen: Pen, _ c: Item) {
        guard c.metric != .none else { return }
        let y: CGFloat = face == .horizon ? 78 : 67.5
        // With the emblem below it, the top complication has the whole space under twelve o'clock.
        let big = face != .horizon
        switch c.metric {
        case .digitalTime: say(pen, c.read.value, 100, big ? y + 1.5 : y, big ? 30 : 28, graded: !dimmed)
        case .date: say(pen, c.read.label + " " + c.read.value, 100, big ? y - 0.5 : y - 1, big ? 21 : 20, graded: !dimmed)
        default:
            measure(pen, c, 100, big ? y - 5 : y - 7, big ? 23 : 21, 80)
            say(pen, c.read.label, 100, big ? y + 6.5 : y + 3.5, big ? 9 : 8, room: 74)
        }
    }

    private func subdial(_ pen: Pen, _ c: Item, _ o: CGPoint) {
        guard c.metric != .none else { return }
        let r = c.read

        if c.metric == .rings, let rings = data.rings, rings.count == 3, r.value != "--%" {
            let inks = [Ink(0xF4335A), Ink(0x8FE01E), Ink(0x2FD6DE)]
            for (i, share) in rings.enumerated() {
                let radius = 25.5 - CGFloat(i) * 7
                pen.stroke(.circle(o, radius), inks[i].fade(0.22), 5, round: false)
                let end = min(max(share, 0.01), 1) * 360
                let path = stride(from: 0.0, to: end, by: 6).map { polar($0, radius, o) } + [polar(end, radius, o)]
                pen.stroke(.line(path), inks[i].fade(dimmed ? 0.6 : 1), 5, round: true)
            }
            return
        }

        if let f = r.fraction, c.metric != .daylight {
            for i in 0..<60 {
                let a = Double(i) * 6 + 3, on = Double(i) / 60 < f
                let off = light ? Ink(0x8D8A84, 0.85) : t.faint.fade(0.45)
                pen.stroke(.line([polar(a, 29.6, o), polar(a, 25.4, o)]), on ? t.accent : off, 2.25, round: false)
                if on, !dimmed {      // a lit outer edge on each enamel block
                    pen.stroke(.line([polar(a, 29.6, o), polar(a, 28.7, o)]), Ink(0xFFFFFF, 0.28), 2.25, round: false)
                }
            }
            for i in 0..<12 { pen.stroke(.line([polar(Double(i) * 30, 29.8, o), polar(Double(i) * 30, 25.2, o)]), t.ink.fade(0.75), 0.7, round: false) }
            let unit = !r.unit.isEmpty
            say(pen, r.label, o.x, o.y - (unit ? 9.5 : 8), 9, room: 34)
            say(pen, r.value, o.x, o.y + (unit ? 8 : 10.5), 18.5, room: 42)
            say(pen, r.unit, o.x, o.y + 19.2, 9)
            return
        }

        ring(pen, o)
        if c.metric == .wind {
            say(pen, r.label, o.x, o.y - 12.8, 12.5, room: 34)
            measure(pen, c, o.x, o.y + 21, 12.5, 40, small: true)
        } else if let s = r.symbol {
            say(pen, r.value + r.unit, o.x, o.y - 5.6, 16.5, room: 44)
            pen.stroke(.line([CGPoint(x: o.x - 16, y: o.y - 0.4), CGPoint(x: o.x + 16, y: o.y - 0.4)]), t.faint.fade(0.7), 0.5, round: false)
            icon(pen, s, o.x, o.y + 12, 25)
        } else {
            let unit = !r.unit.isEmpty && !r.value.hasSuffix("°")
            say(pen, r.label, o.x, o.y - (unit ? 9.5 : 8), 8.5, room: 40)
            say(pen, r.value, o.x, o.y + (unit ? 8 : 10.5), 18.5, room: 46)
            if unit { say(pen, r.unit, o.x, o.y + 19.2, 8.5) }
        }
    }

    /// Whether an arrow is on this face at all.
    var showsWindArrow: Bool {
        switch face {
        case .touring: return config[face, .left] == .wind || config[face, .right] == .wind
        case .classic: return config[face, .left] == .wind
        case .chrono: return slots.contains { config[face, $0] == .wind }
        default: return false
        }
    }

    /// The wind arrows, kept apart so they can turn without redrawing the rest.
    /// With a heading, the arrow shows where the wind is around you, and a gold mark shows north.
    func drawWind(_ pen: Pen, now: Date, heading: Double?) {
        if face == .chrono {
            var small = self
            small.inset = dimmed ? false : !silver
            for (slot, o) in Self.dials where slots.contains(slot) && config[face, slot] == .wind {
                small.wind(ScaledPen(pen: pen, o: o, k: Self.dialScale), o, item(slot, now), heading)
            }
            return
        }
        let places: [(Slot, CGPoint)] = face == .touring
            ? [(.left, CGPoint(x: 50.5, y: 143)), (.right, CGPoint(x: 149.5, y: 143))]
            : face == .classic ? [(.left, CGPoint(x: 42, y: 118))] : []
        for (slot, o) in places where config[face, slot] == .wind { wind(pen, o, item(slot, now), heading) }
    }

    private func wind(_ pen: Pen, _ o: CGPoint, _ c: Item, _ heading: Double?) {
        guard let from = c.read.bearing else { return }
        let turn = heading ?? 0
        arrow(pen, o, from - turn)
        pen.fill(.polygon([polar(-turn, 25.4, o), polar(-turn - 6, 30.4, o), polar(-turn + 6, 30.4, o)]), t.gold)
    }

    private func ring(_ pen: Pen, _ o: CGPoint) {
        let ink = dimmed ? t.faint : light ? Ink(0x55534F) : Ink(0xE9E6DF)
        pen.stroke(.circle(o, 29.7), ink.fade(0.85), 0.5, round: false)
        for i in 0..<60 {
            let a = Double(i) * 6, big = i % 5 == 0
            pen.stroke(.line([polar(a, 29.7, o), polar(a, big ? 26 : 27.7, o)]), ink.fade(big ? 1 : 0.8), i % 15 == 0 ? 1.3 : big ? 1 : 0.45, round: false)
        }
    }

    private func cell(_ pen: Pen, _ c: Item, _ x: CGFloat, _ upper: CGFloat, _ lower: CGFloat, _ room: CGFloat) {
        guard c.metric != .none else { return }
        if c.metric == .temperature { return say(pen, c.read.value + c.read.unit, x, lower - 3.4, 15.5, room: room) }
        say(pen, c.read.label, x, upper, 10.2, room: room)
        measure(pen, c, x, lower, 14, room)
    }

    private func window(_ pen: Pen, _ c: Item) {
        guard c.metric != .none else { return }
        if c.metric == .date { return say(pen, c.read.value, 174, 124, 17.5) }
        say(pen, c.read.label, 174, 115.6, 6.2, room: 21)
        say(pen, c.read.value, 174, 125.4, 11.5, room: 22)
    }

    private func pill(_ pen: Pen, _ a: Item, _ b: Item) {
        let shown = [a, b].filter { $0.metric != .none }
        for (i, c) in shown.enumerated() {
            let x: CGFloat = shown.count == 1 ? 100 : (i == 0 ? 78 : 134)
            if let s = c.read.symbol {
                icon(pen, s, x - 17, 189.5, 21)
                say(pen, c.read.value + c.read.unit, x + 12, 195, 15, room: 34)
            } else {
                cell(pen, c, x, 187.2, 200.6, i == 0 && shown.count == 2 ? 54 : 38)
            }
        }
        if shown.count == 2 { divider(pen, 112, 180.5, 200) }
    }

    private func bottom(_ pen: Pen, _ c: Item, _ now: Date) {
        guard c.metric != .none else { return }
        guard c.metric == .daylight, let rise = data.sunrise, let set = data.sunset, c.read.value != "--" else {
            say(pen, c.read.label, 100, 197, 9.5, room: 70)
            measure(pen, c, 100, 211, 15, 72)
            return
        }
        let wide: CGFloat = face == .horizon ? 65 : 55, apex: CGFloat = face == .horizon ? 190 : 187
        func curve(_ k: Double) -> CGPoint {
            CGPoint(x: 100 + wide * (2 * k - 1), y: 212 - (212 - apex) * 4 * k * (1 - k))
        }
        let k = now.timeIntervalSince(rise) / max(set.timeIntervalSince(rise), 1), up = k > 0 && k < 1
        // Gold that is brightest at the sun and fades along the horizon.
        for i in 0..<48 {
            let a = Double(i) / 48, b = Double(i + 1) / 48, mid = (a + b) / 2
            let near = up ? max(0, 1 - abs(mid - k) * 1.5) : 0
            let path = [curve(a), curve(b)]
            pen.stroke(.line(path), t.gold.fade(0.30 + 0.65 * near), 1.7, round: false)
            if near > 0.35, !dimmed { pen.stroke(.line(path), Ink(0xFFF3CF, (near - 0.35) * 0.9), 0.6, round: false) }
        }
        for end in [0.0, 1.0] { pen.fill(.circle(curve(end), 1.3), t.gold.fade(0.5)) }
        if up {
            let p = curve(k)
            if !dimmed {
                pen.glow(p, 15, t.gold.fade(0.55))
                pen.glow(p, 7, Ink(0xFFE3A0, 0.8))
            }
            pen.fill(.circle(p, 3.3), t.gold)
            if !dimmed {
                pen.fill(.circle(CGPoint(x: p.x, y: p.y - 0.3), 2.5), Ink(0xFFDF94))
                pen.glow(CGPoint(x: p.x - 0.7, y: p.y - 0.9), 2, Ink(0xFFFFFF, 0.95))
            }
        }
        let x0: CGFloat = face == .horizon ? 65 : 72.5, x1: CGFloat = face == .horizon ? 135 : 127.5
        say(pen, Metric.clock(rise, calendar), x0, 210, 10.8)
        say(pen, Metric.clock(set, calendar), x1, 210, 10.8)
        if face != .horizon {
            say(pen, "SUNRISE", x0, 218.6, 7, ink: t.soft)
            say(pen, "SUNSET", x1, 218.6, 7, ink: t.soft)
        }
    }

    private func outerArc(_ pen: Pen, _ c: Item) {
        guard c.metric != .none else { return }
        let o = CGPoint(x: 100, y: 126), r = c.read
        func run(_ to: Double, _ radius: CGFloat) -> Outline {
            .line(stride(from: -50.0, to: to, by: 1.5).map { polar($0, radius, o) } + [polar(to, radius, o)])
        }
        if let f = r.fraction, f > 0.01 {
            let to = -50 + 100 * f
            pen.stroke(run(to, 109.5), t.accent, 3, round: false)
            if !dimmed {
                pen.stroke(run(to, 110.5), Ink(0xB9DAFF, 0.55), 0.8, round: false)
                pen.stroke(run(to, 108.4), Ink(0x0B3C92, 0.45), 0.8, round: false)
            }
        }
        if c.metric == .weekMiles {
            press(pen, "0", polar(-53.2, 107.6, o), 6.5, .bold, t.soft, nil, -53)
            press(pen, String(Int(config.goals.weekMiles)), polar(54.6, 107.6, o), 6.5, .bold, t.soft, nil, 54)
        }
        let name = c.metric == .weekMiles ? "WEEKLY CYCLING" : c.metric.title.uppercased()
        let unit = r.unit.isEmpty ? "" : (r.value.hasSuffix("°") ? "" : " ") + r.unit
        let words = c.metric == .digitalTime ? r.value : name + " · " + r.value + unit
        // Set the words along the arc, one letter at a time.
        let size: CGFloat = 9.6, gap: CGFloat = 0.55, radius: CGFloat = 113.6
        let widths = words.map { pen.width(String($0), size: size, cut: .regular) + gap }
        let fit = min(1, 138 / widths.reduce(0, +))
        var s = -widths.reduce(0, +) * fit / 2
        for (letter, w) in zip(words, widths) {
            let a = Double((s + w * fit / 2) / radius) * 180 / .pi
            if letter != " " { press(pen, String(letter), polar(a, radius, o), size * fit, .regular, t.ink, nil, a) }
            s += w * fit
        }
    }

    /// A faceted pointer toward where the wind comes from, with north up.
    private func arrow(_ pen: Pen, _ o: CGPoint, _ bearing: Double) {
        let tip = polar(bearing, 12, o), neck = polar(bearing, 0.5, o), end = polar(bearing + 180, 12, o)
        func at(_ along: Double, _ across: Double) -> CGPoint {
            let p = polar(bearing, along, o)
            return CGPoint(x: p.x + cos(bearing * .pi / 180) * across, y: p.y + sin(bearing * .pi / 180) * across)
        }
        let left = at(-1.6, -4.6), right = at(-1.6, 4.6)
        if !dimmed {
            func low(_ p: CGPoint) -> CGPoint { CGPoint(x: p.x + 0.9, y: p.y + 1.3) }
            pen.fill(.polygon([tip, right, neck, left].map(low)), Ink(0, light ? 0.22 : 0.6))
        }
        let bright = dimmed ? t.accent : Ink(0x5FA6FF), deep = dimmed ? t.accent.fade(0.7) : Ink(0x1552CF)
        // Whichever side faces the light, up and to the left, is the bright one.
        let sunny = cos(bearing * .pi / 180) * 0.55 + sin(bearing * .pi / 180) * 0.835 > 0
        pen.fill(.polygon([at(0.8, -1.1), end, at(0.8, 0)]), sunny ? bright : deep)
        pen.fill(.polygon([at(0.8, 1.1), end, at(0.8, 0)]), sunny ? deep : bright)
        pen.fill(.polygon([tip, left, neck]), sunny ? bright : deep)
        pen.fill(.polygon([tip, right, neck]), sunny ? deep : bright)
    }

    // MARK: Hands

    /// Where the Christmas lights hang, clockwise from one o'clock.
    private static let bulbs: [(CGFloat, CGFloat)] = [(128.9, 10.2), (161.2, 11.9), (185.8, 32.2), (190.9, 65.5), (189.9, 93.9), (189.5, 118.0), (189.9, 142.1), (190.9, 170.5), (188.4, 206.4), (165.0, 230.6), (131.0, 233.8), (100.0, 233.5), (69.0, 233.8), (35.0, 230.6), (11.6, 206.4), (9.1, 170.5), (10.1, 142.1), (10.5, 118.0), (10.1, 93.9), (9.1, 65.5), (14.2, 32.2), (38.7, 11.9), (71.1, 10.2)]

    /// Moving decoration, drawn under the hands: Christmas lights and snow, New Year's glints and fireworks.
    func drawEffects(_ pen: Pen, now: Date) {
        guard face.holiday else { return }
        let t = now.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 86_400)
        if face == .christmas {
            if config.lights != "off" {
                let colors = ["red", "gold", "blue", "white", "green"]
                for (i, p) in Self.bulbs.enumerated() {
                    let name = config.lights == "warm" ? "warm" : colors[i % colors.count]
                    let twinkle = 0.74 + 0.26 * sin(t * 1.7 + Double(i) * 2.1)
                    pen.image("bulb-" + name, in: CGRect(x: p.0 - 8, y: p.1 - 8, width: 16, height: 16), opacity: dimmed ? 0.4 : twinkle, angle: 0, about: .zero)
                }
            }
            if config.snow, !dimmed {
                for k in 0..<34 {
                    let a = Double(k)
                    let x = 22 + (a * 61.8).truncatingRemainder(dividingBy: 156) + 3.5 * sin(t * 0.55 + a)
                    let speed = 5.5 + (a * 3.7).truncatingRemainder(dividingBy: 6)
                    let y = (a * 37.3 + t * speed).truncatingRemainder(dividingBy: 236) + 4
                    let r = 0.45 + (a * 0.37).truncatingRemainder(dividingBy: 0.75)
                    pen.fill(.circle(CGPoint(x: x, y: y), r), Ink(0xFFFFFF, 0.42 + (a * 0.21).truncatingRemainder(dividingBy: 0.45)))
                }
            }
        } else if !dimmed {
            if config.sparkle {
                pen.image("newyear-sparkle", in: CGRect(origin: .zero, size: Self.size), opacity: 0.38 + 0.38 * sin(t * 1.3), angle: 0, about: .zero)
            }
            if config.fireworks, let since = Holiday.sinceMidnight(now, calendar) {
                let inks: [UInt32] = [0xFFD98A, 0xFFFFFF, 0x9CC4FF, 0xFF8A8A]
                for burst in 0..<24 {
                    let b = Double(burst), age = since - b * 3.6
                    guard age > 0, age < 2.6 else { continue }
                    let u = age / 2.6, reach = 38 * (1 - (1 - u) * (1 - u)), fade = 1 - u * u
                    let cx = 40 + (b * 73.1).truncatingRemainder(dividingBy: 120), cy = 44 + (b * 41.7).truncatingRemainder(dividingBy: 110)
                    for spoke in 0..<18 {
                        let angle = Double(spoke) * 20 + b * 11, rad = angle * .pi / 180
                        let p = CGPoint(x: cx + sin(rad) * reach, y: cy - cos(rad) * reach + 8 * u * u)
                        pen.fill(.circle(p, 1.15 - 0.5 * u), Ink(inks[burst % inks.count], fade))
                    }
                }
            }
        }
    }

    func drawHands(_ pen: Pen, now: Date) {
        let c = calendar.dateComponents([.hour, .minute, .second, .nanosecond], from: now)
        let sec = Double(c.second ?? 0) + Double(c.nanosecond ?? 0) / 1e9
        let minute = Double(c.minute ?? 0) + (dimmed ? 0 : sec / 60)
        let hour = Double((c.hour ?? 0) % 12) + minute / 60
        let tone = light ? "navy" : face.holiday && !dimmed ? "gold" : "silver", o = Self.center
        func part(_ name: String, _ w: CGFloat, _ up: CGFloat, _ down: CGFloat, _ angle: Double, _ opacity: Double = 1, drop: CGFloat = 0) {
            // Shadows always fall the same way, down and to the right, whichever way the hand points.
            let p = CGPoint(x: o.x + drop * 0.62, y: o.y + drop)
            pen.image(name, in: CGRect(x: p.x - w / 2, y: p.y - up, width: w, height: up + down), opacity: opacity, angle: angle, about: p)
        }
        let strength = dimmed ? 0.72 : 1
        func hand(_ name: String, _ reach: CGFloat, _ angle: Double, _ drop: CGFloat) {
            if !dimmed { part(name + "-shadow", 16, reach + 6, 6, angle, light ? 0.62 : 1, drop: drop) }
            // Each hand is rendered lit from either side; blending them makes the facets catch the light as it turns.
            let rad = angle * .pi / 180
            let facing: Double = 0.2 * cos(rad) + 0.98 * sin(rad)
            let raw: Double = min(max(0.5 - 0.5 * facing, 0.0), 1.0)
            let k: Double = raw * raw * (3.0 - 2.0 * raw)
            part("\(name)-\(tone)-a", 16, reach + 6, 6, angle, strength)
            part("\(name)-\(tone)-b", 16, reach + 6, 6, angle, strength * k)
        }
        hand("hour", 66, hour * 30, 2.6)
        hand("minute", 95, minute * 6, 3.4)
        if !dimmed { part("hub-shadow", 20, 10, 10, 0, light ? 0.7 : 1, drop: 1.9) }
        part("hub-\(tone)", 20, 10, 10, 0, strength)
        if !dimmed, config.showSeconds {
            // Eight small steps a second, like a mechanical movement.
            let a = (sec * 8).rounded(.down) / 8 * 6
            part("second-shadow", 8, 90, 30, a, light ? 0.6 : 1, drop: 3.8)
            // Blue clashes with the red dial, so its second hand is steel.
            part(redDial || face.holiday ? "red-second" : "second", 8, 90, 30, a)
            part(redDial || face.holiday ? "red-cap" : "cap", 12, 6, 6, 0)
        }
    }

    // MARK: Touch areas

    /// Where to press and hold to change a complication.
    func area(_ slot: Slot) -> CGRect {
        func around(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat) -> CGRect {
            CGRect(x: x - w / 2, y: y - h / 2, width: w, height: h)
        }
        if face.holiday { return around(slot == .left ? 54 : 146, 120, 46, 36) }
        if face == .chrono, let dial = Self.dials.first(where: { $0.0 == slot }) { return around(dial.1.x, dial.1.y, 46, 46) }
        if face == .pilot, slots.contains(.left) {
            return slot == .left ? around(61, 118, 42, 34) : slot == .right ? around(139, 118, 42, 34) : around(100, 177, 56, 34)
        }
        if face == .pilot || face == .diver, let i = slots.firstIndex(of: slot) {
            let n = slots.count, wide: CGFloat = n == 1 ? 60 : n == 2 ? 94 : (face == .pilot ? 120 : 112), each = wide / CGFloat(n)
            return around(100 - wide / 2 + each * (CGFloat(i) + 0.5), face == .pilot ? 177 : 176, each, 36)
        }
        switch slot {
        case .top: return around(100, face == .horizon ? 69 : 58, 90, 34)
        case .left: return face == .classic ? around(42, 118, 66, 66) : around(50.5, 143, 64, 64)
        case .right: return around(149.5, 143, 64, 64)
        case .bottom: return around(100, 202, 120, 42)
        case .window: return around(174, 118, 48, 44)
        case .pillLeft: return around(74, 190, 72, 40)
        case .pillRight: return around(136, 190, 48, 40)
        case .arc: return around(100, 18, 170, 36)
        case .cellLeft: return around(45, 165, 50, 34)
        case .cellMiddle: return around(100, 165, 54, 34)
        case .cellRight: return around(155, 165, 50, 34)
        }
    }

    /// Angle in degrees clockwise from twelve.
    private func polar(_ a: Double, _ r: CGFloat, _ c: CGPoint) -> CGPoint {
        CGPoint(x: c.x + sin(a * .pi / 180) * r, y: c.y - cos(a * .pi / 180) * r)
    }
}
