import UIKit
import Capacitor
import CoreBluetooth
import CoreLocation
import CoreMotion
import UniformTypeIdentifiers
import WeatherKit
import MediaPlayer
import AVFoundation
import HealthKit

/*
 Antogo Cockpit for iPhone (2 Dec 2026). The pages are packed inside the app and run in Apple's own web engine. This file
 is the app's own small side: the things a page may not do, offered to the pages as the "RideNative" plugin.

 Everything the phone and the sensors report (a sensor's bytes, a position, the barometer) is put in one queue with the
 time it arrived. The pages empty the queue a few times a second ("drain"). When the app is not in front, iOS may stop
 the pages; this side carries on, the queue fills, and the pages work through it when they return. So a ride recorded
 with the phone locked or during a call comes out the same as one watched all the way.

 - bt… : finding heart-rate straps, power meters and speed/cadence sensors, and holding a link to the ones chosen.
   A chosen sensor that drops out is reached for again by this side, with no help from the pages.
 - loc… : the phone's position, and the barometer for climbing.
 - riding: a ride is on (keep the screen awake, keep position in the background) or over.
 - share: hands a ride file to the system's share and save sheet.
 - device: the phone's battery.
 - health…: saving a ride to Apple Health as a cycling workout, only when the rider has turned that on (RideHealth).
 - watch…: the link to Cockpit's Apple Watch app (RideWatch.swift).
 */

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }
        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = RideBridgeViewController()
        window?.makeKeyAndVisible()
        OpenedFiles.take(connectionOptions.urlContexts)
        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        OpenedFiles.take(URLContexts)
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }
}

/// Files another app handed to Antogo Cockpit ("Open in Antogo Cockpit": a route, a workout or a ride). Each is read at
/// once and held here until the pages ask for it; iOS's own copy in the app's Inbox is then removed.
enum OpenedFiles {
    private static var pending: [[String: String]] = []
    private static let limit = 40 * 1024 * 1024

    static func take(_ contexts: Set<UIOpenURLContext>) {
        for c in contexts {
            let url = c.url
            guard url.isFileURL else { continue }
            let scoped = url.startAccessingSecurityScopedResource()
            defer { if scoped { url.stopAccessingSecurityScopedResource() } }
            var data: Data?
            var coordError: NSError?
            NSFileCoordinator().coordinate(readingItemAt: url, options: [], error: &coordError) { u in data = try? Data(contentsOf: u) }
            guard let bytes = data, bytes.count > 0, bytes.count <= limit else { continue }
            pending.append(["name": url.lastPathComponent, "data": bytes.base64EncodedString()])
            if url.path.contains("/Inbox/") { try? FileManager.default.removeItem(at: url) }
        }
    }

    static func drain() -> [[String: String]] {
        let out = pending
        pending = []
        return out
    }
}

class RideBridgeViewController: CAPBridgeViewController {
    /// While a ride is on, the top and bottom edges ask for a second swipe before iOS takes over, so a stray swipe does not leave the ride.
    /// iOS honours that at the top only when its own status strip is hidden, so the strip is hidden for the ride; the app's top bar shows the time and battery.
    var holdEdges = false { didSet { setNeedsUpdateOfScreenEdgesDeferringSystemGestures(); setNeedsStatusBarAppearanceUpdate() } }
    override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge { holdEdges ? [.top, .bottom] : [] }
    override var prefersStatusBarHidden: Bool { holdEdges || super.prefersStatusBarHidden }

    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(RideNativePlugin())
    }

    override open func viewDidLoad() {
        super.viewDidLoad()
        let night = UIColor(red: 0x05 / 255.0, green: 0x0B / 255.0, blue: 0x16 / 255.0, alpha: 1)
        view.backgroundColor = night
        webView?.isOpaque = false
        webView?.backgroundColor = night
        webView?.scrollView.backgroundColor = night
        webView?.scrollView.bounces = false
    }
}

/// The one queue everything is put in, with its time. Used on the main queue only.
final class RideQueue {
    private(set) var events: [[String: Any]] = []
    private let limit = 500_000

    static func nowMs() -> Double { return Date().timeIntervalSince1970 * 1000 }

    /// Also told of everything put in the queue: the Apple Watch link reads the basics from it while the pages sleep.
    var tap: (([String: Any]) -> Void)?

    func put(_ e: [String: Any]) {
        if events.count >= limit { events.removeFirst(limit / 10) }
        events.append(e)
        tap?(e)
    }

    func take() -> [[String: Any]] {
        let out = events
        events = []
        return out
    }
}

