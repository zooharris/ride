import UIKit
import Capacitor
import Security
import CoreBluetooth
import UniformTypeIdentifiers
import HealthKit
import CoreLocation

/*
 Antogo for iPhone and iPad (24 Nov 2026). Every page is packed inside the app (App/public, copied from the same pages
 the web version and the Mac app publish) and runs in Apple's own web engine, as every iOS app must. This file holds
 the app's own small side: the few things a page may not do, offered to the pages as the "AntogoNative" plugin and
 wrapped by src/shell.ts in the same shape as the Mac app's.

 - fetch: asks one of the services a rider connects (Garmin with a personal key, Intervals.icu, the rider's AI
   provider) on the pages' behalf. It reaches those addresses only; it is not a general way out to the internet.
 - keyRead / keySave / keyForget: the Garmin key, kept in the iPhone's own password store (the Keychain), on this
   device only: never in the app's data, a backup, or iCloud.
 - share: hands files (a backup, exported rides) to the system's share and save sheet: Files, iCloud Drive, AirDrop.
 - bt… : the iPhone's or iPad's own Bluetooth (25 Nov 2026), for the ride player: finding trainers and sensors nearby,
   connecting, reading, writing and listening. Apple's web engine has no Bluetooth, so the pages reach it here; the
   pages decide what to say to a device (src/player/ble), this side only carries it.
 - keepAwake: keeps the screen on during a ride, and lets it dim again afterwards.
 - folder… : the folder the rider chose to keep their devices in step (2 Dec 2026): chosen in Apple's own Files
   window, held from then on, and listed, read and written only inside it. The pages never name a place outside it.
 - health… : Apple Health (11 Dec 2026): reading what the rider allows, and saving sessions ridden in the player, each
   only once the rider turns it on in the pages; Apple's prompts appear only from healthAllowRead and healthAllowSave
   (AntogoHealth, below). Read data goes to the pages, which keep it on the device.
 - tour / turn: the same test build's tour of the phone's ride screens, and the screen turned for it.
 - selfTest / report: only in the test build the publishing machine runs in Apple's simulator (never in the app riders
   get): whether a self-test was asked for, and where its result is written.
 */

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = AntogoBridgeViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }
}

/// The page's window, with Antogo's own plugin registered before the pages load.
class AntogoBridgeViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(AntogoNativePlugin())
    }

    override open func viewDidLoad() {
        super.viewDidLoad()
        // The page's own dark background shows behind the notch and the home bar while it draws.
        let graphite = UIColor(red: 0x0B / 255.0, green: 0x0E / 255.0, blue: 0x14 / 255.0, alpha: 1)
        view.backgroundColor = graphite
        webView?.isOpaque = false
        webView?.backgroundColor = graphite
        webView?.scrollView.backgroundColor = graphite
    }
}

