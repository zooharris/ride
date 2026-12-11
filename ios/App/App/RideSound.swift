import Foundation
import AVFoundation
import Capacitor

/*
 Cockpit's voice and tones, played by the app's own side (corrections of 10 Dec, item 2; src/sound.ts). Played here
 rather than in the pages, they go on with the phone locked in a pocket: spoken turn directions, the spoken car-behind
 warning and rain ahead, and the tones (workout steps, radar, the route). The app declares background audio to Apple
 for this (Info.plist, UIBackgroundModes "audio"): spoken navigation and ride cues are what that declaration is for.

 Nothing is held open. Each line or set of tones takes the sound for itself (music dips under it, as navigation apps
 do, and comes back), and lets it go when done. Sound goes where iOS sends any sound: the speaker, headphones or a
 speaker connected to the phone. When the rider has sounds off, the pages never ask, so nothing plays.
 */
final class RideSound: NSObject, AVSpeechSynthesizerDelegate {
    static let shared = RideSound()

    private let voice = AVSpeechSynthesizer()
    private let engine = AVAudioEngine()
    private let player = AVAudioPlayerNode()
    private var busy = 0
    private var engineReady = false

    override init() {
        super.init()
        voice.delegate = self
    }

    /// Takes the sound: music and other sound dip while Cockpit speaks.
    private func take() {
        busy += 1
        let s = AVAudioSession.sharedInstance()
        try? s.setCategory(.playback, mode: .voicePrompt, options: [.duckOthers, .interruptSpokenAudioAndMixWithOthers])
        try? s.setActive(true)
    }

    /// Lets the sound go when nothing else of Cockpit's is playing: the music comes back to its level.
    private func release() {
        busy = max(0, busy - 1)
        guard busy == 0 else { return }
        if engine.isRunning { player.stop(); engine.stop() }
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    func say(_ call: CAPPluginCall) {
        guard let words = call.getString("words"), !words.isEmpty else { call.resolve(); return }
        DispatchQueue.main.async {
            if self.voice.isSpeaking { self.voice.stopSpeaking(at: .immediate) }
            self.take()
            let u = AVSpeechUtterance(string: words)
            u.voice = AVSpeechSynthesisVoice(language: Locale.current.identifier.replacingOccurrences(of: "_", with: "-")) ?? AVSpeechSynthesisVoice(language: "en-US")
            self.voice.speak(u)
            call.resolve()
        }
    }

    func notes(_ call: CAPPluginCall) {
        let list = (call.getArray("notes", JSObject.self) ?? []).compactMap { n -> (Double, Double, Double, Double)? in
            guard let hz = n["hz"] as? Double, let at = n["at"] as? Double, let len = n["len"] as? Double else { return nil }
            return (hz, at, len, (n["loud"] as? Double) ?? 0.45)
        }
        guard !list.isEmpty else { call.resolve(); return }
        DispatchQueue.main.async {
            self.play(list)
            call.resolve()
        }
    }

    /// The tones, made as one short sound: each note a pitch, rising in and fading out, at its own moment.
    private func play(_ notes: [(hz: Double, at: Double, len: Double, loud: Double)]) {
        let rate = 44_100.0
        guard let format = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 1) else { return }
        let total = (notes.map { $0.at + $0.len }.max() ?? 0) + 0.05
        let frames = AVAudioFrameCount(total * rate)
        guard let buf = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: frames), let out = buf.floatChannelData?[0] else { return }
        buf.frameLength = frames
        for i in 0..<Int(frames) { out[i] = 0 }
        for n in notes {
            let start = Int(n.at * rate), count = Int(n.len * rate)
            for j in 0..<count where start + j < Int(frames) {
                let t = Double(j) / rate
                // A quick rise and a falling tail, as the pages' tones have always been.
                let env = min(1, t / 0.02) * exp(-5 * t / max(0.05, n.len))
                out[start + j] += Float(sin(2 * .pi * n.hz * t) * n.loud * 0.6 * env)
            }
        }
        take()
        if !engineReady {
            engine.attach(player)
            engine.connect(player, to: engine.mainMixerNode, format: format)
            engineReady = true
        }
        do { if !engine.isRunning { try engine.start() } } catch { release(); return }
        player.scheduleBuffer(buf, at: nil, options: []) { [weak self] in DispatchQueue.main.async { self?.release() } }
        player.play()
    }

    // MARK: AVSpeechSynthesizerDelegate

    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) { DispatchQueue.main.async { self.release() } }
    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) { DispatchQueue.main.async { self.release() } }
}