@objc(RideNativePlugin)
public class RideNativePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "RideNativePlugin"
    public let jsName = "RideNative"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "btState", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "watchTake", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "watchSend", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "watchOpen", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "watchData", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "soundSay", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "soundNotes", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "watchPicture", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "btScan", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "btStopScan", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "btUse", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "btDrop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "btWrite", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "btInspect", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "btNotify", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "btRead", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "folderChoose", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "folderHeld", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "folderForget", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "folderList", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "folderRead", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "folderWrite", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "folderReadBytes", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "folderWriteBytes", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "locStart", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "locStop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "riding", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "drain", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "share", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "device", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "screen", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openedFiles", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "weather", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "musicState", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "musicAllow", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "musicDo", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "musicVolume", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "musicPlaylists", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "musicPlay", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "healthState", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "healthAllow", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "healthSave", returnType: CAPPluginReturnPromise),
    ]

    // Apple Health (9 Dec): write only. Apple's prompt is shown only from healthAllow, which the pages call only when the
    // rider turns "Save rides to Apple Health" on.
    /// The Apple Watch app (10 Dec): RideWatch.swift.
    @objc func watchTake(_ call: CAPPluginCall) { RideWatch.shared.take(call) }
    @objc func watchSend(_ call: CAPPluginCall) { RideWatch.shared.send(call) }
    @objc func watchOpen(_ call: CAPPluginCall) { RideWatch.shared.open(call) }
    @objc func watchData(_ call: CAPPluginCall) { RideWatch.shared.data(call) }
    /// Voice and tones, heard with the phone locked (RideSound.swift).
    @objc func soundSay(_ call: CAPPluginCall) { RideSound.shared.say(call) }
    @objc func soundNotes(_ call: CAPPluginCall) { RideSound.shared.notes(call) }
    @objc func watchPicture(_ call: CAPPluginCall) { Task { @MainActor in RideWatchPicture.draw(call) } }
    @objc func healthState(_ call: CAPPluginCall) { RideHealth.shared.state(call) }
    @objc func healthAllow(_ call: CAPPluginCall) { onMain { RideHealth.shared.allow(call) } }
    @objc func healthSave(_ call: CAPPluginCall) { RideHealth.shared.save(call) }

    // Apple Music (4 Dec, build 5): what is playing in the Music app, the controls, the volume, and playlists.
    @objc func musicState(_ call: CAPPluginCall) { onMain { RideMusic.shared.state(call) } }
    @objc func musicAllow(_ call: CAPPluginCall) { onMain { RideMusic.shared.allow(call) } }
    @objc func musicDo(_ call: CAPPluginCall) { onMain { RideMusic.shared.act(call) } }
    @objc func musicVolume(_ call: CAPPluginCall) { onMain { RideMusic.shared.volume(call) } }
    @objc func musicPlaylists(_ call: CAPPluginCall) { onMain { RideMusic.shared.playlists(call) } }
    @objc func musicPlay(_ call: CAPPluginCall) { onMain { RideMusic.shared.play(call) } }

    /// The weather where the rider is, from Apple's weather service: now, the next 24 hours, the next 10 days, and the
    /// credit Apple asks to be shown. The pages ask a few times an hour at most and keep the last answer.
    @objc func weather(_ call: CAPPluginCall) {
        guard let lat = call.getDouble("lat"), let lon = call.getDouble("lon") else { call.reject("noLocation"); return }
        if #available(iOS 16.0, *) {
            let brief = call.getBool("brief") ?? false
            Task { await AntogoWeather.fetch(lat: lat, lon: lon, brief: brief, call: call) }
        } else {
            call.reject("unsupported")
        }
    }

    /// The files handed over by other apps since the pages last asked, each given once.
    @objc func openedFiles(_ call: CAPPluginCall) {
        onMain { call.resolve(["files": OpenedFiles.drain()]) }
    }

    /// The brightness the iPhone had before the app changed it, so it can be handed back.
    private var brightnessBefore: CGFloat?
    private var watchingActive = false

    /// Sets the screen's brightness for riding (a negative number hands it back), and whether the edges ask for a second swipe.
    @objc func screen(_ call: CAPPluginCall) {
        let level = call.getDouble("brightness")
        let hold = call.getBool("holdEdges")
        onMain {
            if !self.watchingActive {
                self.watchingActive = true
                // Leaving the app hands the brightness back: the rest of the phone is never left dim.
                NotificationCenter.default.addObserver(forName: UIApplication.willResignActiveNotification, object: nil, queue: .main) { [weak self] _ in
                    if let was = self?.brightnessBefore { UIScreen.main.brightness = was; self?.brightnessBefore = nil }
                }
            }
            if let level = level {
                if level < 0 {
                    if let was = self.brightnessBefore { UIScreen.main.brightness = was; self.brightnessBefore = nil }
                } else {
                    if self.brightnessBefore == nil { self.brightnessBefore = UIScreen.main.brightness }
                    UIScreen.main.brightness = CGFloat(max(0.02, min(1.0, level)))
                }
            }
            if let hold = hold, let vc = self.bridge?.viewController as? RideBridgeViewController { vc.holdEdges = hold }
            call.resolve(["brightness": Double(UIScreen.main.brightness)])
        }
    }

    private let queue = RideQueue()
    private lazy var bluetooth: RideBluetooth = {
        let b = RideBluetooth(queue: queue)
        b.found = { [weak self] devices in self?.notifyListeners("btFound", data: ["devices": devices]) }
        return b
    }()
    private lazy var place: RidePlace = RidePlace(queue: queue)

    /// The Apple Watch link (RideWatch.swift) shares the ride's queue and position, so the watch can start, pause and
    /// follow a ride while the pages sleep.
    override public func load() {
        RideWatch.shared.attach(queue: queue, ride: { [weak self] in self?.place.riding() })
    }

    private func onMain(_ work: @escaping () -> Void) { DispatchQueue.main.async(execute: work) }

    @objc func btState(_ call: CAPPluginCall) { onMain { self.bluetooth.state(call) } }
    @objc func btScan(_ call: CAPPluginCall) { onMain { self.bluetooth.scan(call) } }
    @objc func btStopScan(_ call: CAPPluginCall) { onMain { self.bluetooth.stopScan(call) } }
    @objc func btUse(_ call: CAPPluginCall) { onMain { self.bluetooth.use(call) } }
    @objc func btDrop(_ call: CAPPluginCall) { onMain { self.bluetooth.drop(call) } }
    @objc func btWrite(_ call: CAPPluginCall) { onMain { self.bluetooth.write(call) } }
    @objc func btInspect(_ call: CAPPluginCall) { onMain { self.bluetooth.inspect(call) } }
    @objc func btNotify(_ call: CAPPluginCall) { onMain { self.bluetooth.listen(call) } }
    @objc func btRead(_ call: CAPPluginCall) { onMain { self.bluetooth.read(call) } }

    // MARK: the Antogo folder, shared with Antogo (the code for it is Cycling's own, at the foot of this file)

    private lazy var folder = AntogoFolder(key: "antogo.devicesFolder.bookmark")
    @objc func folderChoose(_ call: CAPPluginCall) {
        onMain {
            guard let vc = self.bridge?.viewController else { call.reject("No window to show the Files window in.", "unreachable"); return }
            self.folder.choose(from: vc, call)
        }
    }
    @objc func folderHeld(_ call: CAPPluginCall) { folder.held(call) }
    @objc func folderForget(_ call: CAPPluginCall) { folder.forget(call) }
    @objc func folderList(_ call: CAPPluginCall) { folder.list(call) }
    @objc func folderRead(_ call: CAPPluginCall) { folder.read(call, bytes: false) }
    @objc func folderWrite(_ call: CAPPluginCall) { folder.write(call, bytes: false) }
    @objc func folderReadBytes(_ call: CAPPluginCall) { folder.read(call, bytes: true) }
    @objc func folderWriteBytes(_ call: CAPPluginCall) { folder.write(call, bytes: true) }

    @objc func locStart(_ call: CAPPluginCall) { onMain { self.place.start(call) } }
    @objc func locStop(_ call: CAPPluginCall) { onMain { self.place.stop(); call.resolve() } }

    /// A ride is on, or over: the screen stays awake and the phone's position keeps coming with the app not in front.
    @objc func riding(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        // The rider may let the iPhone lock itself during a ride; recording carries on either way.
        let awake = call.getBool("awake") ?? true
        onMain {
            UIApplication.shared.isIdleTimerDisabled = on && awake
            self.place.background(on)
            call.resolve()
        }
    }

    @objc func drain(_ call: CAPPluginCall) {
        onMain { call.resolve(["events": self.queue.take(), "now": RideQueue.nowMs()]) }
    }

    @objc func device(_ call: CAPPluginCall) {
        onMain {
            UIDevice.current.isBatteryMonitoringEnabled = true
            let level = UIDevice.current.batteryLevel
            let state = UIDevice.current.batteryState
            var out: [String: Any] = ["battery": level < 0 ? -1 : Double(level), "charging": state == .charging || state == .full]
            #if DEBUG
            // The test build only, on the publishing machine's simulator: start a ride by itself and turn through the pages, for pictures.
            out["tour"] = ProcessInfo.processInfo.environment["ANTOGO_TOUR"] == "1"
            #endif
            call.resolve(out)
        }
    }

    @objc func share(_ call: CAPPluginCall) {
        let items = call.getArray("files", JSObject.self) ?? []
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("share-\(UUID().uuidString)", isDirectory: true)
        var urls: [URL] = []
        do {
            try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            for item in items {
                guard let name = item["name"] as? String, let b64 = item["data"] as? String, let data = Data(base64Encoded: b64) else { continue }
                // A file name only: never a path that could reach outside the folder made for it.
                let safe = (name as NSString).lastPathComponent.replacingOccurrences(of: "/", with: "-")
                let url = dir.appendingPathComponent(safe.isEmpty ? "Antogo ride" : safe)
                try data.write(to: url, options: .atomic)
                urls.append(url)
            }
        } catch {
            call.reject("The file could not be prepared: \(error.localizedDescription)")
            return
        }
        if urls.isEmpty { call.reject("Nothing to save."); return }
        onMain {
            guard let vc = self.bridge?.viewController else { call.reject("No window to show the sheet in."); return }
            let sheet = UIActivityViewController(activityItems: urls, applicationActivities: nil)
            if let pop = sheet.popoverPresentationController {
                pop.sourceView = vc.view
                pop.sourceRect = CGRect(x: vc.view.bounds.midX, y: vc.view.bounds.midY, width: 0, height: 0)
                pop.permittedArrowDirections = []
            }
            sheet.completionWithItemsHandler = { _, completed, _, _ in
                try? FileManager.default.removeItem(at: dir)
                call.resolve(["completed": completed])
            }
            vc.present(sheet, animated: true)
        }
    }
}

/*
 Bluetooth sensors and devices. This side knows the three standard measurements a bike sensor sends (heart rate,
 cycling power, speed and cadence), the stream a rear radar of the Varia family sends, and the mode of a Bontrager RT
 light. It finds devices, holds a link to the ones the rider chose, asks each for what it sends, and puts every packet
 in the queue as it comes. What the bytes mean is the pages' business. A device can also be "inspected": everything
 it offers is listed and listened to, for the device log.
 */
final class RideBluetooth: NSObject, CBCentralManagerDelegate, CBPeripheralDelegate {
    var found: (([[String: Any]]) -> Void)?

    private let queue: RideQueue
    private var central: CBCentralManager?
    private var stateWaiters: [(CBManagerState) -> Void] = []
    private var peripherals: [UUID: CBPeripheral] = [:]
    /// The sensors the rider chose: held, and reached for again whenever they drop.
    private var wanted: Set<UUID> = []

    private var scanning = false
    private var foundOrder: [UUID] = []
    private var foundName: [UUID: String] = [:]
    private var foundKinds: [UUID: Set<String>] = [:]

