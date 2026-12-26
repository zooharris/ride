import SwiftUI

/*
 The pictures mode (brief of 10 Dec, late night, section 1). The watch app started by the build machine in Apple's
 watch simulator with the launch arguments "-CockpitPictures <screen> -CockpitLook <look>" shows that one screen from
 fixed sample data, with no phone, so that a picture can be taken of every screen in every look on the smallest and the
 largest watch (scripts/watchPictures.sh). A rider cannot reach it: launch arguments are given only by Apple's tools.

 The map's sample is real OpenStreetMap road data for a dense suburb (Reston, Virginia: cul-de-sacs, office parking,
 the Dulles Toll Road and the W&OD trail), saved by scripts/watchSampleMap.ts with the phone's own road code, and a
 route found along its roads (PictureMap.json; map data © OpenStreetMap contributors, credited in Cockpit's notices).
 */
enum Pictures {
    /// The screen asked for, if the app was started in pictures mode.
    static var request: (screen: String, look: String)? {
        guard let s = UserDefaults.standard.string(forKey: "CockpitPictures"), !s.isEmpty else { return nil }
        return (s, UserDefaults.standard.string(forKey: "CockpitLook") ?? "black")
    }

    /// Every screen the run takes a picture of.
    static let screens = ["splash", "ready", "ready-iphone", "ready-loaded", "ready-today", "ready-free", "ready-workout", "ready-route",
                          "ready-long", "ready-routes", "ready-profiles", "ready-with", "ready-open", "ready-away", "key", "four", "two", "one", "workout", "turn",
                          "map-middle", "map-near", "map-far", "map-noroute", "map-zoom",
                          "map-middle-a", "map-middle-b", "map-near-a", "map-near-b", "car", "carturn", "paused",
                          // 11 Dec (afternoon): a named main street, a side street and a dense neighborhood, at each zoom,
                          // with a route and without; off route; back to start.
                          "map-main-far", "map-main-middle", "map-main-near", "map-main-far-route", "map-main-middle-route", "map-main-near-route",
                          "map-side-far", "map-side-middle", "map-side-near", "map-side-far-route", "map-side-middle-route", "map-side-near-route",
                          "map-hood-far", "map-hood-middle", "map-hood-near", "map-hood-far-route", "map-hood-middle-route", "map-hood-near-route",
                          "map-soap-far", "map-soap-middle", "map-soap-near", "map-soap-far-route", "map-soap-middle-route", "map-soap-near-route",
                          "map-off", "map-back",
                          "confirmend", "waiting", "wristdown", "remote", "music", "chooser", "summary", "check",
                          "zone1", "zone2", "zone3", "zone4", "zone5", "zone6", "zone7", "nozone", "radarlost", "wristdown-workout", "wristdown-map", "remote-paused",
                          "caroff", "key-nomusic", "map-middle-nomusic"]

    struct Sample: Decodable {
        struct Scene: Decodable {
            var pos: [Double]; var inM: Double?; var along: Double?; var trail: [[Double]]
            /// The scenes added 11 Dec (afternoon) carry their own route and turn.
            var route: [[Double]]?; var turn: Turn?
        }
        struct Turn: Decodable { var kind: String; var road: String? }
        var place: String
        var roads: RoadSet
        var route: [[Double]]
        var turn: Turn
        var scenes: [String: Scene]
    }
    static func sample() -> Sample? {
        guard let url = Bundle.main.url(forResource: "PictureMap", withExtension: "json"), let d = try? Data(contentsOf: url) else { return nil }
        return try? JSONDecoder().decode(Sample.self, from: d)
    }

