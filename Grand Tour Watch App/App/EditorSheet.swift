import SwiftUI

enum Editing: Identifiable {
    case face(FaceStyle)
    case slot(FaceStyle, Slot)
    case forecast, stopwatch, timer
    /// Settings, not one of the screens a tap on the face opens.
    var isSettings: Bool { if case .face = self { return true }; if case .slot = self { return true }; return false }
    var id: String {
        switch self {
        case .stopwatch: return "stopwatch"
        case .timer: return "timer"
        case .forecast: return "forecast"
        case .face(let f): return f.rawValue
        case .slot(let f, let s): return f.rawValue + s.rawValue
        }
    }
}

struct EditorSheet: View {
    let target: Editing

    var body: some View {
        NavigationStack {
            switch target {
            case .face(let face): FaceEditor(face: face)
            case .slot(let face, let slot): MetricPicker(face: face, slot: slot, offersFaceSettings: true)
            case .forecast: ForecastView()
            case .stopwatch: StopwatchView()
            case .timer: TimerView()
            }
        }
    }
}

struct FaceEditor: View {
    let face: FaceStyle
    @Environment(AppModel.self) private var model

    var body: some View {
        @Bindable var model = model
        let ride = model.ride
        @Bindable var chimes = model.chimes
        List {
            Section("Dial") {
                Picker("Color", selection: Binding(get: { model.config.color(face) }, set: { model.config.setColor($0, for: face) })) {
                    ForEach(face.colors) { Text($0.title).tag($0) }
                }
                if face.choosesFields {
                    Picker("Data fields", selection: Binding(get: { model.config.fields(face) }, set: { model.config.setFields($0, for: face) })) {
                        ForEach(1...face.mostFields, id: \.self) { Text(String($0)).tag($0) }
                    }
                    if face == .pilot, model.config.fields(face) == 3 {
                        Picker("Layout", selection: $model.config.pilotAround) {
                            Text("In a row").tag(false)
                            Text("Around the center").tag(true)
                        }
                    }
                }
            }
            if face == .christmas {
                Section("Christmas") {
                    Picker("Lights", selection: $model.config.lights) {
                        Text("Multicolor").tag("multi")
                        Text("Warm white").tag("warm")
                        Text("Off").tag("off")
                    }
                    Toggle("Snowfall", isOn: $model.config.snow)
                }
            }
            if face == .newyear {
                Section("New Year's") {
                    Toggle("Glinting flecks", isOn: $model.config.sparkle)
                    Toggle("Fireworks at midnight", isOn: $model.config.fireworks)
                }
            }
            Section("Complications") {
                ForEach(model.config.slots(face)) { slot in
                    NavigationLink {
                        MetricPicker(face: face, slot: slot)
                    } label: {
                        VStack(alignment: .leading) {
                            Text(slot.title)
                            Text(model.config[face, slot].title).font(.footnote).foregroundStyle(.secondary)
                        }
                    }
                }
            }
            Section("All faces") {
                Toggle("Second hand", isOn: $model.config.showSeconds)
                Toggle("Wind follows compass", isOn: $model.config.windFollowsCompass)
                Toggle("Rider emblem", isOn: $model.config.showEmblem)
            }
            Section {
                Picker("Weekly cycling goal", selection: $model.config.goals.weekMiles) {
                    ForEach(Array(stride(from: 10.0, through: 600.0, by: 10.0)), id: \.self) { Text("\(Int($0)) miles").tag($0) }
                }
            } footer: {
                Text("Fills the ring of the Weekly cycling complication.")
            }
            Section {
                Picker("Chime", selection: $chimes.chime) {
                    ForEach(Chime.allCases) { Text($0.title).tag($0) }
                }
                if chimes.chime != .off {
                    Picker("First", selection: $chimes.firstHour) {
                        ForEach(Array(0..<24), id: \.self) { Text(Self.hour($0)).tag($0) }
                    }
                    Picker("Last", selection: $chimes.lastHour) {
                        ForEach(Array(0..<24), id: \.self) { Text(Self.hour($0)).tag($0) }
                    }
                    Button("Try three taps") { chimes.strike(3) }
                }
            } header: {
                Text("Chime")
            } footer: {
                Text(chimes.blocked ? "Turn on notifications for Grand Tour in Settings to feel the chime."
                     : "Taps the hour on your wrist. Raise your wrist to keep this face up. Covering the screen closes it.")
            }
            Section {
                Toggle("Ride mode", isOn: Binding(get: { ride.isOn }, set: { on in Task { await ride.set(on) } }))
            } footer: {
                Text(ride.problem ?? "Keeps the face up past the one-hour limit by running a workout session. Uses more battery, may add to your rings, and stops after six hours. No workout is saved.")
            }
            Section {
                Button("Reset this face", role: .destructive) { model.config.reset(face) }
            } footer: {
                if model.weatherFromApple {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("\u{F8FF} Weather")
                        Link("Weather data sources", destination: AppleWeather.legal)
                    }
                } else {
                    Text("Weather data by Open-Meteo.com")
                }
            }
            if !model.weatherFromApple {
                Section {
                    Text(model.appleWeatherNote ?? "Apple Weather has not been asked yet. Show a weather complication, wait a minute and look again.")
                        .font(.footnote)
                } header: {
                    Text("Why not Apple Weather")
                }
            }
        }
        .navigationTitle(face.title)
    }

    private static func hour(_ h: Int) -> String {
        (h % 12 == 0 ? "12" : String(h % 12)) + (h < 12 ? " AM" : " PM")
    }
}

struct MetricPicker: View {
    let face: FaceStyle
    let slot: Slot
    /// Opened straight from the face: the color and other face settings are one tap away.
    var offersFaceSettings = false
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        List {
            if offersFaceSettings {
                Section {
                    NavigationLink {
                        FaceEditor(face: face)
                    } label: {
                        VStack(alignment: .leading) {
                            Text("Color and face settings")
                            Text(face.title).font(.footnote).foregroundStyle(.secondary)
                        }
                    }
                }
            }
            Section(offersFaceSettings ? "Show here" : "") {
                ForEach(Metric.allCases) { metric in
                    Button {
                        model.set(metric, for: slot, on: face)
                        dismiss()
                    } label: {
                        HStack {
                            Text(metric.title)
                            Spacer()
                            if model.config[face, slot] == metric { Image(systemName: "checkmark") }
                        }
                    }
                }
            }
        }
        .navigationTitle(slot.title)
    }
}