    private static let heartService = CBUUID(string: "180D")
    private static let powerService = CBUUID(string: "1818")
    private static let speedService = CBUUID(string: "1816")
    /// Rear radars of the Varia family, as described in public notes: one stream of vehicles behind.
    private static let radarService = CBUUID(string: "6A4E3200-667B-11E3-949A-0800200C9A66")
    /// Bontrager RT lights, as described in public notes: one place that holds, and sets, the light's mode.
    private static let lightService = CBUUID(string: "71261000-3692-AE93-E711-472BA41689C9")
    private static let battService = CBUUID(string: "180F")
    /// A light that keeps its settings behind one control place (17 Dec; Wahoo's TRACKR RADAR among them): known by this
    /// service, never by its name. The pages listen, read and write it (src/sources/settingsLight.ts).
    private static let settingsLightService = CBUUID(string: "8CE5CC01-0A4D-11E9-AB14-D663BD873D93")
    /// Garmin's own control and set-up services, on the Varia radar and camera light. The pages drive these themselves.
    private static let controlService = CBUUID(string: "6A4E2F00-667B-11E3-949A-0800200C9A66")
    private static let setupService = CBUUID(string: "6A4E2800-667B-11E3-949A-0800200C9A66")
    /// What a Varia camera light announces; it names none of its services in its announcement.
    private static let garminAdvert = CBUUID(string: "FE1F")
    /// Shimano Di2: the D-Fly service and its button presses (12-speed Di2, and 11-speed with the EW-WU111 wireless unit).
    /// Shimano publishes nothing; these are as several open projects found them. The Di2 seldom announces the service,
    /// so it is also known by Shimano's maker number in what it announces, or a name beginning RDR or EWWU.
    private static let di2Service = CBUUID(string: "000018EF-5348-494D-414E-4F5F424C4500")
    private static let di2Buttons = CBUUID(string: "00002AC2-5348-494D-414E-4F5F424C4500")
    private static let services: [CBUUID] = [heartService, powerService, speedService, radarService, lightService, settingsLightService, garminAdvert, di2Service]
    private static let infoService = CBUUID(string: "180A")
    /// How many services of a device are still being looked through; when none are, the pages are told it is ready.
    private var pending: [UUID: Int] = [:]
    /// What is listened to in each service.
    private static let measurement: [CBUUID: CBUUID] = [
        heartService: CBUUID(string: "2A37"),
        powerService: CBUUID(string: "2A63"),
        speedService: CBUUID(string: "2A5B"),
        radarService: CBUUID(string: "6A4E3203-667B-11E3-949A-0800200C9A66"),
        lightService: CBUUID(string: "71261001-3692-AE93-E711-472BA41689C9"),
        battService: CBUUID(string: "2A19"),
        di2Service: di2Buttons,
    ]
    private static let kind: [CBUUID: String] = [heartService: "hr", powerService: "power", speedService: "speed", radarService: "radar", lightService: "light", settingsLightService: "light", controlService: "garmin", garminAdvert: "garmin", di2Service: "di2"]
    /// Devices being inspected for the device log: everything they offer is listed, read and listened to.
    private var inspecting: Set<UUID> = []
    /// A search for everything nearby, not only the devices known to be sensors.
    private var wide = false

    init(queue: RideQueue) {
        self.queue = queue
        super.init()
    }

    private static func word(_ s: CBManagerState) -> String {
        switch s {
        case .poweredOn: return "on"
        case .poweredOff: return "off"
        case .unauthorized: return "denied"
        case .unsupported: return "unsupported"
        default: return "unknown"
        }
    }

    /// Asks iOS for Bluetooth the first time (the rider sees its permission question then), and answers once its state is known.
    private func whenKnown(_ done: @escaping (CBManagerState) -> Void) {
        if central == nil { central = CBCentralManager(delegate: self, queue: nil) }
        guard let c = central else { done(.unsupported); return }
        if c.state == .unknown || c.state == .resetting {
            stateWaiters.append(done)
            DispatchQueue.main.asyncAfter(deadline: .now() + 5) { [weak self] in
                guard let self = self, !self.stateWaiters.isEmpty, let c = self.central else { return }
                let waiting = self.stateWaiters
                self.stateWaiters = []
                waiting.forEach { $0(c.state) }
            }
        } else {
            done(c.state)
        }
    }

    func centralManagerDidUpdateState(_ central: CBCentralManager) {
        let s = central.state
        if s == .unknown || s == .resetting { return }
        let waiting = stateWaiters
        stateWaiters = []
        waiting.forEach { $0(s) }
        if s == .poweredOn {
            // Bluetooth is back: every chosen sensor is reached for again.
            for p in central.retrievePeripherals(withIdentifiers: Array(wanted)) { reach(p) }
        } else {
            scanning = false
            for id in wanted { queue.put(["t": RideQueue.nowMs(), "k": "link", "id": id.uuidString, "on": false]) }
        }
    }

    func state(_ call: CAPPluginCall) {
        whenKnown { s in call.resolve(["state": RideBluetooth.word(s)]) }
    }

    // MARK: finding sensors

    func scan(_ call: CAPPluginCall) {
        whenKnown { s in
            guard s == .poweredOn, let c = self.central else { call.reject(RideBluetooth.word(s)); return }
            self.foundOrder = []
            self.foundName = [:]
            self.foundKinds = [:]
            self.scanning = true
            self.wide = call.getBool("all") ?? false
            // A sensor this iPhone already holds a link to (through another app) does not announce itself: it is asked for by service.
            for service in RideBluetooth.services {
                for p in c.retrieveConnectedPeripherals(withServices: [service]) { self.note(p, name: p.name, services: [service]) }
            }
            // A light may not announce what it offers, so a wide search lists every named device nearby.
            // The search is not limited to known services, because a Di2 rarely announces its own; what is listed is sorted below.
            c.scanForPeripherals(withServices: nil, options: [CBCentralManagerScanOptionAllowDuplicatesKey: false])
            call.resolve()
            self.publish()
        }
    }

    func stopScan(_ call: CAPPluginCall) {
        if scanning, let c = central, c.state == .poweredOn { c.stopScan() }
        scanning = false
        call.resolve()
    }

    private func note(_ p: CBPeripheral, name: String?, services: [CBUUID]) {
        let id = p.identifier
        peripherals[id] = p
        if foundKinds[id] == nil { foundOrder.append(id); foundKinds[id] = [] }
        for s in services { if let k = RideBluetooth.kind[s] { foundKinds[id]?.insert(k) } }
        if let n = name, !n.isEmpty { foundName[id] = n }
    }

    private func publish() {
        let devices: [[String: Any]] = foundOrder.map { id in
            ["id": id.uuidString, "name": foundName[id] ?? "", "kinds": Array(foundKinds[id] ?? [])]
        }
        found?(devices)
    }

