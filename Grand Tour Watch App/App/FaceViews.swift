import SwiftUI
import WatchKit

/// Swipe sideways between faces. Press and hold to change what is shown.
struct FacePager: View {
    @Environment(AppModel.self) private var model
    @State private var editing: Editing?

    var body: some View {
        @Bindable var model = model
        TabView(selection: $model.face) {
            ForEach(FaceStyle.allCases) { face in
                FaceScreen(face: face, editing: $editing)
                    .tag(face)
                    .ignoresSafeArea()
            }
        }
        .tabViewStyle(.page(indexDisplayMode: .never))
        .ignoresSafeArea()
        .background(Color.black)
        // Hides the small system clock. Not an official Apple call; delete this line if a
        // future Xcode rejects it, and the system clock simply shows in the corner.
        ._statusBarHidden(true)
        .sheet(item: $editing) { target in
            EditorSheet(target: target)
        }
        // Time's up while Grand Tour is in front: the Stop button comes to you.
        .onChange(of: model.timeIsUp, initial: true) { _, on in if on { editing = .timer } }
        // A tap on the wrist when settings open, so a long press is felt to have worked.
        .onChange(of: editing?.id) { _, opened in
            if opened != nil, editing?.isSettings == true { WKInterfaceDevice.current().play(.click) }
        }
    }
}

struct FaceScreen: View {
    let face: FaceStyle
    @Binding var editing: Editing?
    @Environment(AppModel.self) private var model
    @Environment(\.isLuminanceReduced) private var dimmed
    @State private var compass = Compass()

    @MainActor private var windShown: Bool {
        FaceRenderer(face: face, config: model.config, data: model.snapshot, dimmed: dimmed).showsWindArrow
    }
    @MainActor private var isShown: Bool { model.face == face }
    /// A running stopwatch or timer is on this face, so its lettering is redrawn every second.
    @MainActor private var counts: Bool {
        let c = model.config
        return c.timers.ticking(Date()) && c.slots(face).contains { c[face, $0] == .stopwatch || c[face, $0] == .timer }
    }

    var body: some View {
        GeometryReader { geo in
            let space = FaceRenderer.size
            let scale = max(geo.size.width / space.width, geo.size.height / space.height)
            let shift = CGSize(width: (geo.size.width - space.width * scale) / 2, height: (geo.size.height - space.height * scale) / 2)
            let draw = FaceRenderer(face: face, config: model.config, data: model.snapshot, dimmed: dimmed)
            ZStack {
                // Rendered dial and frames, then light, then lettering, then hands.
                Canvas { context, size in
                    draw.drawBase(CanvasPen(context, size: size))
                }
                .accessibilityHidden(true)
                if isShown, !dimmed {
                    Sheen(face: face, scale: scale)
                        .position(x: FaceRenderer.center.x * scale + shift.width, y: FaceRenderer.center.y * scale + shift.height)
                }
                TimelineView(ContentSchedule(fast: isShown && counts)) { tick in
                    Canvas { context, size in
                        draw.drawContent(CanvasPen(context, size: size), now: tick.date)
                    }
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(Text("\(face.title) face, \(tick.date, style: .time)"))
                    .accessibilityAction(named: Text("Edit")) { editing = .face(face) }
                }
                if draw.showsWindArrow {
                    Canvas { context, size in
                        draw.drawWind(CanvasPen(context, size: size), now: Date(), heading: compass.heading)
                    }
                    .accessibilityHidden(true)
                }
                if isShown {
                    TimelineView(HandSchedule(seconds: model.config.showSeconds)) { tick in
                        Canvas { context, size in
                            let pen = CanvasPen(context, size: size)
                            draw.drawEffects(pen, now: tick.date)
                            draw.drawHands(pen, now: tick.date)
                        }
                    }
                    .accessibilityHidden(true)
                }
                Color.clear
                    .contentShape(Rectangle())
                    .onLongPressGesture { editing = .face(face) }
                ForEach(draw.slots) { slot in
                    let r = draw.area(slot)
                    Color.clear
                        .contentShape(Rectangle())
                        .frame(width: r.width * scale, height: r.height * scale)
                        // A tap on anything from the forecast opens the coming hours.
                        .onTapGesture {
                            let shown = model.config[face, slot]
                            if shown == .stopwatch { editing = .stopwatch }
                            else if shown == .timer { editing = .timer }
                            else if shown.source == .weather { editing = .forecast }
                        }
                        .onLongPressGesture { editing = .slot(face, slot) }
                        .position(x: r.midX * scale + shift.width, y: r.midY * scale + shift.height)
                }
            }
        }
        .clipped()
        .onChange(of: isShown && !dimmed && model.config.windFollowsCompass && windShown, initial: true) { _, on in
            compass.run(on)
        }
    }
}

/// The lettering: once a minute, or every second while a stopwatch or timer on the face is counting.
struct ContentSchedule: TimelineSchedule {
    let fast: Bool

    func entries(from start: Date, mode: TimelineScheduleMode) -> AnySequence<Date> {
        let step: TimeInterval = fast && mode != .lowFrequency ? 1 : 60
        let first = (start.timeIntervalSinceReferenceDate / step).rounded(.down) * step
        return AnySequence(sequence(first: Date(timeIntervalSinceReferenceDate: first)) { $0.addingTimeInterval(step) })
    }
}

/// Eight steps a second while you look; once a minute when the display dims.
struct HandSchedule: TimelineSchedule {
    let seconds: Bool

    func entries(from start: Date, mode: TimelineScheduleMode) -> AnySequence<Date> {
        let step: TimeInterval = mode == .lowFrequency ? 60 : (seconds ? 0.125 : 1)
        let first = (start.timeIntervalSinceReferenceDate / step).rounded(.down) * step
        return AnySequence(sequence(first: Date(timeIntervalSinceReferenceDate: first)) { $0.addingTimeInterval(step) })
    }
}