@objc(AntogoNativePlugin)
public class AntogoNativePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AntogoNativePlugin"
    public let jsName = "AntogoNative"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "fetch", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "keyRead", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "keySave", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "keyForget", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "share", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "btAllowed", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "btState", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "btScan", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "btStopScan", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "btKnown", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "btConnect", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "btDisconnect", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "btDiscover", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "btRead", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "btWrite", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "btNotify", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "btKeep", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "btTake", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "keepAwake", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "folderChoose", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "folderHeld", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "folderForget", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "folderAdopt", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "folderList", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "folderRead", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "folderWrite", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "folderReadBytes", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "folderWriteBytes", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "deviceIs", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "selfTest", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "report", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "tour", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "turn", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "taken", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "healthState", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "healthAllowRead", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "healthRead", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "healthWorkout", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "healthAllowSave", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "healthSave", returnType: CAPPluginReturnPromise),
    ]

    // MARK: the services a rider connects, and nothing else

    /// The only places the app's own side may ask: Garmin (personal key), Intervals.icu, and the AI providers a rider
    /// may bring their own key for.
    static let allowedHosts: Set<String> = [
        "personal.connectapi.garmin.com",
        "intervals.icu",
        "api.anthropic.com",
        "api.openai.com",
        "generativelanguage.googleapis.com",
    ]
    static let garmin = "https://personal.connectapi.garmin.com/"

    private lazy var session: URLSession = {
        let c = URLSessionConfiguration.ephemeral
        c.timeoutIntervalForRequest = 60
        c.timeoutIntervalForResource = 600
        c.httpCookieStorage = nil
        c.urlCache = nil
        return URLSession(configuration: c)
    }()

    @objc func fetch(_ call: CAPPluginCall) {
        guard let raw = call.getString("url"), var url = URL(string: raw), url.scheme == "https",
              let host = url.host, AntogoNativePlugin.allowedHosts.contains(host) else {
            call.reject("Only the services you connect can be asked this way.")
            return
        }
        #if DEBUG
        // The simulator self-test only: Garmin is answered by a stand-in on the test machine.
        if let base = ProcessInfo.processInfo.environment["ANTOGO_GARMIN_BASE"], raw.hasPrefix(AntogoNativePlugin.garmin),
           let standIn = URL(string: base + raw.dropFirst(AntogoNativePlugin.garmin.count)) {
            url = standIn
        }
        #endif
        var req = URLRequest(url: url)
        req.httpMethod = call.getString("method") ?? "GET"
        for (k, v) in call.getObject("headers") ?? [:] { if let s = v as? String { req.setValue(s, forHTTPHeaderField: k) } }
        if let body = call.getString("body"), let data = Data(base64Encoded: body) { req.httpBody = data }
        session.dataTask(with: req) { data, response, error in
            if let error = error { call.reject(error.localizedDescription); return }
            let http = response as? HTTPURLResponse
            call.resolve([
                "status": http?.statusCode ?? 0,
                "type": http?.value(forHTTPHeaderField: "Content-Type") ?? "",
                "body": (data ?? Data()).base64EncodedString(),
            ])
        }.resume()
    }

    // MARK: the Garmin key, in the Keychain, on this device only

    private static let service = "Antogo"
    private static let account = "garmin-personal-key"
    private func keyQuery() -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: AntogoNativePlugin.service,
         kSecAttrAccount as String: AntogoNativePlugin.account]
    }

    @objc func keyRead(_ call: CAPPluginCall) {
        var q = keyQuery()
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: AnyObject?
        let status = SecItemCopyMatching(q as CFDictionary, &out)
        if status == errSecSuccess, let data = out as? Data, let s = String(data: data, encoding: .utf8) {
            call.resolve(["saved": s])
        } else {
            call.resolve([:])
        }
    }

    @objc func keySave(_ call: CAPPluginCall) {
        guard let saved = call.getString("saved"), let data = saved.data(using: .utf8) else { call.reject("No key given."); return }
        SecItemDelete(keyQuery() as CFDictionary)
        var q = keyQuery()
        q[kSecValueData as String] = data
        // Readable once the iPhone has been unlocked after starting; never leaves this device (no iCloud, no backup).
        q[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        let status = SecItemAdd(q as CFDictionary, nil)
        if status == errSecSuccess { call.resolve() } else { call.reject("The iPhone's password store did not accept the key (\(status)).") }
    }

    @objc func keyForget(_ call: CAPPluginCall) {
        SecItemDelete(keyQuery() as CFDictionary)
        call.resolve()
    }

    // MARK: files to the share and save sheet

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
                let url = dir.appendingPathComponent(safe.isEmpty ? "Antogo file" : safe)
                try data.write(to: url, options: .atomic)
                urls.append(url)
            }
        } catch {
            call.reject("The file could not be prepared: \(error.localizedDescription)")
            return
        }
        if urls.isEmpty { call.reject("Nothing to save."); return }
        DispatchQueue.main.async {
            guard let vc = self.bridge?.viewController else { call.reject("No window to show the sheet in."); return }
            let sheet = UIActivityViewController(activityItems: urls, applicationActivities: nil)
            if let pop = sheet.popoverPresentationController {
                // iPad: the sheet points at the middle of the window.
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

    // MARK: Bluetooth, for the ride player

    private lazy var bluetooth: AntogoBluetooth = {
        let b = AntogoBluetooth()
        b.send = { [weak self] event, data in self?.notifyListeners(event, data: data) }
        // The ride carries on when the app is not in front (26 Nov 2026): iOS stops the pages then, so this side is
        // told when the app leaves the screen and when it returns.
        let center = NotificationCenter.default
        center.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { [weak b] _ in b?.inFront = false }
        center.addObserver(forName: UIApplication.willEnterForegroundNotification, object: nil, queue: .main) { [weak b] _ in b?.inFront = true }
        return b
    }()
    private func onMain(_ work: @escaping () -> Void) { DispatchQueue.main.async(execute: work) }

    /// Whether the rider has allowed Antogo to use Bluetooth, read without asking them (for Check my setup).
    @objc func btAllowed(_ call: CAPPluginCall) {
        let word: String
        switch CBCentralManager.authorization {
        case .allowedAlways: word = "allowed"
        case .denied: word = "denied"
        case .restricted: word = "restricted"
        default: word = "notAsked"
        }
        call.resolve(["allowed": word])
    }
    @objc func btState(_ call: CAPPluginCall) { onMain { self.bluetooth.state(call) } }
    @objc func btScan(_ call: CAPPluginCall) { onMain { self.bluetooth.scan(call) } }
    @objc func btStopScan(_ call: CAPPluginCall) { onMain { self.bluetooth.stopScan(call) } }
    @objc func btKnown(_ call: CAPPluginCall) { onMain { self.bluetooth.known(call) } }
    @objc func btConnect(_ call: CAPPluginCall) { onMain { self.bluetooth.connect(call) } }
    @objc func btDisconnect(_ call: CAPPluginCall) { onMain { self.bluetooth.disconnect(call) } }
    @objc func btDiscover(_ call: CAPPluginCall) { onMain { self.bluetooth.discover(call) } }
    @objc func btRead(_ call: CAPPluginCall) { onMain { self.bluetooth.read(call) } }
    @objc func btWrite(_ call: CAPPluginCall) { onMain { self.bluetooth.write(call) } }
    @objc func btNotify(_ call: CAPPluginCall) { onMain { self.bluetooth.notify(call) } }
    @objc func btKeep(_ call: CAPPluginCall) { onMain { self.bluetooth.keep(call) } }
    @objc func btTake(_ call: CAPPluginCall) { onMain { self.bluetooth.take(call) } }

    /// What this device is, as the system says (10 Dec 2026): an iPad's pages are told it is a Mac, so the pages ask here.
    /// "Mac" for this app run on a Mac.
    @objc func deviceIs(_ call: CAPPluginCall) {
        onMain {
            var kind = UIDevice.current.userInterfaceIdiom == .pad ? "iPad" : "iPhone"
            if ProcessInfo.processInfo.isiOSAppOnMac { kind = "Mac" }
            call.resolve(["kind": kind])
        }
    }

    @objc func keepAwake(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        onMain {
            UIApplication.shared.isIdleTimerDisabled = on
            call.resolve()
        }
    }

    // MARK: Apple Health (11 Dec 2026). Apple's prompts only from the two "allow" calls, which the pages make only when
    // the rider turns a switch on.

    @objc func healthState(_ call: CAPPluginCall) { AntogoHealth.shared.state(call) }
    @objc func healthAllowRead(_ call: CAPPluginCall) { onMain { AntogoHealth.shared.allowRead(call) } }
    @objc func healthRead(_ call: CAPPluginCall) {
        // A locked phone keeps Health closed; said so rather than read as "nothing there".
        onMain {
            let open = UIApplication.shared.isProtectedDataAvailable
            AntogoHealth.shared.read(call, unlocked: open)
        }
    }
    @objc func healthWorkout(_ call: CAPPluginCall) { AntogoHealth.shared.workout(call) }
    @objc func healthAllowSave(_ call: CAPPluginCall) { onMain { AntogoHealth.shared.allowSave(call) } }
    @objc func healthSave(_ call: CAPPluginCall) { AntogoHealth.shared.save(call) }

    // MARK: the folder that keeps the rider's devices in step

    // Three holds: the folder the rider keeps in step through; one newly chosen for that, held apart until the rider
    // goes on with it (18 Dec 2026: a folder that fails its check, or with no backup saved, leaves the folder in use as
    // it was, as on the Mac); and another one being tried by the folder check only. Each keeps its own bookmark, so
    // holding one never lets go of another.
    private lazy var folder = AntogoFolder(key: "antogo.devicesFolder.bookmark")
    private lazy var folderNext = AntogoFolder(key: "antogo.devicesFolder.next.bookmark")
    private lazy var folderProbe = AntogoFolder(key: "antogo.devicesFolder.check.bookmark")
    private func folderFor(_ call: CAPPluginCall) -> AntogoFolder {
        switch call.getString("slot") ?? "" {
        case "probe": return folderProbe
        case "next": return folderNext
        default: return folder
        }
    }
    @objc func folderChoose(_ call: CAPPluginCall) {
        onMain {
            guard let vc = self.bridge?.viewController else { call.reject("No window to show the Files window in.", "unreachable"); return }
            self.folderFor(call).choose(from: vc, call)
        }
    }
    @objc func folderHeld(_ call: CAPPluginCall) { folderFor(call).held(call) }
    @objc func folderForget(_ call: CAPPluginCall) { folderFor(call).forget(call) }
    /// The folder newly chosen is taken up: the folder in use becomes it, and the 'next' hold lets go.
    @objc func folderAdopt(_ call: CAPPluginCall) { folder.adopt(from: folderNext, call) }
    @objc func folderList(_ call: CAPPluginCall) { folderFor(call).list(call) }
    @objc func folderRead(_ call: CAPPluginCall) { folderFor(call).read(call, bytes: false) }
    @objc func folderWrite(_ call: CAPPluginCall) { folderFor(call).write(call, bytes: false) }
    @objc func folderReadBytes(_ call: CAPPluginCall) { folderFor(call).read(call, bytes: true) }
    @objc func folderWriteBytes(_ call: CAPPluginCall) { folderFor(call).write(call, bytes: true) }

    // MARK: the simulator self-test (test build only)

    @objc func selfTest(_ call: CAPPluginCall) {
        #if DEBUG
        let env = ProcessInfo.processInfo.environment
        call.resolve(["requested": env["ANTOGO_SELFTEST"] == "1", "run": env["ANTOGO_SELFTEST_RUN"] ?? "1"])
        #else
        call.resolve(["requested": false])
        #endif
    }

    @objc func report(_ call: CAPPluginCall) {
        #if DEBUG
        guard let text = call.getString("text"), let name = call.getString("name"),
              let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first else { call.reject("Nothing to report."); return }
        let safe = (name as NSString).lastPathComponent
        do { try text.write(to: docs.appendingPathComponent(safe), atomically: true, encoding: .utf8); call.resolve() }
        catch { call.reject(error.localizedDescription) }
        #else
        call.reject("Not in this build.")
        #endif
    }

    // MARK: the tour of the phone's ride screens (test build only): asked for or not, and the screen turned for it

    @objc func tour(_ call: CAPPluginCall) {
        #if DEBUG
        call.resolve(["asked": ProcessInfo.processInfo.environment["ANTOGO_TOUR"] == "1"])
        #else
        call.resolve(["asked": false])
        #endif
    }

    /// Has the publishing machine taken its picture of this stop? It says so with a file beside the stop's own.
    @objc func taken(_ call: CAPPluginCall) {
        #if DEBUG
        guard let name = call.getString("name"),
              let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first else { call.resolve(["yes": false]); return }
        let safe = (name as NSString).lastPathComponent
        call.resolve(["yes": FileManager.default.fileExists(atPath: docs.appendingPathComponent(safe + ".taken").path)])
        #else
        call.resolve(["yes": true])
        #endif
    }

    @objc func turn(_ call: CAPPluginCall) {
        #if DEBUG
        let side = call.getBool("side") ?? false
        onMain {
            guard let scene = self.bridge?.viewController?.view.window?.windowScene else { call.reject("No window to turn."); return }
            if #available(iOS 16.0, *) {
                let mask: UIInterfaceOrientationMask = side ? .landscapeRight : .portrait
                scene.requestGeometryUpdate(UIWindowScene.GeometryPreferences.iOS(interfaceOrientations: mask)) { _ in }
                self.bridge?.viewController?.setNeedsUpdateOfSupportedInterfaceOrientations()
                call.resolve()
            } else {
                call.reject("Turning the screen needs iOS 16.")
            }
        }
        #else
        call.reject("Not in this build.")
        #endif
    }
}