    func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral, advertisementData: [String: Any], rssi RSSI: NSNumber) {
        guard scanning else { return }
        var services: [CBUUID] = []
        if let a = advertisementData[CBAdvertisementDataServiceUUIDsKey] as? [CBUUID] { services += a }
        if let a = advertisementData[CBAdvertisementDataOverflowServiceUUIDsKey] as? [CBUUID] { services += a }
        let name = (advertisementData[CBAdvertisementDataLocalNameKey] as? String) ?? peripheral.name
        // A Shimano Di2: Shimano's maker number (0x044A) in what it announces, or its usual names.
        let maker = advertisementData[CBAdvertisementDataManufacturerDataKey] as? Data
        let shimano = (maker.map { $0.count >= 2 && $0[$0.startIndex] == 0x4A && $0[$0.startIndex + 1] == 0x04 } ?? false)
            || (name ?? "").hasPrefix("RDR") || (name ?? "").hasPrefix("EWWU")
        if shimano, !services.contains(RideBluetooth.di2Service) { services.append(RideBluetooth.di2Service) }
        let known = services.contains(where: { RideBluetooth.kind[$0] != nil })
        // A plain search lists only what the app can use; a wide one also lists every named device (a light may not say
        // what it offers). Devices with no name and nothing known on offer are always left out: there are dozens in any street.
        if !known && (!wide || (name ?? "").isEmpty) { return }
        note(peripheral, name: name, services: services)
        publish()
    }

    // MARK: holding the chosen sensors

    private func reach(_ p: CBPeripheral) {
        guard let c = central, c.state == .poweredOn else { return }
        peripherals[p.identifier] = p
        p.delegate = self
        if p.state == .connected {
            p.discoverServices(nil)
        } else {
            // No time limit: iOS completes this whenever the sensor is next in reach.
            c.connect(p, options: nil)
        }
    }

    func use(_ call: CAPPluginCall) {
        guard let raw = call.getString("id"), let id = UUID(uuidString: raw) else { call.reject("No sensor named."); return }
        whenKnown { s in
            self.wanted.insert(id)
            guard s == .poweredOn, let c = self.central else { call.resolve(["state": RideBluetooth.word(s)]); return }
            if let p = self.peripherals[id] ?? c.retrievePeripherals(withIdentifiers: [id]).first {
                self.reach(p)
                call.resolve(["state": "on", "known": true])
            } else {
                call.resolve(["state": "on", "known": false])
            }
        }
    }

    func drop(_ call: CAPPluginCall) {
        guard let raw = call.getString("id"), let id = UUID(uuidString: raw) else { call.resolve(); return }
        wanted.remove(id)
        if let p = peripherals[id], let c = central, c.state == .poweredOn { c.cancelPeripheralConnection(p) }
        call.resolve()
    }

    func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        peripheral.delegate = self
        queue.put(["t": RideQueue.nowMs(), "k": "link", "id": peripheral.identifier.uuidString, "on": true, "name": peripheral.name ?? ""])
        peripheral.discoverServices(nil)
    }

    /// The name a connected device gives for itself, which may be fuller than the one it announced (14 Dec, late night).
    func peripheralDidUpdateName(_ peripheral: CBPeripheral) {
        guard let n = peripheral.name, !n.isEmpty else { return }
        queue.put(["t": RideQueue.nowMs(), "k": "name", "id": peripheral.identifier.uuidString, "name": n])
    }

    func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
        if let e = error { fault(peripheral, nil, "link", e) }
        again(peripheral)
    }

    func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
        if let e = error { fault(peripheral, nil, "link", e) }
        queue.put(["t": RideQueue.nowMs(), "k": "link", "id": peripheral.identifier.uuidString, "on": false])
        again(peripheral)
    }

    private func again(_ p: CBPeripheral) {
        guard wanted.contains(p.identifier), let c = central, c.state == .poweredOn else { return }
        p.delegate = self
        c.connect(p, options: nil)
    }

    func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        let id = peripheral.identifier
        let all = inspecting.contains(id)
        var kinds: [String] = []
        var asked = 0
        let garmin = RideBluetooth.isGarmin(peripheral)
        for svc in peripheral.services ?? [] {
            if let k = RideBluetooth.kind[svc.uuid] { kinds.append(k) }
            // A light's whole service is read (it lists its own modes there), and Garmin's two are opened for the pages to use.
            // A Garmin camera's own services (ABD231xx, 14 Dec) are read whole too, so its controls can be offered.
            let camera = garmin && svc.uuid.uuidString.uppercased().hasPrefix("ABD231")
            let whole = all || camera || svc.uuid == RideBluetooth.lightService || svc.uuid == RideBluetooth.settingsLightService || svc.uuid == RideBluetooth.controlService || svc.uuid == RideBluetooth.setupService || svc.uuid == RideBluetooth.radarService || (garmin && svc.uuid == RideBluetooth.infoService)
            if whole { peripheral.discoverCharacteristics(nil, for: svc); asked += 1 }
            else if let m = RideBluetooth.measurement[svc.uuid] { peripheral.discoverCharacteristics([m], for: svc); asked += 1 }
        }
        pending[id] = asked
        if asked == 0 { queue.put(["t": RideQueue.nowMs(), "k": "ready", "id": id.uuidString, "c": [String]()]) }
        // What the device turned out to be, now that it has said what it offers.
        queue.put(["t": RideQueue.nowMs(), "k": "kinds", "id": id.uuidString, "kinds": kinds])
    }

    func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        let id = peripheral.identifier
        defer {
            let left = (pending[id] ?? 1) - 1
            pending[id] = left
            if left == 0 {
                // Everything the device offers has been found: the pages are told what there is, and take it from there.
                let all = (peripheral.services ?? []).flatMap { $0.characteristics ?? [] }.map { $0.uuid.uuidString.lowercased() }
                queue.put(["t": RideQueue.nowMs(), "k": "ready", "id": id.uuidString, "c": all])
            }
        }
        if inspecting.contains(id) {
            for c in service.characteristics ?? [] {
                var props: [String] = []
                if c.properties.contains(.read) { props.append("read") }
                if c.properties.contains(.write) { props.append("write") }
                if c.properties.contains(.writeWithoutResponse) { props.append("writeNoReply") }
                if c.properties.contains(.notify) { props.append("notify") }
                if c.properties.contains(.indicate) { props.append("indicate") }
                queue.put(["t": RideQueue.nowMs(), "k": "gatt", "id": id.uuidString, "s": service.uuid.uuidString.lowercased(), "c": c.uuid.uuidString.lowercased(), "p": props.joined(separator: ",")])
                // A Garmin unit is left to the pages even while its log is recorded (14 Dec): they hold its connection in
                // the order it needs, and the log records that exchange.
                if RideBluetooth.isGarmin(peripheral) { continue }
                if c.properties.contains(.notify) || c.properties.contains(.indicate) { peripheral.setNotifyValue(true, for: c) }
                if c.properties.contains(.read) { peripheral.readValue(for: c) }
            }
            if !RideBluetooth.isGarmin(peripheral) { return }
        }
        // A Garmin radar or camera light is left alone here, battery and all: the pages listen, read and write in the
        // order those devices need. (Listening to such a radar's plain stream first would keep it from offering the fuller one.)
        // The standard measurements are still listened to on any Garmin device: a Garmin watch broadcasting heart rate,
        // or a Garmin heart-rate strap, carries Garmin's own services too, and its heart rate must not be left unheard.
        let standard = service.uuid == RideBluetooth.heartService || service.uuid == RideBluetooth.powerService || service.uuid == RideBluetooth.speedService
        if RideBluetooth.isGarmin(peripheral) && !standard { return }
        if service.uuid == RideBluetooth.lightService {
            // A Trek light lists its own modes, each in a place of its own; all are read, and the mode in use is listened to.
            for c in service.characteristics ?? [] {
                if c.uuid == RideBluetooth.measurement[service.uuid], c.properties.contains(.notify) { peripheral.setNotifyValue(true, for: c) }
                if c.properties.contains(.read) { peripheral.readValue(for: c) }
            }
            return
        }
        guard let m = RideBluetooth.measurement[service.uuid] else { return }
        for c in service.characteristics ?? [] where c.uuid == m {
            if c.properties.contains(.notify) || c.properties.contains(.indicate) { peripheral.setNotifyValue(true, for: c) }
            if c.properties.contains(.read), service.uuid == RideBluetooth.battService { peripheral.readValue(for: c) }
        }
    }

    private static func isGarmin(_ p: CBPeripheral) -> Bool {
        (p.services ?? []).contains { $0.uuid == controlService || $0.uuid == setupService }
    }

    private func place(_ call: CAPPluginCall) -> (CBPeripheral, CBCharacteristic)? {
        guard let raw = call.getString("id"), let id = UUID(uuidString: raw), let p = peripherals[id], p.state == .connected,
              let sv = call.getString("service"), let ch = call.getString("characteristic") else { call.reject("Not connected."); return nil }
        let cu = CBUUID(string: ch)
        // "*" (14 Dec): the place is looked for in every service the device offers.
        let services = sv == "*" ? (p.services ?? []) : (p.services ?? []).filter { $0.uuid == CBUUID(string: sv) }
        guard let c = services.lazy.compactMap({ $0.characteristics?.first(where: { $0.uuid == cu }) }).first else { call.reject("The device does not offer that."); return nil }
        return (p, c)
    }

    /// Starts or stops listening to one place on a held device.
    func listen(_ call: CAPPluginCall) {
        guard let (p, c) = place(call) else { return }
        p.setNotifyValue(call.getBool("on") ?? true, for: c)
        call.resolve()
    }

    /// Asks a held device for the value at one place; it arrives in the queue like any other packet.
    func read(_ call: CAPPluginCall) {
        guard let (p, c) = place(call) else { return }
        p.readValue(for: c)
        call.resolve()
    }

    /// Sends bytes to one place on a held device: how a light is told its mode.
    func write(_ call: CAPPluginCall) {
        guard let (p, c) = place(call) else { return }
        guard let b64 = call.getString("data"), let data = Data(base64Encoded: b64) else { call.reject("Nothing to send."); return }
        let noReply = (call.getBool("noReply") ?? false) && c.properties.contains(.writeWithoutResponse)
        p.writeValue(data, for: c, type: !noReply && c.properties.contains(.write) ? .withResponse : .withoutResponse)
        if call.getBool("readBack") ?? false, c.properties.contains(.read) { DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { p.readValue(for: c) } }
        call.resolve()
    }

    /// Starts or stops inspecting a device for the device log. Inspecting connects to it if need be and lists all it offers.
    func inspect(_ call: CAPPluginCall) {
        guard let raw = call.getString("id"), let id = UUID(uuidString: raw) else { call.reject("No device named."); return }
        let on = call.getBool("on") ?? true
        whenKnown { s in
            guard s == .poweredOn, let c = self.central else { call.reject(RideBluetooth.word(s)); return }
            if on {
                self.inspecting.insert(id)
                self.wanted.insert(id)
                if let p = self.peripherals[id] ?? c.retrievePeripherals(withIdentifiers: [id]).first { self.reach(p) }
            } else {
                self.inspecting.remove(id)
                if !(call.getBool("keep") ?? false) {
                    self.wanted.remove(id)
                    if let p = self.peripherals[id] { c.cancelPeripheralConnection(p) }
                }
            }
            call.resolve()
        }
    }

    /// A refusal from a device (14 Dec): the pages are told, so a write refused until the phone is paired can be asked
    /// again, and a bond the device has forgotten can be said once.
    private func fault(_ p: CBPeripheral, _ c: CBCharacteristic?, _ op: String, _ e: Error) {
        let n = e as NSError
        var ev: [String: Any] = ["t": RideQueue.nowMs(), "k": "fault", "id": p.identifier.uuidString, "op": op, "code": n.code, "domain": n.domain]
        if let c = c { ev["c"] = c.uuid.uuidString.lowercased() }
        queue.put(ev)
    }

    func peripheral(_ peripheral: CBPeripheral, didUpdateNotificationStateFor characteristic: CBCharacteristic, error: Error?) {
        if let e = error { fault(peripheral, characteristic, "listen", e) }
    }

    func peripheral(_ peripheral: CBPeripheral, didWriteValueFor characteristic: CBCharacteristic, error: Error?) {
        if let e = error { fault(peripheral, characteristic, "write", e) }
    }

    func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
        if let e = error { fault(peripheral, characteristic, "read", e); return }
        guard let value = characteristic.value else { return }
        queue.put([
            "t": RideQueue.nowMs(), "k": "ble", "id": peripheral.identifier.uuidString,
            "c": characteristic.uuid.uuidString.lowercased(), "d": value.base64EncodedString(),
            "s": characteristic.service?.uuid.uuidString.lowercased() ?? "",
        ])
    }
}

