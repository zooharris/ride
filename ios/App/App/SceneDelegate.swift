import UIKit
import Capacitor
import CoreBluetooth
import CoreLocation
import CoreMotion

/*
 Antogo Ride for iPhone (2 Dec 2026). The pages are packed inside the app and run in Apple's own web engine. This file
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
 */

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }
        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = RideBridgeViewController()
        window?.makeKeyAndVisible()
        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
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

    func put(_ e: [String: Any]) {
        if events.count >= limit { events.removeFirst(limit / 10) }
        events.append(e)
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
        CAPPluginMethod(name: "btScan", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "btStopScan", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "btUse", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "btDrop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "btWrite", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "btInspect", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "btNotify", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "btRead", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "locStart", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "locStop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "riding", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "drain", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "share", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "device", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "screen", returnType: CAPPluginReturnPromise),
    ]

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
    /// Garmin's own control and set-up services, on the Varia radar and camera light. The pages drive these themselves.
    private static let controlService = CBUUID(string: "6A4E2F00-667B-11E3-949A-0800200C9A66")
    private static let setupService = CBUUID(string: "6A4E2800-667B-11E3-949A-0800200C9A66")
    /// What a Varia camera light announces; it names none of its services in its announcement.
    private static let garminAdvert = CBUUID(string: "FE1F")
    private static let services: [CBUUID] = [heartService, powerService, speedService, radarService, lightService, garminAdvert]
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
    ]
    private static let kind: [CBUUID: String] = [heartService: "hr", powerService: "power", speedService: "speed", radarService: "radar", lightService: "light", controlService: "garmin", garminAdvert: "garmin"]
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
            c.scanForPeripherals(withServices: self.wide ? nil : RideBluetooth.services, options: [CBCentralManagerScanOptionAllowDuplicatesKey: false])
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
        // In a wide search, devices with no name and nothing known on offer are left out: there are dozens in any street.
        if wide, (name ?? "").isEmpty, !services.contains(where: { RideBluetooth.kind[$0] != nil }) { return }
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

    func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
        again(peripheral)
    }

    func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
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
            let whole = all || svc.uuid == RideBluetooth.lightService || svc.uuid == RideBluetooth.controlService || svc.uuid == RideBluetooth.setupService || svc.uuid == RideBluetooth.radarService || (garmin && svc.uuid == RideBluetooth.infoService)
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
                if c.properties.contains(.notify) || c.properties.contains(.indicate) { peripheral.setNotifyValue(true, for: c) }
                if c.properties.contains(.read) { peripheral.readValue(for: c) }
            }
            return
        }
        // A Garmin radar or camera light is left alone here, battery and all: the pages listen, read and write in the
        // order those devices need. (Listening to such a radar's plain stream first would keep it from offering the fuller one.)
        if RideBluetooth.isGarmin(peripheral) { return }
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
        let su = CBUUID(string: sv), cu = CBUUID(string: ch)
        guard let c = p.services?.first(where: { $0.uuid == su })?.characteristics?.first(where: { $0.uuid == cu }) else { call.reject("The device does not offer that."); return nil }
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

    func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
        guard error == nil, let value = characteristic.value else { return }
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