/*
 The iPhone's and iPad's Bluetooth for the ride player (25 Nov 2026). Everything here runs on the main queue. It knows
 nothing of trainers or straps: it finds devices, connects, and carries bytes to and from the services and
 characteristics the pages name. Names of services and characteristics cross to the pages in one full lower-case form.
 */
final class AntogoBluetooth: NSObject, CBCentralManagerDelegate, CBPeripheralDelegate {
    /// How events reach the pages: "btFound", "btValue", "btDisconnected".
    var send: ((String, [String: Any]) -> Void)?

    private var central: CBCentralManager?
    private var stateWaiters: [(CBManagerState) -> Void] = []
    private var peripherals: [UUID: CBPeripheral] = [:]

    // The search
    private var scanning = false
    private var foundOrder: [UUID] = []
    private var foundName: [UUID: String] = [:]
    private var foundServices: [UUID: Set<String>] = [:]

    // Calls waiting for the device to answer
    private var connectCalls: [UUID: CAPPluginCall] = [:]
    private var serviceWaiters: [UUID: [() -> Void]] = [:]
    private var servicesKnown: Set<UUID> = []
    private var characteristicCalls: [String: [CAPPluginCall]] = [:]
    private var readCalls: [String: [CAPPluginCall]] = [:]
    private var writeCalls: [String: [CAPPluginCall]] = [:]
    private var notifyCalls: [String: [CAPPluginCall]] = [:]

    /*
     A ride that carries on when the app is not in front (26 Nov 2026). iOS stops an app's pages when the app leaves
     the screen, but with the Bluetooth background mode it still runs this side each time a device sends something.
     While a ride is on (`keeping`), everything the devices send is kept here with its time. In front, it is also
     handed to the pages as it arrives; not in front, it is only kept, and the trainer is written its coming targets
     (`plan`) as each falls due. Back in front, the pages take what was kept and run the ride through the time they
     missed. This side knows nothing of what the bytes mean.
     */
    var inFront = true {
        didSet {
            if inFront == oldValue { return }
            if !inFront && keeping { startClock() } else { stopClock() }
        }
    }
    private var keeping = false
    private var kept: [[String: Any]] = []
    private var keptLimit = 600_000
    private var plan: [(at: Double, data: Data)] = []
    private var planDevice: UUID?
    private var planService: CBUUID?
    private var planCharacteristic: CBUUID?
    private var rejoin: [Data] = []
    private var wrote: [[String: Any]] = []
    private var clock: DispatchSourceTimer?
    /// What the pages asked each device to send, so a device that drops while the app is not in front can be asked again.
    private var listening: [UUID: Set<String>] = [:]
    private var rejoining: Set<UUID> = []

    private static func nowMs() -> Double { return Date().timeIntervalSince1970 * 1000 }

    func keep(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        if !on {
            keeping = false
            plan = []
            kept = []
            wrote = []
            rejoining = []
            stopClock()
            call.resolve()
            return
        }
        keeping = true
        planDevice = call.getString("id").flatMap { UUID(uuidString: $0) }
        planService = call.getString("service").map { CBUUID(string: $0) }
        planCharacteristic = call.getString("characteristic").map { CBUUID(string: $0) }
        var next: [(at: Double, data: Data)] = []
        for w in call.getArray("writes", JSObject.self) ?? [] {
            if let at = w["at"] as? Double, let b64 = w["data"] as? String, let d = Data(base64Encoded: b64) {
                next.append((at: at, data: d))
            } else if let at = w["at"] as? Int, let b64 = w["data"] as? String, let d = Data(base64Encoded: b64) {
                next.append((at: Double(at), data: d))
            }
        }
        plan = next.sorted { $0.at < $1.at }
        rejoin = (call.getArray("rejoin", String.self) ?? []).compactMap { Data(base64Encoded: $0) }
        // In front, the pages have everything up to now: only the last little while is held on to.
        if inFront {
            let cut = AntogoBluetooth.nowMs() - 30_000
            if let first = kept.first?["t"] as? Double, first < cut { kept.removeAll { (($0["t"] as? Double) ?? 0) < cut } }
        } else {
            startClock()
        }
        call.resolve()
    }

    /// Back in front: what was kept, and what was written to the trainer meanwhile.
    func take(_ call: CAPPluginCall) {
        inFront = true
        let out: [String: Any] = ["held": keeping, "packets": kept, "wrote": wrote]
        kept = []
        wrote = []
        call.resolve(out)
    }

    private func startClock() {
        if clock != nil { return }
        let t = DispatchSource.makeTimerSource(queue: .main)
        t.schedule(deadline: .now() + 1, repeating: 1.0)
        t.setEventHandler { [weak self] in self?.writeDue() }
        t.resume()
        clock = t
    }
    private func stopClock() {
        clock?.cancel()
        clock = nil
    }

    private func planTarget() -> (CBPeripheral, CBCharacteristic)? {
        guard let id = planDevice, let p = peripherals[id], p.state == .connected,
              let svcId = planService, let chrId = planCharacteristic, let svc = service(p, svcId) else { return nil }
        let want = AntogoBluetooth.full(chrId)
        guard let c = svc.characteristics?.first(where: { AntogoBluetooth.full($0.uuid) == want }) else { return nil }
        return (p, c)
    }

    /// Not in front, with a ride on: the trainer is written each target as it falls due. Called every second and on every reading.
    private func writeDue() {
        if inFront || !keeping || plan.isEmpty { return }
        let now = AntogoBluetooth.nowMs()
        var latest: (at: Double, data: Data)?
        while let first = plan.first, first.at <= now {
            latest = first
            plan.removeFirst()
        }
        // Several fallen due at once (the app was not run for a moment): only the newest matters to the trainer.
        guard let due = latest, let target = planTarget() else { return }
        target.0.writeValue(due.data, for: target.1, type: .withResponse)
        wrote.append(["at": now, "data": due.data.base64EncodedString()])
    }

    private func keepNote(_ entry: [String: Any]) {
        if kept.count >= keptLimit { kept.removeFirst(kept.count / 10) }
        kept.append(entry)
    }