/*
 Where the phone is, and the barometer. Positions go in the queue with the time the phone took them. While a ride is
 on, positions keep coming with the app not in front (the phone shows its own blue indicator then).
 */
final class RidePlace: NSObject, CLLocationManagerDelegate {
    private let queue: RideQueue
    private let manager = CLLocationManager()
    private let altimeter = CMAltimeter()
    private var waiting: [CAPPluginCall] = []
    private var running = false
    private var lastBaro: Double = 0

    init(queue: RideQueue) {
        self.queue = queue
        super.init()
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyBest
        manager.distanceFilter = kCLDistanceFilterNone
        manager.activityType = .otherNavigation
        manager.pausesLocationUpdatesAutomatically = false
    }

    private func word() -> String {
        switch manager.authorizationStatus {
        case .authorizedAlways, .authorizedWhenInUse: return "allowed"
        case .denied: return "denied"
        case .restricted: return "restricted"
        default: return "notAsked"
        }
    }

    func start(_ call: CAPPluginCall) {
        let status = manager.authorizationStatus
        if status == .notDetermined {
            waiting.append(call)
            manager.requestWhenInUseAuthorization()
            return
        }
        begin()
        call.resolve(["allowed": word()])
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        if manager.authorizationStatus == .notDetermined { return }
        let calls = waiting
        waiting = []
        if !calls.isEmpty { begin() }
        calls.forEach { $0.resolve(["allowed": word()]) }
    }

    private func begin() {
        let status = manager.authorizationStatus
        guard status == .authorizedAlways || status == .authorizedWhenInUse else { return }
        if !running {
            running = true
            manager.startUpdatingLocation()
        }
        if CMAltimeter.isRelativeAltitudeAvailable() {
            altimeter.startRelativeAltitudeUpdates(to: OperationQueue.main) { [weak self] data, _ in
                guard let self = self, let d = data else { return }
                let now = RideQueue.nowMs()
                // Once a second is plenty for climbing.
                if now - self.lastBaro < 900 { return }
                self.lastBaro = now
                self.queue.put(["t": now, "k": "baro", "rel": d.relativeAltitude.doubleValue])
            }
        }
    }

    /// A ride started from the Apple Watch with the pages asleep: position keeps coming in the background, as when the
    /// pages start a ride (the pages say the same again when they wake).
    func riding() {
        begin()
        background(true)
    }

    func stop() {
        if running { manager.stopUpdatingLocation() }
        running = false
        altimeter.stopRelativeAltitudeUpdates()
    }

    func background(_ on: Bool) {
        let status = manager.authorizationStatus
        guard status == .authorizedAlways || status == .authorizedWhenInUse else { return }
        manager.allowsBackgroundLocationUpdates = on
        manager.showsBackgroundLocationIndicator = on
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        for l in locations {
            var e: [String: Any] = [
                "t": l.timestamp.timeIntervalSince1970 * 1000, "k": "loc",
                "lat": l.coordinate.latitude, "lon": l.coordinate.longitude, "acc": l.horizontalAccuracy,
            ]
            if l.verticalAccuracy > 0 { e["alt"] = l.altitude; e["vacc"] = l.verticalAccuracy }
            if l.speed >= 0 { e["spd"] = l.speed }
            if l.course >= 0 { e["crs"] = l.course }
            queue.put(e)
        }
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        // A position that cannot be had for a moment is not an error to tell the rider of: the next one follows.
    }
}

// Copied unchanged from Antogo's iPhone side (main line, release of 3 Dec, build 418), so that both apps hold a folder the same way.
// MARK: - The folder that keeps the rider's devices in step (2 Dec 2026)

/// A fault with the folder, in one of the kinds the pages have words for: unreachable, permission, arriving,
/// unreadable, unwritable.
struct FolderFault: Error {
    let kind: String
    let message: String
}

/// The folder the rider chose in Apple's Files window: iCloud Drive, or any storage app that offers its folders there.
/// The choice is kept as a bookmark (Apple's way of keeping an app's permission to a folder between one opening and
/// the next), on this device only. Every read and write goes through Apple's file coordinator, so a storage app is
/// told to fetch a file before it is read and to carry one away after it is written.
final class AntogoFolder: NSObject, UIDocumentPickerDelegate {
    private let kept: String
    init(key: String) { self.kept = key; super.init() }
    private var asking: CAPPluginCall?
    private let queue = DispatchQueue(label: "antogo.folder", qos: .utility)

    private static func label(_ url: URL) -> String {
        let name = url.lastPathComponent
        let path = url.path
        if path.contains("com~apple~CloudDocs") { return "\(name), in iCloud Drive" }
        if path.range(of: "dropbox", options: .caseInsensitive) != nil { return "\(name), in Dropbox" }
        if path.range(of: "onedrive", options: .caseInsensitive) != nil { return "\(name), in OneDrive" }
        if path.range(of: "google", options: .caseInsensitive) != nil { return "\(name), in Google Drive" }
        return name
    }

    private func fail(_ call: CAPPluginCall, _ error: Error) {
        if let f = error as? FolderFault { call.reject(f.message, f.kind) }
        else { call.reject(error.localizedDescription, "unreachable") }
    }

    // Choosing, holding and letting go

