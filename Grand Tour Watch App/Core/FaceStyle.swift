import Foundation

enum FaceStyle: String, CaseIterable, Codable, Identifiable {
    case touring, classic, horizon, pilot, chrono, diver, christmas, newyear
    var id: String { rawValue }
    var title: String { self == .newyear ? "New Year's" : rawValue.capitalized }
    var holiday: Bool { self == .christmas || self == .newyear }

    /// The complication positions on this face, in editor order.
    var slots: [Slot] {
        switch self {
        case .touring: return [.top, .left, .right, .bottom]
        case .classic: return [.top, .left, .window, .pillLeft, .pillRight]
        case .horizon: return [.arc, .top, .cellLeft, .cellMiddle, .cellRight, .bottom]
        case .pilot: return [.cellLeft, .cellMiddle, .cellRight, .left, .right, .bottom]
        case .chrono: return [.left, .right, .bottom]
        case .diver: return [.cellLeft, .cellMiddle, .cellRight]
        case .christmas, .newyear: return [.left, .right]
        }
    }

    /// Pilot, Chrono and Diver let the wearer choose one, two or three data fields.
    var choosesFields: Bool { self == .pilot || self == .chrono || self == .diver || holiday }
    var standardFields: Int { self == .chrono ? 3 : 2 }
    var mostFields: Int { holiday ? 2 : 3 }

    func standard(_ slot: Slot) -> Metric {
        switch (self, slot) {
        case (.pilot, .cellLeft), (.diver, .cellLeft), (.pilot, .left): return .temperature
        case (.pilot, .cellMiddle), (.diver, .cellMiddle), (.pilot, .right): return .wind
        case (.pilot, .cellRight), (.diver, .cellRight), (.pilot, .bottom): return .rainTiming
        case (.chrono, .left): return .wind
        case (.christmas, .left): return .temperature
        case (.christmas, .right): return .wind
        case (.newyear, .left): return .newYear
        case (.newyear, .right): return .temperature
        case (.chrono, .right): return .temperature
        case (.chrono, .bottom): return .rideWindow
        case (.pilot, .top), (.chrono, .top), (.diver, .top), (.christmas, .top), (.newyear, .top): return .none
        case (_, .top): return .digitalTime
        case (.touring, .left): return .wind
        case (.touring, .right): return .temperature
        case (_, .bottom): return .daylight
        case (.classic, .left): return .rain
        case (.classic, .window): return .date
        case (.classic, .pillLeft): return .temperature
        case (.classic, .pillRight): return .wind
        case (.horizon, .arc): return .battery
        case (.horizon, .cellLeft): return .temperature
        case (.horizon, .cellMiddle): return .wind
        case (.horizon, .cellRight): return .rain
        default: return .none
        }
    }
}

enum Slot: String, Codable, Identifiable {
    case top, left, right, bottom, window, pillLeft, pillRight, arc, cellLeft, cellMiddle, cellRight
    var id: String { rawValue }
    var title: String {
        switch self {
        case .top: return "Top"
        case .left: return "Left dial"
        case .right: return "Right dial"
        case .bottom: return "Bottom"
        case .window: return "Right window"
        case .pillLeft: return "Lower left"
        case .pillRight: return "Lower right"
        case .arc: return "Outer arc"
        case .cellLeft: return "Row, left"
        case .cellMiddle: return "Row, middle"
        case .cellRight: return "Row, right"
        }
    }
}

/// Dial colors. Each face lists its own, the original first.
enum DialColor: String, CaseIterable, Codable, Identifiable {
    case black, red, blue, green, silver
    var id: String { rawValue }
    var title: String { rawValue.capitalized }
}

extension FaceStyle {
    var colors: [DialColor] {
        switch self {
        case .touring: return [.black, .red, .blue, .green, .silver]
        case .classic: return [.silver, .black, .red, .blue, .green]
        case .horizon, .diver, .newyear: return [.blue, .black, .red, .green, .silver]
        case .christmas: return [.green, .red, .blue, .black, .silver]
        case .pilot, .chrono: return [.black, .red, .blue, .green, .silver]
        }
    }
}