    // MARK: names

    static func full(_ u: CBUUID) -> String {
        let s = u.uuidString.lowercased()
        if s.count == 4 { return "0000" + s + "-0000-1000-8000-00805f9b34fb" }
        if s.count == 8 { return s + "-0000-1000-8000-00805f9b34fb" }
        return s
    }
    private func key(_ p: CBPeripheral, _ service: CBUUID, _ characteristic: CBUUID? = nil) -> String {
        var k = p.identifier.uuidString + "|" + AntogoBluetooth.full(service)
        if let c = characteristic { k += "|" + AntogoBluetooth.full(c) }
        return k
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

    // MARK: whether Bluetooth can be used

    /// Asks iOS for Bluetooth the first time (the rider sees its permission question then), and answers once its state is known.
    private func whenKnown(_ done: @escaping (CBManagerState) -> Void) {
        if central == nil { central = CBCentralManager(delegate: self, queue: nil) }
        guard let c = central else { done(.unsupported); return }
        if c.state == .unknown || c.state == .resetting {
            stateWaiters.append(done)
            // A state that never settles is answered as it stands, so a page is never left waiting.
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
        if s != .poweredOn {
            // Bluetooth went away: every link is gone, and the pages hear of each.
            scanning = false
            for p in peripherals.values { dropped(p, why: "Bluetooth was turned off.") }
        }
    }

    func state(_ call: CAPPluginCall) {
        whenKnown { s in call.resolve(["state": AntogoBluetooth.word(s)]) }
    }

    // MARK: finding devices

    func scan(_ call: CAPPluginCall) {
        let services = (call.getArray("services", String.self) ?? []).map { CBUUID(string: $0) }
        whenKnown { s in
            guard s == .poweredOn, let c = self.central else { call.reject(AntogoBluetooth.word(s)); return }
            self.foundOrder = []
            self.foundName = [:]
            self.foundServices = [:]
            self.scanning = true
            // A device this iPhone already holds a link to (through another app, or its own settings) does not announce
            // itself: such devices are asked for by each service wanted.
            for service in services {
                for p in c.retrieveConnectedPeripherals(withServices: [service]) {
                    self.note(p, name: p.name, services: [service])
                }
            }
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
        if foundServices[id] == nil { foundOrder.append(id); foundServices[id] = [] }
        for s in services { foundServices[id]?.insert(AntogoBluetooth.full(s)) }
        if let n = name, !n.isEmpty { foundName[id] = n }
    }

    private func publish() {
        let devices: [[String: Any]] = foundOrder.map { id in
            ["id": id.uuidString, "name": foundName[id] ?? "", "services": Array(foundServices[id] ?? [])]
        }
        send?("btFound", ["devices": devices])
    }

    func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral, advertisementData: [String: Any], rssi RSSI: NSNumber) {
        guard scanning else { return }
        var services: [CBUUID] = []
        if let a = advertisementData[CBAdvertisementDataServiceUUIDsKey] as? [CBUUID] { services += a }
        if let a = advertisementData[CBAdvertisementDataOverflowServiceUUIDsKey] as? [CBUUID] { services += a }
        let name = (advertisementData[CBAdvertisementDataLocalNameKey] as? String) ?? peripheral.name
        note(peripheral, name: name, services: services)
        publish()
    }

    /// Devices chosen before, by the ids the pages kept, where this iPhone still knows them.
    func known(_ call: CAPPluginCall) {
        let ids = (call.getArray("ids", String.self) ?? []).compactMap { UUID(uuidString: $0) }
        whenKnown { s in
            guard s == .poweredOn, let c = self.central else { call.resolve(["devices": []]); return }
            var out: [[String: Any]] = []
            for p in c.retrievePeripherals(withIdentifiers: ids) {
                self.peripherals[p.identifier] = p
                out.append(["id": p.identifier.uuidString, "name": p.name ?? ""])
            }
            call.resolve(["devices": out])
        }
    }

    private func peripheral(_ call: CAPPluginCall) -> CBPeripheral? {
        guard let raw = call.getString("id"), let id = UUID(uuidString: raw) else { return nil }
        if let p = peripherals[id] { return p }
        if let c = central, c.state == .poweredOn, let p = c.retrievePeripherals(withIdentifiers: [id]).first {
            peripherals[id] = p
            return p
        }
        return nil
    }

    // MARK: connecting

    func connect(_ call: CAPPluginCall) {
        whenKnown { s in
            guard s == .poweredOn, let c = self.central else { call.reject("Bluetooth is " + AntogoBluetooth.word(s) + "."); return }
            guard let p = self.peripheral(call) else { call.reject("This device is not known here."); return }
            let id = p.identifier
            // One attempt at a time for a device: an earlier one still waiting gives way to this one.
            if let earlier = self.connectCalls.removeValue(forKey: id) { earlier.reject("A newer attempt took over.") }
            p.delegate = self
            if p.state == .connected { call.resolve(); return }
            self.connectCalls[id] = call
            self.servicesKnown.remove(id)
            c.connect(p, options: nil)
        }
    }

    func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        peripheral.delegate = self
        servicesKnown.remove(peripheral.identifier)
        connectCalls.removeValue(forKey: peripheral.identifier)?.resolve()
        // A device this side reached for again while the app was not in front: find its services and ask for its readings.
        if rejoining.contains(peripheral.identifier) { peripheral.discoverServices(nil) }
    }

    func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
        connectCalls.removeValue(forKey: peripheral.identifier)?.reject(error?.localizedDescription ?? "The device did not connect.")
    }