    func choose(from vc: UIViewController, _ call: CAPPluginCall) {
        asking?.resolve(["chosen": false])
        asking = call
        let picker = UIDocumentPickerViewController(forOpeningContentTypes: [UTType.folder])
        picker.delegate = self
        picker.allowsMultipleSelection = false
        vc.present(picker, animated: true)
    }

    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        guard let call = asking else { return }
        asking = nil
        guard let url = urls.first else { call.resolve(["chosen": false]); return }
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        do {
            let mark = try url.bookmarkData(options: [], includingResourceValuesForKeys: nil, relativeTo: nil)
            UserDefaults.standard.set(mark, forKey: self.kept)
            call.resolve(["chosen": true, "label": AntogoFolder.label(url)])
        } catch {
            call.reject("This device could not keep access to the folder you chose. \(error.localizedDescription)", "unreachable")
        }
    }

    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        asking?.resolve(["chosen": false])
        asking = nil
    }

    func held(_ call: CAPPluginCall) {
        queue.async {
            guard UserDefaults.standard.data(forKey: self.kept) != nil else { call.resolve(["held": false]); return }
            do { let url = try self.root(); call.resolve(["held": true, "label": AntogoFolder.label(url)]) }
            catch { self.fail(call, error) }
        }
    }

    func forget(_ call: CAPPluginCall) {
        UserDefaults.standard.removeObject(forKey: self.kept)
        call.resolve()
    }

    /// The folder, from the bookmark kept when it was chosen.
    private func root() throws -> URL {
        guard let mark = UserDefaults.standard.data(forKey: self.kept) else { throw FolderFault(kind: "unreachable", message: "You have not chosen your Antogo folder on this device yet.") }
        var stale = false
        let url: URL
        do { url = try URL(resolvingBookmarkData: mark, options: [], relativeTo: nil, bookmarkDataIsStale: &stale) }
        catch { throw FolderFault(kind: "unreachable", message: "Your Antogo folder could not be found. It may have been moved or renamed, or you may be signed out of its storage app.") }
        if stale, url.startAccessingSecurityScopedResource() {
            if let fresh = try? url.bookmarkData(options: [], includingResourceValuesForKeys: nil, relativeTo: nil) { UserDefaults.standard.set(fresh, forKey: self.kept) }
            url.stopAccessingSecurityScopedResource()
        }
        return url
    }

    /// Work done inside the folder, with Apple's permission to it taken up for just that long.
    private func within<T>(_ work: (URL) throws -> T) throws -> T {
        let url = try root()
        guard url.startAccessingSecurityScopedResource() else { throw FolderFault(kind: "permission", message: "This device is no longer allowed to open your Antogo folder. Choose your Antogo folder again.") }
        defer { url.stopAccessingSecurityScopedResource() }
        return try work(url)
    }

    /// A file inside the folder: never a name that climbs out of it.
    private func place(_ root: URL, _ rel: String) throws -> URL {
        var u = root
        for part in rel.split(separator: "/", omittingEmptySubsequences: true).map(String.init) {
            if part == ".." || part == "." || part.contains("\0") { throw FolderFault(kind: "unreadable", message: "Not a file name.") }
            u.appendPathComponent(part)
        }
        return u
    }

    // Listing, reading and writing

    func list(_ call: CAPPluginCall) {
        let rel = call.getString("dir") ?? ""
        queue.async {
            do {
                let entries: [[String: Any]] = try self.within { (root: URL) -> [[String: Any]] in
                    let dir = try self.place(root, rel)
                    var out: [[String: Any]] = []
                    var coordError: NSError?
                    var inner: Error?
                    NSFileCoordinator().coordinate(readingItemAt: dir, options: [], error: &coordError) { u in
                        var isDir: ObjCBool = false
                        guard FileManager.default.fileExists(atPath: u.path, isDirectory: &isDir), isDir.boolValue else { return }
                        do {
                            let keys: [URLResourceKey] = [.isDirectoryKey, .fileSizeKey, .contentModificationDateKey, .ubiquitousItemDownloadingStatusKey]
                            for item in try FileManager.default.contentsOfDirectory(at: u, includingPropertiesForKeys: keys, options: []) {
                                var name = item.lastPathComponent
                                var cloudOnly = false
                                // iCloud Drive lists a file it has taken off this device as ".name.icloud".
                                if name.hasPrefix("."), name.hasSuffix(".icloud") { name = String(name.dropFirst().dropLast(7)); cloudOnly = true }
                                else if name.hasPrefix(".") || name.hasSuffix(".tmp") { continue }
                                let v = try? item.resourceValues(forKeys: Set(keys))
                                if let status = v?.ubiquitousItemDownloadingStatus, status == .notDownloaded { cloudOnly = true }
                                var e: [String: Any] = ["name": name]
                                if v?.isDirectory == true { e["dir"] = true }
                                if let size = v?.fileSize { e["size"] = size }
                                if let when = v?.contentModificationDate { e["modified"] = when.timeIntervalSince1970 * 1000 }
                                if cloudOnly { e["cloudOnly"] = true }
                                out.append(e)
                            }
                        } catch { inner = error }
                    }
                    if let e = coordError { throw FolderFault(kind: "unreachable", message: "Your Antogo folder could not be reached. \(e.localizedDescription)") }
                    if let e = inner { throw FolderFault(kind: "unreachable", message: "The files in your Antogo folder could not be listed. \(e.localizedDescription)") }
                    return out
                }
                call.resolve(["entries": entries])
            } catch { self.fail(call, error) }
        }
    }

    /// A file's text, or with `bytes` its contents as base64 (a ride's original file).
    func read(_ call: CAPPluginCall, bytes: Bool) {
        guard let rel = call.getString("path") else { call.reject("No file named.", "unreadable"); return }
        queue.async {
            do {
                let text: String? = try self.within { (root: URL) -> String? in
                    let u = try self.place(root, rel)
                    let fm = FileManager.default
                    if !fm.fileExists(atPath: u.path) {
                        let stub = u.deletingLastPathComponent().appendingPathComponent("." + u.lastPathComponent + ".icloud")
                        if fm.fileExists(atPath: stub.path) {
                            try? fm.startDownloadingUbiquitousItem(at: u)
                            throw FolderFault(kind: "arriving", message: "This file has not arrived on this device yet.")
                        }
                        return nil
                    }
                    if let status = try? u.resourceValues(forKeys: [.ubiquitousItemDownloadingStatusKey]).ubiquitousItemDownloadingStatus, status == .notDownloaded {
                        try? fm.startDownloadingUbiquitousItem(at: u)
                        throw FolderFault(kind: "arriving", message: "This file has not arrived on this device yet.")
                    }
                    var coordError: NSError?
                    var got: String?
                    var inner: Error?
                    NSFileCoordinator().coordinate(readingItemAt: u, options: [], error: &coordError) { r in
                        do { got = bytes ? try Data(contentsOf: r).base64EncodedString() : try String(contentsOf: r, encoding: .utf8) } catch { inner = error }
                    }
                    if let e = coordError { throw FolderFault(kind: "arriving", message: "This file cannot be read yet: \(e.localizedDescription)") }
                    if let e = inner { throw FolderFault(kind: "unreadable", message: "This file cannot be read: \(e.localizedDescription)") }
                    return got
                }
                if let text = text { call.resolve(["found": true, "text": text]) } else { call.resolve(["found": false]) }
            } catch { self.fail(call, error) }
        }
    }

    /// Write a whole file from its text, or with `bytes` from base64.
    func write(_ call: CAPPluginCall, bytes: Bool) {
        guard let rel = call.getString("path"), let text = call.getString("text") else { call.reject("Nothing to write.", "unwritable"); return }
        let payload: Data
        if bytes { guard let d = Data(base64Encoded: text) else { call.reject("Nothing to write.", "unwritable"); return }; payload = d } else { payload = Data(text.utf8) }
        queue.async {
            do {
                try self.within { (root: URL) -> Void in
                    let u = try self.place(root, rel)
                    do { try FileManager.default.createDirectory(at: u.deletingLastPathComponent(), withIntermediateDirectories: true) }
                    catch { throw FolderFault(kind: "unwritable", message: "Your Antogo folder could not be written to. \(error.localizedDescription)") }
                    var coordError: NSError?
                    var inner: Error?
                    NSFileCoordinator().coordinate(writingItemAt: u, options: .forReplacing, error: &coordError) { w in
                        // Written whole and moved into place, so no other device is ever handed half a file.
                        do { try payload.write(to: w, options: .atomic) } catch { inner = error }
                    }
                    if let e = coordError { throw FolderFault(kind: "unwritable", message: "Your Antogo folder could not be written to. \(e.localizedDescription)") }
                    if let e = inner { throw FolderFault(kind: "unwritable", message: "Your Antogo folder could not be written to. \(e.localizedDescription)") }
                }
                call.resolve()
            } catch { self.fail(call, error) }
        }
    }
}

// MARK: - Weather (4 Dec 2026, build 4 of the brief)

/// Apple's weather service, put in plain numbers for the pages: temperatures in Celsius, speeds in metres a second,
/// directions in degrees, times in milliseconds since 1970. The pages convert for the rider.
@available(iOS 16.0, *)
enum AntogoWeather {
    private static func ms(_ d: Date) -> Double { d.timeIntervalSince1970 * 1000 }
    private static func c(_ t: Measurement<UnitTemperature>) -> Double { t.converted(to: .celsius).value }
    private static func mps(_ s: Measurement<UnitSpeed>) -> Double { s.converted(to: .metersPerSecond).value }
    private static func deg(_ a: Measurement<UnitAngle>) -> Double { a.converted(to: .degrees).value }

    /// `brief` is for points ahead on a route: the forecast only, without the place name or Apple's credit.
    static func fetch(lat: Double, lon: Double, brief: Bool, call: CAPPluginCall) async {
        let spot = CLLocation(latitude: lat, longitude: lon)
        do {
            let (now, hourly, daily) = try await WeatherService.shared.weather(for: spot, including: .current, .hourly, .daily)
            let start = Date().addingTimeInterval(-3600)
            let hours: [[String: Any]] = hourly.forecast.filter { $0.date >= start }.prefix(25).map { h in
                var o: [String: Any] = [
                    "t": ms(h.date), "cond": h.condition.rawValue, "symbol": h.symbolName, "tempC": c(h.temperature),
                    "windMs": mps(h.wind.speed), "windDeg": deg(h.wind.direction), "rain": h.precipitationChance, "day": h.isDaylight,
                ]
                if let g = h.wind.gust { o["gustMs"] = mps(g) }
                return o
            }
            let days: [[String: Any]] = daily.forecast.prefix(10).map { d in
                var o: [String: Any] = [
                    "t": ms(d.date), "cond": d.condition.rawValue, "symbol": d.symbolName,
                    "hiC": c(d.highTemperature), "loC": c(d.lowTemperature), "rain": d.precipitationChance,
                    "windMs": mps(d.wind.speed), "windDeg": deg(d.wind.direction),
                ]
                if let r = d.sun.sunrise { o["rise"] = ms(r) }
                if let s = d.sun.sunset { o["set"] = ms(s) }
                return o
            }
            var out: [String: Any] = [
                "at": ms(Date()), "lat": lat, "lon": lon,
                "now": [
                    "t": ms(now.date), "cond": now.condition.rawValue, "symbol": now.symbolName, "tempC": c(now.temperature),
                    "feelsC": c(now.apparentTemperature), "windMs": mps(now.wind.speed), "windDeg": deg(now.wind.direction),
                    "day": now.isDaylight, "cloud": now.cloudCover, "humidity": now.humidity,
                ] as [String: Any],
                "hours": hours, "days": days,
            ]
            if let g = now.wind.gust, var n = out["now"] as? [String: Any] { n["gustMs"] = mps(g); out["now"] = n }
            // The next hour minute by minute, asked for on its own: Apple offers it only in some countries, and when it
            // is missing or fails, everything else still comes back and the pages fall back to the hourly forecast.
            let minute: Forecast<MinuteWeather>? = try? await WeatherService.shared.weather(for: spot, including: .minute)
            if let f = minute {
                out["minutes"] = f.forecast.prefix(61).map { m -> [String: Any] in
                    [
                        "t": ms(m.date), "chance": m.precipitationChance,
                        "mmh": m.precipitationIntensity.converted(to: .metersPerSecond).value * 3_600_000,
                        "kind": m.precipitation.rawValue,
                    ]
                }
            }
            if brief { call.resolve(out); return }
            if let a = try? await WeatherService.shared.attribution {
                out["service"] = a.serviceName
                out["markDark"] = a.combinedMarkDarkURL.absoluteString
                out["markLight"] = a.combinedMarkLightURL.absoluteString
                out["legal"] = a.legalPageURL.absoluteString
            }
            if let p = try? await CLGeocoder().reverseGeocodeLocation(spot).first {
                if let name = p.locality ?? p.subAdministrativeArea ?? p.name { out["place"] = name }
            }
            call.resolve(out)
        } catch {
            call.reject("weather: \(error.localizedDescription)")
        }
    }
}