    @MainActor
    static func load(_ p: (screen: String, look: String), into m: RideModel) {
        var screen = p.screen
        let look = p.look
        // The two ways of naming streets, to compare: "map-middle-a", "map-near-b" and so on.
        if screen.hasSuffix("-a") || screen.hasSuffix("-b") { m.nameVariant = String(screen.suffix(1)); screen = String(screen.dropLast(2)) }
        let map = sample()
        var f: [String: Any] = [
            "v": 1, "at": Date().timeIntervalSince1970 * 1000, "seq": 1, "st": "recording", "pr": false, "im": true,
            "rt": 4362, "el": 4710, "d": 37980, "sp": 8.2, "pw": 248, "hr": 152, "cad": 88, "lap": 4, "mv": true,
            "z": ["by": "power", "n": 4, "name": "Threshold", "col": "#FFC53D"] as [String: Any],
            "prof": "Winter",
            "lk": ["m": look, "red": look == "red"] as [String: Any],
            "wp": [["id": "w-key", "kind": "key", "f": ["p3", "hr", "spd"]] as [String: Any], ["id": "w-workout", "kind": "workout", "f": [String]()] as [String: Any],
                   ["id": "w-turn", "kind": "turn", "f": [String]()] as [String: Any], ["id": "w-map", "kind": "map", "f": [String]()] as [String: Any],
                   ["id": "w-four", "kind": "four", "f": ["ep", "hr", "cad", "dist"]] as [String: Any], ["id": "w-two", "kind": "two", "f": ["p3", "hr"]] as [String: Any],
                   ["id": "w-one", "kind": "one", "f": ["p3"]] as [String: Any],
                   ["id": "w-music", "kind": "music", "f": [String]()] as [String: Any]],
            // As the phone sends them (src/watch/pages.ts, watchFieldValues): name, reading, unit, short caption.
            "fv": ["p3": ["Power · 3 s", "248", "W", "Power · 3 s"], "hr": ["Heart rate", "152", "bpm", "HR"], "spd": ["Speed", "18.4", "mph", "Speed"],
                   "ep": ["Effective Power", "214", "W", "Eff. power"], "cad": ["Cadence", "88", "rpm", "Cad"], "dist": ["Distance", "23.6", "mi", "Dist"]],
            "fl": [["p3", "Power · 3 s"], ["power", "Power"], ["np", "Weighted power"], ["ep", "Effective Power"], ["hr", "Heart rate"], ["spd", "Speed"], ["cad", "Cadence"], ["dist", "Distance"], ["asc", "Climbing"]],
            "rl": 12350, "eta": 11 * 60 + 42,
            "mu": ["t": "Bicycle Race", "a": "Queen", "p": true, "v": 0.6, "ok": true] as [String: Any],
            "rdy": ["wk": ["name": "Endurance ride", "mins": 60, "shape": [[0.15, 0.55], [0.5, 0.7], [0.15, 0.85], [0.2, 0.5]]] as [String: Any], "rt": ["name": "River loop", "m": 13035] as [String: Any]] as [String: Any],
        ]
        var page: String?
        var route: [[Double]] = [], trail: [[Double]] = []
        let turnRoad = map?.turn.road ?? "Sunset Hills Rd"
        func useScene(_ name: String, withRoute: Bool) {
            guard let s = map?.scenes[name] else { return }
            f["pos"] = s.pos
            if withRoute {
                f["rid"] = "sample"
                route = s.route ?? map?.route ?? []
                let road = s.turn?.road ?? turnRoad, kind = s.turn?.kind ?? map?.turn.kind ?? "left"
                if let d = s.inM { f["tn"] = ["id": 3, "kind": kind, "inM": d, "road": road, "words": "Turn onto \(road)", "near": d <= 400] as [String: Any] }
            } else {
                f.removeValue(forKey: "rl"); f.removeValue(forKey: "eta")
                if let start = s.trail.first { f["ptr"] = start }
            }
            trail = s.trail
        }
        switch screen {
        case "workout", "carturn", "turn", "wristdown-workout":
            f["wk"] = ["i": 2, "n": 4, "dur": 720, "name": "Sweet spot 3 × 12", "step": "Sweet spot", "low": 232, "high": 248, "unit": "W", "left": 437, "totalLeft": 2140, "standing": "on", "next": "Recovery · 4:00", "held": false, "done": false] as [String: Any]
            f["tn"] = ["id": 3, "kind": "left", "inM": screen == "workout" ? 180 : 320, "road": turnRoad, "words": "Left onto \(turnRoad)", "near": true] as [String: Any]
            page = screen == "turn" ? "w-turn" : "w-workout"
        case "map-middle", "map-middle-nomusic": useScene("middle", withRoute: true); page = "w-map"
        case "map-near": useScene("near", withRoute: true); page = "w-map"
        case "map-far": useScene("middle", withRoute: true); page = "w-map"; m.pictureZoom = .far; m.pictureScale = true
        case "map-zoom": useScene("middle", withRoute: true); page = "w-map"; m.pictureZoom = .near; m.pictureScale = true
        case "map-noroute": useScene("noroute", withRoute: false); page = "w-map"
        case "map-off":
            // Off route: the rider on South Lakes Drive, the way back to the route a little ahead.
            useScene("main", withRoute: true); page = "w-map"; m.pictureZoom = .middle
            f["off"] = true
            if route.count > 8 { f["ptr"] = route[8] }
        case "map-back": useScene("main", withRoute: false); page = "w-map"; m.pictureZoom = .middle; m.backToStart = true
        case let s where s.hasPrefix("map-") && s.split(separator: "-").count >= 3:
            // "map-<scene>-<zoom>" and "map-<scene>-<zoom>-route" (11 Dec, afternoon).
            let parts = s.split(separator: "-").map(String.init)
            if map?.scenes[parts[1]] != nil, let z = ["far": MapZoom.far, "middle": .middle, "near": .near][parts[2]] {
                useScene(parts[1], withRoute: parts.count > 3 && parts[3] == "route"); page = "w-map"; m.pictureZoom = z
            }
        case "four": page = "w-four"
        case "two": page = "w-two"
        case "one": page = "w-one"
        case "key", "key-nomusic": page = "w-key"
        // The key numbers in each zone's color, and with none (25 Dec, for the edge beside the clock).
        case "zone1", "zone2", "zone3", "zone4", "zone5", "zone6", "zone7":
            let n = Int(String(screen.last!))!
            f["z"] = ["by": "power", "n": n, "name": ["Recovery", "Endurance", "Tempo", "Threshold", "VO2max", "Anaerobic", "Sprint"][n - 1],
                      "col": ["#d3dcec", "#3B8FFF", "#2EE6A6", "#FFC53D", "#FF9636", "#FF4D6A", "#D17BFF"][n - 1]] as [String: Any]
            page = "w-key"
        case "nozone": f.removeValue(forKey: "z"); page = "w-key"
        case "wristdown-map": useScene("middle", withRoute: true); page = "w-map"
        default: break
        }
        if screen == "caroff" { f["off"] = true }
        if screen.hasSuffix("-nomusic") { f["mu"] = ["t": "Bicycle Race", "a": "Queen", "p": false, "v": 0.6, "ok": true] as [String: Any] }
        if ["car", "carturn", "caroff"].contains(screen) { f["car"] = ["eta": 6, "n": 2, "lit": 5] as [String: Any] }
        if screen == "paused" || screen == "confirmend" || screen == "remote-paused" { f["st"] = "paused"; f["mv"] = false }
        if screen == "remote-paused" { f["lt"] = ["set": "Day"] as [String: Any] }
        if ["splash", "summary"].contains(screen) || screen.hasPrefix("ready") {
            f["st"] = "idle"
            if screen == "summary" { f["fin"] = ["at": Date().timeIntervalSince1970 * 1000, "how": "saved", "im": true, "rt": 4362, "d": 37980, "asc": 378, "pw": 214, "hr": 141] as [String: Any] }
        }
        // Ready as a chooser (11 Dec): sample cards, the card in view, the lists, and the three states.
        if screen.hasPrefix("ready") || screen == "splash" {
            let long = screen == "ready-long"
            var ol: [Int] = []
            if let r = map?.route, r.count > 2 {
                let la = r.map { $0[0] }, lo = r.map { $0[1] * cos($0[0] * .pi / 180) }
                let span = max((lo.max()! - lo.min()!), (la.max()! - la.min()!))
                let step = max(1, r.count / 24)
                for i in stride(from: 0, to: r.count, by: step) { ol += [Int((lo[i] - lo.min()!) / span * 99), Int((la.max()! - la[i]) / span * 99)] }
            }
            let shape = [15, 50, 25, 70, 15, 92, 10, 55, 20, 95, 15, 50]
            func route(_ id: String, _ n: String, _ m: Double, _ asc: Double) -> [String: Any] { ["id": id, "n": n, "m": m, "asc": asc, "ol": ol] }
            let cards: [String: Any] = [
                "cards": [
                    ["id": "loaded", "t": "loaded", "n": long ? "Threshold builder (4 × 8 min) with sprints and a long cool-down" : "Sweet spot 3 × 12", "min": 75, "sh": shape,
                     "rt": route("r1", long ? "Washington and Old Dominion Trail to Purcellville and back" : "River loop", 15450, 120)] as [String: Any],
                    ["id": "today", "t": "today", "n": "Endurance ride", "min": 60, "sh": [20, 55, 60, 70, 20, 55]] as [String: Any],
                    ["id": "free", "t": "free", "n": "Free ride"] as [String: Any],
                    ["id": "w:1", "t": "workout", "n": "VO2max 5 × 4", "min": 62, "sh": [15, 50, 10, 110, 8, 45, 10, 110, 8, 45, 10, 110, 39, 50]] as [String: Any],
                    ["id": "w:2", "t": "workout", "n": "Tempo hour", "min": 60, "sh": [15, 55, 70, 82, 15, 50]] as [String: Any],
                    ["id": "r:r1", "t": "route", "n": "River loop", "rt": route("r1", "River loop", 15450, 120)] as [String: Any],
                    ["id": "r:r2", "t": "route", "n": "W&OD to Leesburg", "rt": route("r2", "W&OD to Leesburg", 48200, 260)] as [String: Any],
                ],
                "routes": [["r1", "River loop"], ["r2", "W&OD to Leesburg"], ["r3", "Lake Fairfax hills"], ["r4", "Hunter Mill and back"]],
                "prof": [["p1", "Winter"], ["p2", "Road"], ["p3", "Gravel"]], "pid": "p1",
            ]
            if let d = try? JSONSerialization.data(withJSONObject: cards), let c = try? JSONDecoder().decode(ReadyCards.self, from: d) { m.takeCards(c) }
            m.cardIndex = ["ready-today": 1, "ready-free": 2, "ready-workout": 3, "ready-route": 5][screen] ?? 0
            m.pictureLink = screen == "ready-open" ? .openCockpit : screen == "ready-away" || screen == "ready" ? .outOfReach : .withIPhone
            if screen == "ready-routes" { m.listing = "routes" }
            if screen == "ready-profiles" { m.listing = "profiles" }
            f["st"] = "idle"
        }
        guard let data = try? JSONSerialization.data(withJSONObject: f), let text = String(data: data, encoding: .utf8), let frame = Frame.read(text) else { return }
        m.pictureScreen = screen
        m.pictures(frame: frame, roads: map?.roads ?? RoadSet(), route: route, trail: trail, reachable: screen != "ready", page: page)
        if screen == "chooser" { m.choosing = RideModel.Slot(page: "w-key", place: 0) }
    }
}

/// One screen of the pictures mode, chosen by name; each is the app's own view.
struct PictureScreen: View {
    @EnvironmentObject var m: RideModel
    var name: String
    var body: some View {
        switch name {
        case "splash": SplashView()
        case "ready-routes": PickList(kind: "routes")
        case "ready-profiles": PickList(kind: "profiles")
        case let s where s.hasPrefix("ready"): ReadyView()
        case "car", "carturn", "caroff": if let c = m.frame?.car { CarView(car: c) }
        case "paused": PausedView()
        case "confirmend": ConfirmEndView()
        case "waiting": WaitingView()
        case "wristdown", "wristdown-workout", "wristdown-map": WristDownView()
        case "radarlost": RadarLostView()
        case "remote", "remote-paused": RemoteView()
        case "music": MusicView()
        case "chooser": FieldChooserView(slot: RideModel.Slot(page: "w-key", place: 0))
        case "summary": if let e = m.frame?.fin { SummaryView(end: e) }
        case "check": CheckView()
        // As RidePager draws it, over the whole screen (until 25 Dec the page dots were a little too low and small here).
        default: RideFace().ignoresSafeArea()
        }
    }
}
