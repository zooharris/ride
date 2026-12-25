import SwiftUI
import WatchKit

/// Opened by a tap on a Stopwatch complication.
struct StopwatchView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        let t = model.config.timers
        VStack(spacing: 8) {
            TimelineView(.periodic(from: .now, by: 0.1)) { tick in
                let s = t.stopwatch(tick.date)
                Text(Timers.text(s) + String(format: ".%d", Int(s * 10) % 10))
                    .font(.system(size: 40, weight: .medium, design: .rounded))
                    .monospacedDigit()
                    .minimumScaleFactor(0.5)
                    .lineLimit(1)
            }
            .frame(maxHeight: .infinity)
            HStack {
                Button(t.stopwatchRunning ? "Stop" : "Start") {
                    WKInterfaceDevice.current().play(t.stopwatchRunning ? .stop : .start)
                    model.config.timers.toggleStopwatch(Date())
                }
                .tint(t.stopwatchRunning ? .red : .green)
                Button("Reset") { model.config.timers.resetStopwatch() }
                    .disabled(t.stopwatchRunning || t.stopwatch(Date()) == 0)
            }
        }
        .navigationTitle("Stopwatch")
    }
}

/// Opened by a tap on a Timer complication.
struct TimerView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        @Bindable var model = model
        let t = model.config.timers
        TimelineView(.periodic(from: .now, by: 1)) { tick in
            VStack(spacing: 8) {
                if let left = t.timerLeft(tick.date) {
                    Text(Timers.text(left, down: true))
                        .font(.system(size: 44, weight: .medium, design: .rounded))
                        .monospacedDigit()
                        .minimumScaleFactor(0.5)
                        .lineLimit(1)
                        .frame(maxHeight: .infinity)
                    Button("Cancel", role: .destructive) { set(nil) }
                    Text("Alarm: " + model.alarm.note).font(.system(size: 9)).foregroundStyle(.secondary).multilineTextAlignment(.center)
                } else if t.timerDone(tick.date) {
                    ScrollView {
                        VStack(spacing: 6) {
                            Text("Time's up")
                                .font(.system(size: 30, weight: .semibold, design: .rounded))
                                .minimumScaleFactor(0.6)
                                .lineLimit(1)
                            Text("\(t.timerMinutes) min timer").font(.footnote).foregroundStyle(.secondary)
                            Button {
                                set(nil)
                            } label: {
                                Text("Stop").font(.title3.weight(.semibold)).frame(maxWidth: .infinity, minHeight: 44)
                            }
                            .tint(.red)
                            Button("+1 min") { set(Date().addingTimeInterval(60)) }
                            Text("Alarm: " + model.alarm.note).font(.system(size: 9)).foregroundStyle(.secondary).multilineTextAlignment(.center)
                        }
                    }
                } else {
                    Picker("Minutes", selection: $model.config.timers.timerMinutes) {
                        ForEach(Self.choices, id: \.self) { Text("\($0) min").tag($0) }
                    }
                    .pickerStyle(.wheel)
                    .labelsHidden()
                    Button("Start") {
                        WKInterfaceDevice.current().play(.start)
                        set(Date().addingTimeInterval(Double(t.timerMinutes) * 60))
                    }
                    .tint(.green)
                }
            }
        }
        .navigationTitle("Timer")
    }

    private static let choices = Array(1...30) + [35, 40, 45, 50, 55, 60, 75, 90, 105, 120, 150, 180]

    private func set(_ end: Date?) { model.setTimer(endsAt: end) }
}