// MARK: - Apple Music (4 Dec 2026, build 5 of the brief)

/// The Music app's player, seen and steered from Cockpit. Apple tells another app only the song playing, not what comes
/// after it, so "what's next" is known only for a playlist Cockpit itself started: Cockpit keeps that list and its place.
final class RideMusic {
    static let shared = RideMusic()
    private let player = MPMusicPlayerController.systemMusicPlayer
    /// The songs of the playlist Cockpit started, in the order they play.
    private var ours: [MPMediaItem] = []
    private var artKey: UInt64 = 0
    private var art: String?
    /// The system's volume control, kept off screen: the only way an app may set the volume, and a reading of it that
    /// stays current. It is made as soon as music is first asked about, and put back in the window if it has left, so it
    /// is ready before the rider first reaches for it (5 Dec: the first touch did nothing, as the control was not ready).
    private var volumeView: MPVolumeView?
    private func volumeSlider() -> UISlider? {
        if volumeView?.window == nil {
            guard let w = UIApplication.shared.connectedScenes.compactMap({ ($0 as? UIWindowScene)?.windows.first }).first else { return nil }
            let v = volumeView ?? MPVolumeView(frame: CGRect(x: -2000, y: -2000, width: 40, height: 40))
            w.addSubview(v)
            volumeView = v
        }
        volumeView?.setNeedsLayout()
        volumeView?.layoutIfNeeded()
        return volumeView?.subviews.compactMap { $0 as? UISlider }.first
    }
    /// The phone's volume now. The system control follows every change, from the buttons on the phone or on headphones;
    /// the sound session's own figure goes stale while Cockpit's sound is idle, so it is used only if the control is not there.
    private func volumeNow() -> Float {
        if let s = volumeSlider() { return s.value }
        return AVAudioSession.sharedInstance().outputVolume
    }

    private func word(_ s: MPMediaLibraryAuthorizationStatus) -> String {
        switch s { case .authorized: return "allowed"; case .denied: return "denied"; case .restricted: return "restricted"; default: return "notAsked" }
    }

    func allow(_ call: CAPPluginCall) {
        MPMediaLibrary.requestAuthorization { s in DispatchQueue.main.async { call.resolve(["allowed": self.word(s)]) } }
    }

    func state(_ call: CAPPluginCall) {
        var out: [String: Any] = ["allowed": word(MPMediaLibrary.authorizationStatus()), "volume": volumeNow()]
        out["playing"] = player.playbackState == .playing
        guard MPMediaLibrary.authorizationStatus() == .authorized, let item = player.nowPlayingItem else { call.resolve(out); return }
        out["title"] = item.title ?? ""
        out["artist"] = item.artist ?? ""
        out["album"] = item.albumTitle ?? ""
        out["id"] = String(item.persistentID)
        out["duration"] = item.playbackDuration
        let t = player.currentPlaybackTime
        if t.isFinite { out["position"] = t }
        if item.persistentID != artKey {
            artKey = item.persistentID
            art = item.artwork?.image(at: CGSize(width: 160, height: 160))?.jpegData(compressionQuality: 0.7)?.base64EncodedString()
        }
        if let a = art { out["art"] = a }
        // What comes next, when the playlist playing is the one Cockpit started.
        if !ours.isEmpty, let at = ours.firstIndex(where: { $0.persistentID == item.persistentID }) {
            out["fromCockpit"] = true
            out["next"] = ours[(at + 1)..<min(ours.count, at + 4)].map { ["title": $0.title ?? "", "artist": $0.artist ?? ""] }
        }
        call.resolve(out)
    }

    /// For the watch's music page (board 7): what is playing, and the volume, with no picture.
    func snapshot() -> [String: Any] {
        var out: [String: Any] = ["ok": MPMediaLibrary.authorizationStatus() == .authorized, "p": player.playbackState == .playing, "v": Double(volumeNow())]
        if MPMediaLibrary.authorizationStatus() == .authorized, let item = player.nowPlayingItem {
            out["t"] = item.title ?? ""
            out["a"] = item.artist ?? ""
        }
        return out
    }
    /// The watch's music buttons, done here at once (the phone may be locked): the same as Cockpit's own music page.
    func fromWatch(_ what: String, volumeStep: Float) {
        switch what {
        case "toggle": if player.playbackState == .playing { player.pause() } else { player.play() }
        case "next": player.skipToNextItem()
        case "prev": if player.currentPlaybackTime > 4 { player.skipToBeginning() } else { player.skipToPreviousItem() }
        case "up": setVolume(min(1, volumeNow() + volumeStep), tries: 4)
        case "down": setVolume(max(0, volumeNow() - volumeStep), tries: 4)
        default: break
        }
    }

    func act(_ call: CAPPluginCall) {
        switch call.getString("do") ?? "" {
        case "play": player.play()
        case "pause": player.pause()
        case "toggle": if player.playbackState == .playing { player.pause() } else { player.play() }
        case "next": player.skipToNextItem()
        case "prev":
            // As in the Music app: back to the start of the song, unless it has only just begun.
            if player.currentPlaybackTime > 4 { player.skipToBeginning() } else { player.skipToPreviousItem() }
        default: break
        }
        call.resolve()
    }

    func volume(_ call: CAPPluginCall) {
        guard let v = call.getDouble("v") else { call.resolve(); return }
        setVolume(Float(max(0, min(1, v))), tries: 4)
        call.resolve()
    }
    /// Sets the volume through the system control; if the control is not ready yet, tries again a moment later.
    private func setVolume(_ v: Float, tries: Int) {
        if let s = volumeSlider() {
            s.setValue(v, animated: false)
            s.sendActions(for: .valueChanged)
        } else if tries > 0 {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { self.setVolume(v, tries: tries - 1) }
        }
    }

    func playlists(_ call: CAPPluginCall) {
        guard MPMediaLibrary.authorizationStatus() == .authorized else { call.resolve(["allowed": word(MPMediaLibrary.authorizationStatus()), "lists": []]); return }
        let lists = (MPMediaQuery.playlists().collections ?? []).compactMap { c -> [String: Any]? in
            guard let p = c as? MPMediaPlaylist, p.count > 0 else { return nil }
            return ["id": String(p.persistentID), "name": p.name ?? "Playlist", "count": p.count]
        }
        call.resolve(["allowed": "allowed", "lists": lists])
    }

    func play(_ call: CAPPluginCall) {
        guard let raw = call.getString("id"), let pid = UInt64(raw) else { call.reject("No playlist named."); return }
        let q = MPMediaQuery.playlists()
        q.addFilterPredicate(MPMediaPropertyPredicate(value: NSNumber(value: pid), forProperty: MPMediaPlaylistPropertyPersistentID))
        guard let list = q.collections?.first, list.count > 0 else { call.reject("That playlist is not on this phone."); return }
        var items = list.items
        // Shuffled here, not by the Music app, so Cockpit knows the order and can show what comes next.
        if call.getBool("shuffle") ?? false { items.shuffle() }
        ours = items
        player.shuffleMode = .off
        player.setQueue(with: MPMediaItemCollection(items: items))
        player.play()
        call.resolve()
    }
}

// MARK: - Apple Health (9 Dec 2026, brief part 4)

/// One ride as the pages send it (src/health.ts, HealthRide). Times are milliseconds since 1970.
struct HealthRide: Decodable {
    let id: String
    let start: Double
    let end: Double
    let distanceM: Double
    let energyKcal: Double?
    /// [time, beats a minute]
    let hr: [[Double]]
    /// [from, to, metres]
    let dist: [[Double]]
    /// [time, latitude, longitude, height or null]
    let route: [[Double?]]
    /// [from, to]
    let pauses: [[Double]]
    /// The ride's file name in the Antogo folder.
    let file: String?
}