    func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
        // Not in front, with a ride on: the pages are stopped and cannot reach for the device again, so this side does,
        // and asks it for the same readings when it returns. The pages are told of the gap when they come back.
        if keeping && !inFront && !(listening[peripheral.identifier] ?? []).isEmpty && central.state == .poweredOn {
            let id = peripheral.identifier
            keepNote(["t": AntogoBluetooth.nowMs(), "id": id.uuidString, "gone": true])
            servicesKnown.remove(id)
            rejoining.insert(id)
            peripheral.delegate = self
            central.connect(peripheral, options: nil)
            return
        }
        dropped(peripheral, why: error?.localizedDescription ?? "The device disconnected.")
    }

    func disconnect(_ call: CAPPluginCall) {
        guard let p = peripheral(call) else { call.resolve(); return }
        connectCalls.removeValue(forKey: p.identifier)?.reject("Stopped.")
        if let c = central, c.state == .poweredOn, p.state != .disconnected {
            c.cancelPeripheralConnection(p)
        } else {
            dropped(p, why: "Stopped.")
        }
        call.resolve()
    }

    /// A link is gone: whatever was waiting on the device is answered, and the pages hear of it.
    private func dropped(_ p: CBPeripheral, why: String) {
        let id = p.identifier
        let prefix = id.uuidString + "|"
        connectCalls.removeValue(forKey: id)?.reject(why)
        servicesKnown.remove(id)
        serviceWaiters.removeValue(forKey: id)
        for k in characteristicCalls.keys.filter({ $0.hasPrefix(prefix) }) { characteristicCalls.removeValue(forKey: k)?.forEach { $0.reject(why) } }
        for k in readCalls.keys.filter({ $0.hasPrefix(prefix) }) { readCalls.removeValue(forKey: k)?.forEach { $0.reject(why) } }
        for k in writeCalls.keys.filter({ $0.hasPrefix(prefix) }) { writeCalls.removeValue(forKey: k)?.forEach { $0.reject(why) } }
        for k in notifyCalls.keys.filter({ $0.hasPrefix(prefix) }) { notifyCalls.removeValue(forKey: k)?.forEach { $0.reject(why) } }
        send?("btDisconnected", ["id": id.uuidString])
    }

    // MARK: services and characteristics

    /// Every service the device offers is asked for once per connection; later questions are answered from what came back.
    private func withServices(_ p: CBPeripheral, _ done: @escaping () -> Void) {
        let id = p.identifier
        if servicesKnown.contains(id) { done(); return }
        let first = serviceWaiters[id] == nil
        serviceWaiters[id, default: []].append(done)
        if first { p.discoverServices(nil) }
    }

    func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        let id = peripheral.identifier
        servicesKnown.insert(id)
        let waiting = serviceWaiters.removeValue(forKey: id) ?? []
        waiting.forEach { $0() }
        if rejoining.contains(id) {
            let wanted = Set((listening[id] ?? []).compactMap { name -> String? in name.split(separator: "|").first.map { String($0) } })
            for svc in peripheral.services ?? [] where wanted.contains(AntogoBluetooth.full(svc.uuid)) {
                peripheral.discoverCharacteristics(nil, for: svc)
            }
        }
    }

    private func service(_ p: CBPeripheral, _ uuid: CBUUID) -> CBService? {
        return p.services?.first { AntogoBluetooth.full($0.uuid) == AntogoBluetooth.full(uuid) }
    }
    private func characteristic(_ p: CBPeripheral, _ call: CAPPluginCall) -> CBCharacteristic? {
        guard let s = call.getString("service"), let c = call.getString("characteristic"),
              let svc = service(p, CBUUID(string: s)) else { return nil }
        let want = AntogoBluetooth.full(CBUUID(string: c))
        return svc.characteristics?.first { AntogoBluetooth.full($0.uuid) == want }
    }

    func discover(_ call: CAPPluginCall) {
        guard let p = peripheral(call), p.state == .connected, let raw = call.getString("service") else { call.reject("The device is not connected."); return }
        let uuid = CBUUID(string: raw)
        withServices(p) {
            guard let svc = self.service(p, uuid) else { call.reject("This device has no such service."); return }
            if let chars = svc.characteristics {
                call.resolve(["characteristics": chars.map { AntogoBluetooth.full($0.uuid) }])
                return
            }
            let k = self.key(p, uuid)
            let first = self.characteristicCalls[k] == nil
            self.characteristicCalls[k, default: []].append(call)
            if first { p.discoverCharacteristics(nil, for: svc) }
        }
    }

    func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        if error == nil && rejoining.contains(peripheral.identifier) { rejoined(peripheral, service) }
        let waiting = characteristicCalls.removeValue(forKey: key(peripheral, service.uuid)) ?? []
        if let error = error {
            waiting.forEach { $0.reject(error.localizedDescription) }
            return
        }
        let names = (service.characteristics ?? []).map { AntogoBluetooth.full($0.uuid) }
        waiting.forEach { $0.resolve(["characteristics": names]) }
    }

    /// A device back after dropping while the app was not in front: its readings are asked for again, and a trainer is
    /// told who controls it and given the target for now.
    private func rejoined(_ p: CBPeripheral, _ svc: CBService) {
        let id = p.identifier
        let svcName = AntogoBluetooth.full(svc.uuid)
        for c in svc.characteristics ?? [] where (listening[id] ?? []).contains(svcName + "|" + AntogoBluetooth.full(c.uuid)) {
            p.setNotifyValue(true, for: c)
        }
        if id == planDevice, let planSvc = planService, AntogoBluetooth.full(planSvc) == svcName, let target = planTarget() {
            let c = target.1
            for data in rejoin { p.writeValue(data, for: c, type: .withResponse) }
            let now = AntogoBluetooth.nowMs()
            // The last target written before the drop, if any, is given again; the next falls due by the clock.
            if let last = wrote.last, let b64 = last["data"] as? String, let data = Data(base64Encoded: b64) {
                p.writeValue(data, for: c, type: .withResponse)
                wrote.append(["at": now, "data": b64])
            }
        }
        keepNote(["t": AntogoBluetooth.nowMs(), "id": id.uuidString, "back": true])
        // One note of its return is enough, however many of its services answer.
        if (p.services ?? []).last?.uuid == svc.uuid { rejoining.remove(id) }
    }

    // MARK: reading, writing, listening

    func read(_ call: CAPPluginCall) {
        guard let p = peripheral(call), p.state == .connected, let c = characteristic(p, call), let svc = c.service else { call.reject("Not available on this device."); return }
        readCalls[key(p, svc.uuid, c.uuid), default: []].append(call)
        p.readValue(for: c)
    }

    func write(_ call: CAPPluginCall) {
        guard let p = peripheral(call), p.state == .connected, let c = characteristic(p, call), let svc = c.service,
              let b64 = call.getString("data"), let data = Data(base64Encoded: b64) else { call.reject("Not available on this device."); return }
        let wantsReply = call.getBool("withResponse") ?? true
        let canReply = c.properties.contains(.write)
        let canSilent = c.properties.contains(.writeWithoutResponse)
        if (wantsReply && canReply) || !canSilent {
            writeCalls[key(p, svc.uuid, c.uuid), default: []].append(call)
            p.writeValue(data, for: c, type: .withResponse)
        } else {
            p.writeValue(data, for: c, type: .withoutResponse)
            call.resolve()
        }
    }

    func peripheral(_ peripheral: CBPeripheral, didWriteValueFor characteristic: CBCharacteristic, error: Error?) {
        guard let svc = characteristic.service else { return }
        let k = key(peripheral, svc.uuid, characteristic.uuid)
        guard var waiting = writeCalls[k], !waiting.isEmpty else { return }
        let call = waiting.removeFirst()
        writeCalls[k] = waiting.isEmpty ? nil : waiting
        if let error = error { call.reject(error.localizedDescription) } else { call.resolve() }
    }

    func notify(_ call: CAPPluginCall) {
        guard let p = peripheral(call), p.state == .connected, let c = characteristic(p, call), let svc = c.service else { call.reject("Not available on this device."); return }
        let on = call.getBool("on") ?? true
        if c.isNotifying == on { call.resolve(); return }
        notifyCalls[key(p, svc.uuid, c.uuid), default: []].append(call)
        p.setNotifyValue(on, for: c)
    }

    func peripheral(_ peripheral: CBPeripheral, didUpdateNotificationStateFor characteristic: CBCharacteristic, error: Error?) {
        guard let svc = characteristic.service else { return }
        let waiting = notifyCalls.removeValue(forKey: key(peripheral, svc.uuid, characteristic.uuid)) ?? []
        if error == nil {
            let name = AntogoBluetooth.full(svc.uuid) + "|" + AntogoBluetooth.full(characteristic.uuid)
            if characteristic.isNotifying { listening[peripheral.identifier, default: []].insert(name) } else { listening[peripheral.identifier]?.remove(name) }
        }
        if let error = error { waiting.forEach { $0.reject(error.localizedDescription) } } else { waiting.forEach { $0.resolve() } }
    }

    func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
        guard let svc = characteristic.service else { return }
        let k = key(peripheral, svc.uuid, characteristic.uuid)
        let data = (characteristic.value ?? Data()).base64EncodedString()
        var answeredARead = false
        if var waiting = readCalls[k], !waiting.isEmpty {
            let call = waiting.removeFirst()
            readCalls[k] = waiting.isEmpty ? nil : waiting
            if let error = error { call.reject(error.localizedDescription) } else { call.resolve(["data": data]) }
            answeredARead = true
        }
        if error != nil { return }
        // What a device sends unasked goes to the pages as it comes; the answer to a read is not sent twice.
        if characteristic.isNotifying || !answeredARead {
            var entry: [String: Any] = [
                "id": peripheral.identifier.uuidString,
                "service": AntogoBluetooth.full(svc.uuid),
                "characteristic": AntogoBluetooth.full(characteristic.uuid),
                "data": data,
            ]
            if inFront { send?("btValue", entry) }
            // A ride is on: the reading is kept with its time, marked when the pages have had it already.
            if keeping {
                entry["t"] = AntogoBluetooth.nowMs()
                if inFront { entry["sent"] = true }
                keepNote(entry)
                writeDue()
            }
        }
    }
}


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

    /// The storage service the folder is in, where the system makes it known (10 Dec 2026): iCloud Drive keeps its
    /// folders under "Mobile Documents/com~apple~CloudDocs", and says an item there is in iCloud; another app's storage
    /// is reached through Apple's Files window, whose path names that app only sometimes. "" where it cannot be told.
    private static func service(_ url: URL) -> String {
        let path = url.deletingLastPathComponent().path
        if path.contains("com~apple~CloudDocs") || url.path.contains("/Mobile Documents/com~apple~CloudDocs") { return "iCloud Drive" }
        if let values = try? url.resourceValues(forKeys: [.isUbiquitousItemKey]), values.isUbiquitousItem == true { return "iCloud Drive" }
        if path.range(of: "dropbox", options: .caseInsensitive) != nil { return "Dropbox" }
        if path.range(of: "onedrive", options: .caseInsensitive) != nil { return "OneDrive" }
        if path.range(of: "googledrive", options: .caseInsensitive) != nil || path.range(of: "google drive", options: .caseInsensitive) != nil { return "Google Drive" }
        return ""
    }

    private static func label(_ url: URL) -> String {
        let name = url.lastPathComponent
        let named = service(url)
        return named.isEmpty ? name : "\(name), in \(named)"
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
            call.resolve(["chosen": true, "label": AntogoFolder.label(url), "service": AntogoFolder.service(url)])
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
            do { let url = try self.root(); call.resolve(["held": true, "label": AntogoFolder.label(url), "service": AntogoFolder.service(url)]) }
            catch { self.fail(call, error) }
        }
    }

    func forget(_ call: CAPPluginCall) {
        UserDefaults.standard.removeObject(forKey: self.kept)
        call.resolve()
    }

    /// Take up the folder another hold has chosen (18 Dec 2026): its bookmark becomes this hold's, and the other lets go.
    /// The bookmark is moved as it is; Apple's permission travels with it.
    func adopt(from other: AntogoFolder, _ call: CAPPluginCall) {
        queue.async {
            guard let mark = UserDefaults.standard.data(forKey: other.kept) else { call.reject("The folder you chose is no longer available. Choose your Antogo folder again.", "unreachable"); return }
            UserDefaults.standard.set(mark, forKey: self.kept)
            UserDefaults.standard.removeObject(forKey: other.kept)
            do { let url = try self.root(); call.resolve(["held": true, "label": AntogoFolder.label(url), "service": AntogoFolder.service(url)]) }
            catch { self.fail(call, error) }
        }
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

// MARK: - Apple Health (11 Dec 2026, the platform's brief sections 3 and 6)

/// One session from Antogo's player, as the pages send it (src/health.ts, HealthSession). Times are ms since 1970.
struct HealthSession: Decodable {
    let id: String
    let start: Double
    let end: Double
    let distanceM: Double
    let energyKcal: Double?
    /// [time, value]
    let hr: [[Double]]
    let power: [[Double]]
    let cadence: [[Double]]
    /// metres a second
    let speed: [[Double]]
    /// [from, to]
    let pauses: [[Double]]
    let recordedBy: String?
}

enum AntogoHealthError: LocalizedError {
    case refused
    var errorDescription: String? { return "Apple Health did not take the session." }
}

/*
 Apple Health for Antogo. Reading: only what Antogo uses (workouts and their routes; heart rate; cycling power, cadence
 and speed where a workout has them; sleep; resting heart rate; HRV; breathing rate; blood oxygen; weight), asked for
 only when the rider turns reading on. Each day's readings are summed or averaged per app or device that wrote them,
 and named by kind ("Apple Watch", "iPhone", "Health app" for a reading typed in), never by the name the rider gave a
 device. Saving: a session ridden in Antogo's player, as an indoor cycling workout with its pauses, distance, energy,
 heart rate, power, cadence and speed, carrying its id as Apple's external id and as "AntogoRideId", and
 "AntogoRecordedBy" = "Antogo", as Antogo Cockpit marks its rides, so no app counts it twice. Written once: the pages
 mark it, and this side also looks for a workout with the same id first. Modelled on Cockpit's RideHealth (9 Dec).
 */
final class AntogoHealth {
    static let shared = AntogoHealth()
    private let store = HKHealthStore()

    private func q(_ id: HKQuantityTypeIdentifier) -> HKQuantityType? { return HKObjectType.quantityType(forIdentifier: id) }

    /// Cycling power, cadence and speed exist from iOS 17.
    private var cyclingTypes: [HKQuantityType] {
        if #available(iOS 17.0, *) { return ([.cyclingPower, .cyclingCadence, .cyclingSpeed] as [HKQuantityTypeIdentifier]).compactMap { q($0) } }
        return []
    }
    /// Everything Antogo may read. Nothing else is asked for.
    private var readTypes: Set<HKObjectType> {
        var t: Set<HKObjectType> = [HKObjectType.workoutType(), HKSeriesType.workoutRoute()]
        for id in [HKQuantityTypeIdentifier.heartRate, .restingHeartRate, .heartRateVariabilitySDNN, .respiratoryRate, .oxygenSaturation, .bodyMass] {
            if let x = q(id) { t.insert(x) }
        }
        if let sleep = HKObjectType.categoryType(forIdentifier: .sleepAnalysis) { t.insert(sleep) }
        for x in cyclingTypes { t.insert(x) }
        return t
    }
    /// Everything Antogo may write: what a session from the player holds.
    private var writeTypes: Set<HKSampleType> {
        var t: Set<HKSampleType> = [HKObjectType.workoutType()]
        for id in [HKQuantityTypeIdentifier.heartRate, .activeEnergyBurned, .distanceCycling] { if let x = q(id) { t.insert(x) } }
        for x in cyclingTypes { t.insert(x) }
        return t
    }

    private func word(_ s: HKAuthorizationStatus) -> String {
        switch s {
        case .sharingAuthorized: return "allowed"
        case .sharingDenied: return "denied"
        default: return "notAsked"
        }
    }
    private func allowed(_ t: HKObjectType) -> Bool { return store.authorizationStatus(for: t) == .sharingAuthorized }

    /// How things stand, without showing any prompt. Apple never says whether reading was allowed; only whether it was asked.
    func state(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else { call.resolve(["available": false, "read": "notAsked", "save": "unavailable"]); return }
        let save = word(store.authorizationStatus(for: HKObjectType.workoutType()))
        store.getRequestStatusForAuthorization(toShare: [], read: readTypes) { status, _ in
            call.resolve(["available": true, "read": status == .unnecessary ? "asked" : "notAsked", "save": save])
        }
    }

    /// Apple's prompt for reading, if the rider has not been asked.
    func allowRead(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else { call.resolve(["asked": false, "available": false]); return }
        store.requestAuthorization(toShare: nil, read: readTypes) { _, _ in call.resolve(["asked": true, "available": true]) }
    }

    /// Apple's prompt for writing, if the rider has not been asked; then whether workouts may be written.
    func allowSave(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else { call.resolve(["allowed": "unavailable"]); return }
        store.requestAuthorization(toShare: writeTypes, read: nil) { _, _ in
            DispatchQueue.main.async { call.resolve(["allowed": self.word(self.store.authorizationStatus(for: HKObjectType.workoutType()))]) }
        }
    }

    // MARK: reading

    private static let dayFormat: DateFormatter = {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone.current
        f.dateFormat = "yyyy-MM-dd"
        return f
    }()
    private static func day(_ d: Date) -> String { return dayFormat.string(from: d) }

    /// The app or device that wrote a reading, by kind: never the name the rider gave the device.
    static func writer(_ s: HKObject) -> String {
        let rev = s.sourceRevision
        let bundle = rev.source.bundleIdentifier
        if let pt = rev.productType {
            if pt.hasPrefix("Watch") { return "Apple Watch" }
            if bundle.hasPrefix("com.apple.health") {
                if pt.hasPrefix("iPhone") { return "iPhone" }
                if pt.hasPrefix("iPad") { return "iPad" }
            }
        }
        if let typed = s.metadata?[HKMetadataKeyWasUserEntered] as? Bool, typed { return "Health app" }
        if bundle == "com.apple.Health" { return "Health app" }
        let name = rev.source.name
        return name.isEmpty ? "Health app" : String(name.prefix(40))
    }

    private func samples(_ type: HKSampleType, _ predicate: NSPredicate?, limit: Int = HKObjectQueryNoLimit) async -> (samples: [HKSample], error: Error?) {
        return await withCheckedContinuation { (done: CheckedContinuation<(samples: [HKSample], error: Error?), Never>) in
            let sort = NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: true)
            let query = HKSampleQuery(sampleType: type, predicate: predicate, limit: limit, sortDescriptors: [sort]) { _, found, error in
                done.resume(returning: (samples: found ?? [], error: error))
            }
            self.store.execute(query)
        }
    }

    private static func isLocked(_ e: Error?) -> Bool {
        guard let e = e as? HKError else { return false }
        return e.code == .errorDatabaseInaccessible
    }

    /// The days from `from` to `to` (ms), each reading summed or averaged per day and writer, and the workouts among them.
    func read(_ call: CAPPluginCall, unlocked: Bool) {
        guard HKHealthStore.isHealthDataAvailable() else { call.resolve(["days": [], "workouts": []]); return }
        let from = Date(timeIntervalSince1970: (call.getDouble("from") ?? 0) / 1000)
        let to = Date(timeIntervalSince1970: (call.getDouble("to") ?? Date().timeIntervalSince1970 * 1000) / 1000)
        if !unlocked { call.resolve(["locked": true, "days": [], "workouts": []]); return }
        let range = HKQuery.predicateForSamples(withStart: from, end: to, options: [])
        Task {
            var locked = false
            // [day|writer] -> field -> values
            var acc: [String: [String: [Double]]] = [:]
            func add(_ d: String, _ w: String, _ field: String, _ v: Double) {
                let k = "\(d)|\(w)"
                acc[k, default: [:]][field, default: []].append(v)
            }
            let bpm = HKUnit.count().unitDivided(by: .minute())
            let quantities: [(HKQuantityTypeIdentifier, String, HKUnit, Double)] = [
                (.restingHeartRate, "restingHr", bpm, 1),
                (.heartRateVariabilitySDNN, "hrv", HKUnit.secondUnit(with: .milli), 1),
                (.respiratoryRate, "respiration", bpm, 1),
                (.oxygenSaturation, "spO2", HKUnit.percent(), 100),
                (.bodyMass, "weightKg", HKUnit.gramUnit(with: .kilo), 1),
            ]
            for (id, field, unit, scale) in quantities {
                guard let type = self.q(id) else { continue }
                let r = await self.samples(type, range)
                if AntogoHealth.isLocked(r.error) { locked = true }
                for case let s as HKQuantitySample in r.samples {
                    add(AntogoHealth.day(s.startDate), AntogoHealth.writer(s), field, s.quantity.doubleValue(for: unit) * scale)
                }
            }
            // Sleep: the time asleep (any stage), on the morning it ended.
            if let sleep = HKObjectType.categoryType(forIdentifier: .sleepAnalysis) {
                let r = await self.samples(sleep, range)
                if AntogoHealth.isLocked(r.error) { locked = true }
                for case let s as HKCategorySample in r.samples where [1, 3, 4, 5].contains(s.value) {
                    add(AntogoHealth.day(s.endDate), AntogoHealth.writer(s), "sleepSeconds", s.endDate.timeIntervalSince(s.startDate))
                }
            }
            var days: [[String: Any]] = []
            for (k, fields) in acc {
                let parts = k.split(separator: "|", maxSplits: 1).map(String.init)
                guard parts.count == 2 else { continue }
                var values: [String: Double] = [:]
                for (f, vs) in fields where !vs.isEmpty {
                    if f == "sleepSeconds" { values[f] = vs.reduce(0, +) }
                    else if f == "weightKg" { values[f] = vs.last! }
                    else { values[f] = vs.reduce(0, +) / Double(vs.count) }
                }
                days.append(["date": parts[0], "writer": parts[1], "values": values])
            }
            // The workouts, summarized; the pages ask for a workout's recording only when it is new to Antogo.
            var workouts: [[String: Any]] = []
            let wr = await self.samples(HKObjectType.workoutType(), range)
            if AntogoHealth.isLocked(wr.error) { locked = true }
            for case let w as HKWorkout in wr.samples {
                var o: [String: Any] = [
                    "uuid": w.uuid.uuidString, "start": w.startDate.timeIntervalSince1970 * 1000, "end": w.endDate.timeIntervalSince1970 * 1000,
                    "seconds": w.duration, "kind": AntogoHealth.kind(w.workoutActivityType), "writer": AntogoHealth.writer(w),
                ]
                if let indoor = w.metadata?[HKMetadataKeyIndoorWorkout] as? Bool { o["indoor"] = indoor }
                if let d = w.totalDistance?.doubleValue(for: .meter()), d > 0 { o["distanceM"] = d }
                if let e = w.totalEnergyBurned?.doubleValue(for: .kilocalorie()), e > 0 { o["energyKcal"] = e }
                if let f = w.metadata?["AntogoRideFile"] as? String { o["file"] = f }
                if let i = w.metadata?["AntogoRideId"] as? String { o["rideId"] = i }
                if let b = w.metadata?["AntogoRecordedBy"] as? String { o["recordedBy"] = b }
                workouts.append(o)
            }
            call.resolve(["locked": locked, "days": days, "workouts": workouts])
        }
    }

    static func kind(_ t: HKWorkoutActivityType) -> String {
        switch t {
        case .cycling, .handCycling: return "cycling"
        case .running: return "running"
        case .walking: return "walking"
        case .hiking: return "hiking"
        case .traditionalStrengthTraining, .functionalStrengthTraining: return "strength"
        case .yoga: return "yoga"
        case .flexibility: return "flexibility"
        default: return "other"
        }
    }

    /// One workout's recording: heart rate, power, cadence and speed from its own writer over its time, its route, its pauses.
    func workout(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable(), let id = call.getString("uuid"), let uuid = UUID(uuidString: id) else { call.resolve(["found": false]); return }
        Task {
            let found = await self.samples(HKObjectType.workoutType(), HKQuery.predicateForObject(with: uuid), limit: 1)
            guard let w = found.samples.first as? HKWorkout else { call.resolve(["found": false]); return }
            let during = NSCompoundPredicate(andPredicateWithSubpredicates: [
                HKQuery.predicateForSamples(withStart: w.startDate, end: w.endDate, options: []),
                HKQuery.predicateForObjects(from: [w.sourceRevision.source]),
            ])
            let ms = { (d: Date) -> Double in d.timeIntervalSince1970 * 1000 }
            func series(_ type: HKQuantityType?, _ unit: HKUnit) async -> [[Double]] {
                guard let type = type else { return [] }
                return (await self.samples(type, during).samples).compactMap { (s: HKSample) -> [Double]? in
                    guard let s = s as? HKQuantitySample else { return nil }
                    return [ms(s.startDate), s.quantity.doubleValue(for: unit)]
                }
            }
            var out: [String: Any] = ["found": true]
            out["hr"] = await series(self.q(.heartRate), HKUnit.count().unitDivided(by: .minute()))
            if #available(iOS 17.0, *) {
                out["power"] = await series(self.q(.cyclingPower), HKUnit.watt())
                out["cadence"] = await series(self.q(.cyclingCadence), HKUnit.count().unitDivided(by: .minute()))
                out["speed"] = await series(self.q(.cyclingSpeed), HKUnit.meter().unitDivided(by: .second()))
            }
            // Pauses: each pause to the next resume.
            var pauses: [[Double]] = []
            var pausedAt: Date?
            for e in w.workoutEvents ?? [] {
                if e.type == .pause || e.type == .motionPaused { if pausedAt == nil { pausedAt = e.dateInterval.start } }
                else if e.type == .resume || e.type == .motionResumed, let p = pausedAt { pauses.append([ms(p), ms(e.dateInterval.start)]); pausedAt = nil }
            }
            out["pauses"] = pauses
            // The route, if the workout has one.
            var route: [[Any]] = []
            let routes = await self.samples(HKSeriesType.workoutRoute(), HKQuery.predicateForObjects(from: w))
            if let r = routes.samples.first as? HKWorkoutRoute {
                route = await withCheckedContinuation { (done: CheckedContinuation<[[Any]], Never>) in
                    var points: [[Any]] = []
                    var finished = false
                    let rq = HKWorkoutRouteQuery(route: r) { _, locations, end, _ in
                        for l in locations ?? [] {
                            let height: Any = l.verticalAccuracy >= 0 ? (l.altitude as Any) : (NSNull() as Any)
                            points.append([ms(l.timestamp), l.coordinate.latitude, l.coordinate.longitude, height])
                        }
                        if (end || locations == nil) && !finished { finished = true; done.resume(returning: points) }
                    }
                    self.store.execute(rq)
                }
            }
            out["route"] = route
            call.resolve(out)
        }
    }

    // MARK: saving a session ridden in Antogo's player

    func save(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else { call.resolve(["saved": false, "why": "unavailable"]); return }
        guard let text = call.getString("ride"), let data = text.data(using: .utf8), let s = try? JSONDecoder().decode(HealthSession.self, from: data) else {
            call.resolve(["saved": false, "why": "The session could not be read."])
            return
        }
        guard allowed(HKObjectType.workoutType()) else { call.resolve(["saved": false, "why": "notAllowed"]); return }
        Task {
            if let uuid = await self.already(s.id) { call.resolve(["saved": true, "already": true, "uuid": uuid]); return }
            do { call.resolve(["saved": true, "uuid": try await self.write(s)]) }
            catch { call.resolve(["saved": false, "why": error.localizedDescription]) }
        }
    }

    private func already(_ id: String) async -> String? {
        let r = await samples(HKObjectType.workoutType(), HKQuery.predicateForObjects(withMetadataKey: HKMetadataKeyExternalUUID, allowedValues: [id]), limit: 1)
        return r.samples.first?.uuid.uuidString
    }

    private func step(_ work: @escaping (@escaping (Bool, Error?) -> Void) -> Void) async throws {
        try await withCheckedThrowingContinuation { (done: CheckedContinuation<Void, Error>) in
            work { ok, error in
                if let error = error { done.resume(throwing: error) } else if !ok { done.resume(throwing: AntogoHealthError.refused) } else { done.resume() }
            }
        }
    }

    private func write(_ s: HealthSession) async throws -> String {
        let date = { (ms: Double) -> Date in Date(timeIntervalSince1970: ms / 1000) }
        let start = date(s.start), end = date(max(s.end, s.start + 1000))
        let device = HKDevice.local()
        let config = HKWorkoutConfiguration()
        config.activityType = .cycling
        config.locationType = .indoor
        let builder = HKWorkoutBuilder(healthStore: store, configuration: config, device: device)
        do {
            try await step { builder.beginCollection(withStart: start, completion: $0) }
            var samples: [HKSample] = []
            func points(_ id: HKQuantityTypeIdentifier?, _ unit: HKUnit, _ list: [[Double]]) {
                guard let id = id, let t = q(id), allowed(t) else { return }
                for p in list where p.count >= 2 && p[1] > 0 {
                    samples.append(HKQuantitySample(type: t, quantity: HKQuantity(unit: unit, doubleValue: p[1]), start: date(p[0]), end: date(p[0]), device: device, metadata: nil))
                }
            }
            points(.heartRate, HKUnit.count().unitDivided(by: .minute()), s.hr)
            if #available(iOS 17.0, *) {
                points(.cyclingPower, HKUnit.watt(), s.power)
                points(.cyclingCadence, HKUnit.count().unitDivided(by: .minute()), s.cadence)
                points(.cyclingSpeed, HKUnit.meter().unitDivided(by: .second()), s.speed)
            }
            if s.distanceM > 0, let t = q(.distanceCycling), allowed(t) {
                samples.append(HKQuantitySample(type: t, quantity: HKQuantity(unit: .meter(), doubleValue: s.distanceM), start: start, end: end, device: device, metadata: nil))
            }
            if let kcal = s.energyKcal, kcal > 0, let t = q(.activeEnergyBurned), allowed(t) {
                samples.append(HKQuantitySample(type: t, quantity: HKQuantity(unit: .kilocalorie(), doubleValue: kcal), start: start, end: end, device: device, metadata: nil))
            }
            var i = 0
            while i < samples.count {
                let part = Array(samples[i..<min(samples.count, i + 500)])
                try await step { builder.add(part, completion: $0) }
                i += 500
            }
            var events: [HKWorkoutEvent] = []
            for p in s.pauses where p.count >= 2 && p[1] > p[0] {
                events.append(HKWorkoutEvent(type: .pause, dateInterval: DateInterval(start: date(p[0]), duration: 0), metadata: nil))
                events.append(HKWorkoutEvent(type: .resume, dateInterval: DateInterval(start: date(p[1]), duration: 0), metadata: nil))
            }
            if !events.isEmpty { try await step { builder.addWorkoutEvents(events, completion: $0) } }
            let meta: [String: Any] = [HKMetadataKeyExternalUUID: s.id, HKMetadataKeyIndoorWorkout: true, "AntogoRideId": s.id, "AntogoRecordedBy": s.recordedBy ?? "Antogo"]
            try await step { builder.addMetadata(meta, completion: $0) }
            try await step { builder.endCollection(withEnd: end, completion: $0) }
        } catch {
            builder.discardWorkout()
            throw error
        }
        let workout: HKWorkout = try await withCheckedThrowingContinuation { (done: CheckedContinuation<HKWorkout, Error>) in
            builder.finishWorkout { w, error in
                if let w = w { done.resume(returning: w) } else { done.resume(throwing: error ?? AntogoHealthError.refused) }
            }
        }
        return workout.uuid.uuidString
    }
}