/// The user's choices. Anything not chosen falls back to the original design.
struct FaceConfig: Codable, Equatable {
    var chosen: [String: Metric] = [:]
    var goals = Goals()
    var timers = Timers()
    var showSeconds = true
    var windFollowsCompass = true
    var touringColor = DialColor.black
    var classicColor = DialColor.silver
    var horizonColor = DialColor.blue
    var showEmblem = true
    /// Colors and field counts of the newer faces, by face name.
    var moreColors: [String: DialColor] = [:]
    var fieldCounts: [String: Int] = [:]
    /// Pilot's three fields: around the center, not in a row.
    var pilotAround = false
    /// Christmas lights: multi, warm or off.
    var lights = "multi"
    var snow = true
    var fireworks = true
    var sparkle = true

    init() {}

    /// Settings saved by an earlier version keep working when a new one is added.
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        chosen = (try? c.decode([String: Metric].self, forKey: .chosen)) ?? [:]
        // Weekly cycling is no longer offered; a place that showed it goes back to that place's usual reading.
        chosen = chosen.filter { $0.value != .weekMiles }
        goals = (try? c.decode(Goals.self, forKey: .goals)) ?? Goals()
        timers = (try? c.decode(Timers.self, forKey: .timers)) ?? Timers()
        showSeconds = (try? c.decode(Bool.self, forKey: .showSeconds)) ?? true
        windFollowsCompass = (try? c.decode(Bool.self, forKey: .windFollowsCompass)) ?? true
        touringColor = (try? c.decode(DialColor.self, forKey: .touringColor)) ?? .black
        classicColor = (try? c.decode(DialColor.self, forKey: .classicColor)) ?? .silver
        horizonColor = (try? c.decode(DialColor.self, forKey: .horizonColor)) ?? .blue
        showEmblem = (try? c.decode(Bool.self, forKey: .showEmblem)) ?? true
        moreColors = (try? c.decode([String: DialColor].self, forKey: .moreColors)) ?? [:]
        fieldCounts = (try? c.decode([String: Int].self, forKey: .fieldCounts)) ?? [:]
        pilotAround = (try? c.decode(Bool.self, forKey: .pilotAround)) ?? false
        lights = (try? c.decode(String.self, forKey: .lights)) ?? "multi"
        snow = (try? c.decode(Bool.self, forKey: .snow)) ?? true
        fireworks = (try? c.decode(Bool.self, forKey: .fireworks)) ?? true
        sparkle = (try? c.decode(Bool.self, forKey: .sparkle)) ?? true
    }

    subscript(_ face: FaceStyle, _ slot: Slot) -> Metric {
        get { chosen["\(face.rawValue).\(slot.rawValue)"] ?? face.standard(slot) }
        set { chosen["\(face.rawValue).\(slot.rawValue)"] = newValue }
    }
    func color(_ face: FaceStyle) -> DialColor {
        let chosen: DialColor
        switch face {
        case .touring: chosen = touringColor
        case .classic: chosen = classicColor
        case .horizon: chosen = horizonColor
        default: chosen = moreColors[face.rawValue] ?? face.colors[0]
        }
        return face.colors.contains(chosen) ? chosen : face.colors[0]
    }
    mutating func setColor(_ color: DialColor, for face: FaceStyle) {
        switch face {
        case .touring: touringColor = color
        case .classic: classicColor = color
        case .horizon: horizonColor = color
        default: moreColors[face.rawValue] = color
        }
    }
    /// How many data fields a face shows.
    func fields(_ face: FaceStyle) -> Int {
        guard face.choosesFields else { return face.slots.count }
        return min(max(fieldCounts[face.rawValue] ?? face.standardFields, 1), face.mostFields)
    }
    mutating func setFields(_ count: Int, for face: FaceStyle) { fieldCounts[face.rawValue] = count }
    /// The positions in use. A hidden field keeps its choice for when it comes back.
    func slots(_ face: FaceStyle) -> [Slot] {
        let n = fields(face)
        switch face {
        case .chrono: return n == 1 ? [.bottom] : n == 2 ? [.left, .right] : [.left, .right, .bottom]
        case .pilot where n == 3 && pilotAround: return [.left, .right, .bottom]
        case .pilot, .diver: return Array([Slot.cellLeft, .cellMiddle, .cellRight].prefix(n))
        case .christmas, .newyear: return n == 1 ? [.left] : [.left, .right]
        default: return face.slots
        }
    }
    mutating func reset(_ face: FaceStyle) {
        for slot in face.slots { chosen["\(face.rawValue).\(slot.rawValue)"] = nil }
    }
}