enum RideHealthError: LocalizedError {
    case refused
    var errorDescription: String? { return "Apple Health did not take the ride." }
}

/*
 Saving a ride to Apple Health. Cockpit asks to write a cycling workout, its distance, its energy, heart rate and the
 route, and asks to read nothing. Each workout carries the ride's id as Apple's external id and as "AntogoRideId", the
 name of its file in the Antogo folder as "AntogoRideFile", and "AntogoRecordedBy", so Antogo can tell a ride in Health
 from a second copy of it. A ride is written once: the pages mark it when it is written, and this side also looks for a
 workout with the same id first (it can see the workouts Cockpit itself wrote).
 */
final class RideHealth {
    static let shared = RideHealth()
    private let store = HKHealthStore()

    /// Everything Cockpit may write. Nothing is asked to be read.
    private var writeTypes: Set<HKSampleType> {
        var types: Set<HKSampleType> = [HKObjectType.workoutType(), HKSeriesType.workoutRoute()]
        for id in [HKQuantityTypeIdentifier.distanceCycling, .heartRate, .activeEnergyBurned] {
            if let t = HKObjectType.quantityType(forIdentifier: id) { types.insert(t) }
        }
        return types
    }

    private func word(_ s: HKAuthorizationStatus) -> String {
        switch s {
        case .sharingAuthorized: return "allowed"
        case .sharingDenied: return "denied"
        default: return "notAsked"
        }
    }
    private func allowed(_ t: HKObjectType) -> Bool { return store.authorizationStatus(for: t) == .sharingAuthorized }

    /// Whether workouts may be written now. Never shows Apple's prompt.
    func state(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else { call.resolve(["allowed": "unavailable"]); return }
        call.resolve(["allowed": word(store.authorizationStatus(for: HKObjectType.workoutType()))])
    }

    /// Apple's prompt, if the rider has not been asked; then whether workouts may be written.
    func allow(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else { call.resolve(["allowed": "unavailable"]); return }
        store.requestAuthorization(toShare: writeTypes, read: nil) { _, _ in
            DispatchQueue.main.async { call.resolve(["allowed": self.word(self.store.authorizationStatus(for: HKObjectType.workoutType()))]) }
        }
    }

    /// Writes one ride. Resolves with saved true or false (and why); never leaves a half-made workout behind.
    func save(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else { call.resolve(["saved": false, "why": "unavailable"]); return }
        guard let text = call.getString("ride"), let data = text.data(using: .utf8), let ride = try? JSONDecoder().decode(HealthRide.self, from: data) else {
            call.resolve(["saved": false, "why": "The ride could not be read."])
            return
        }
        guard allowed(HKObjectType.workoutType()) else { call.resolve(["saved": false, "why": "notAllowed"]); return }
        Task {
            if let uuid = await self.already(ride.id) { call.resolve(["saved": true, "already": true, "uuid": uuid]); return }
            do {
                let uuid = try await self.write(ride)
                call.resolve(["saved": true, "uuid": uuid])
            } catch {
                call.resolve(["saved": false, "why": error.localizedDescription])
            }
        }
    }

    /// A workout Cockpit already wrote for this ride, if Health shows it.
    private func already(_ id: String) async -> String? {
        return await withCheckedContinuation { (done: CheckedContinuation<String?, Never>) in
            let match = HKQuery.predicateForObjects(withMetadataKey: HKMetadataKeyExternalUUID, allowedValues: [id])
            let q = HKSampleQuery(sampleType: HKObjectType.workoutType(), predicate: match, limit: 1, sortDescriptors: nil) { _, samples, _ in
                done.resume(returning: samples?.first?.uuid.uuidString)
            }
            self.store.execute(q)
        }
    }

    /// One step of HealthKit's own, waited for.
    private func step(_ work: @escaping (@escaping (Bool, Error?) -> Void) -> Void) async throws {
        try await withCheckedThrowingContinuation { (done: CheckedContinuation<Void, Error>) in
            work { ok, error in
                if let error = error { done.resume(throwing: error) } else if !ok { done.resume(throwing: RideHealthError.refused) } else { done.resume() }
            }
        }
    }

    private func write(_ ride: HealthRide) async throws -> String {
        let date = { (ms: Double) -> Date in Date(timeIntervalSince1970: ms / 1000) }
        let start = date(ride.start), end = date(max(ride.end, ride.start + 1000))
        let device = HKDevice.local()
        let config = HKWorkoutConfiguration()
        config.activityType = .cycling
        config.locationType = ride.route.isEmpty ? .unknown : .outdoor
        let builder = HKWorkoutBuilder(healthStore: store, configuration: config, device: device)
        do {
            try await step { builder.beginCollection(withStart: start, completion: $0) }
            var samples: [HKSample] = []
            if let t = HKObjectType.quantityType(forIdentifier: .distanceCycling), allowed(t) {
                for p in ride.dist where p.count >= 3 && p[2] > 0 && p[1] > p[0] {
                    samples.append(HKQuantitySample(type: t, quantity: HKQuantity(unit: .meter(), doubleValue: p[2]), start: date(p[0]), end: date(p[1]), device: device, metadata: nil))
                }
            }
            if let t = HKObjectType.quantityType(forIdentifier: .heartRate), allowed(t) {
                let bpm = HKUnit.count().unitDivided(by: .minute())
                for p in ride.hr where p.count >= 2 && p[1] > 0 {
                    samples.append(HKQuantitySample(type: t, quantity: HKQuantity(unit: bpm, doubleValue: p[1]), start: date(p[0]), end: date(p[0]), device: device, metadata: nil))
                }
            }
            if let kcal = ride.energyKcal, kcal > 0, let t = HKObjectType.quantityType(forIdentifier: .activeEnergyBurned), allowed(t) {
                samples.append(HKQuantitySample(type: t, quantity: HKQuantity(unit: .kilocalorie(), doubleValue: kcal), start: start, end: end, device: device, metadata: nil))
            }
            var i = 0
            while i < samples.count {
                let part = Array(samples[i..<min(samples.count, i + 500)])
                try await step { builder.add(part, completion: $0) }
                i += 500
            }
            // Pauses and stops: a pause and a resume each, in order, never overlapping (src/health.ts merges them).
            var events: [HKWorkoutEvent] = []
            for p in ride.pauses where p.count >= 2 && p[1] > p[0] {
                events.append(HKWorkoutEvent(type: .pause, dateInterval: DateInterval(start: date(p[0]), duration: 0), metadata: nil))
                events.append(HKWorkoutEvent(type: .resume, dateInterval: DateInterval(start: date(p[1]), duration: 0), metadata: nil))
            }
            if !events.isEmpty { try await step { builder.addWorkoutEvents(events, completion: $0) } }
            var meta: [String: Any] = [HKMetadataKeyExternalUUID: ride.id, "AntogoRideId": ride.id, "AntogoRecordedBy": "Antogo Cockpit"]
            if let f = ride.file { meta["AntogoRideFile"] = f }
            try await step { builder.addMetadata(meta, completion: $0) }
            try await step { builder.endCollection(withEnd: end, completion: $0) }
        } catch {
            builder.discardWorkout()
            throw error
        }
        let workout: HKWorkout = try await withCheckedThrowingContinuation { (done: CheckedContinuation<HKWorkout, Error>) in
            builder.finishWorkout { w, error in
                if let w = w { done.resume(returning: w) } else { done.resume(throwing: error ?? RideHealthError.refused) }
            }
        }
        // The route, joined to the workout. If it cannot be saved, the workout stays without it.
        if !ride.route.isEmpty && allowed(HKSeriesType.workoutRoute()) {
            let route = HKWorkoutRouteBuilder(healthStore: store, device: device)
            let points: [CLLocation] = ride.route.compactMap { p -> CLLocation? in
                guard p.count >= 3, let t = p[0], let la = p[1], let lo = p[2] else { return nil }
                let alt: Double? = p.count > 3 ? p[3] : nil
                return CLLocation(coordinate: CLLocationCoordinate2D(latitude: la, longitude: lo), altitude: alt ?? 0, horizontalAccuracy: 5, verticalAccuracy: alt == nil ? -1 : 10, timestamp: date(t))
            }
            do {
                var k = 0
                while k < points.count {
                    let part = Array(points[k..<min(points.count, k + 1000)])
                    try await step { route.insertRouteData(part, completion: $0) }
                    k += 1000
                }
                let _: HKWorkoutRoute = try await withCheckedThrowingContinuation { (done: CheckedContinuation<HKWorkoutRoute, Error>) in
                    route.finishRoute(with: workout, metadata: nil) { r, error in
                        if let r = r { done.resume(returning: r) } else { done.resume(throwing: error ?? RideHealthError.refused) }
                    }
                }
            } catch {
                route.discard()
            }
        }
        return workout.uuid.uuidString
    }
}
