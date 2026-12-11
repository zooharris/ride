import SwiftUI
import Capacitor

/*
 The picture of the watch on Cockpit's Watch page (item 6 of 10 Dec). The watch app's own page views are built into
 the iPhone app as well, and drawn here off screen with sample numbers, so the phone shows a page exactly as the watch
 draws it: the same drawing, not a copy of it. A second drawing paints each field in its own flat color, so the page
 can tell which field a finger lands on (src/watch/preview.ts).

 The picture's model starts no link to the watch, no clock and no workout (RideModel(preview:)).
 */
@MainActor
enum RideWatchPicture {
    private static let model = RideModel(preview: true)

    static func draw(_ call: CAPPluginCall) {
        guard let json = call.getString("frame"), let frame = Frame.read(json) else { call.reject("No frame"); return }
        let page = call.getString("page") ?? ""
        let selected = call.getInt("selected")
        let w = CGFloat(call.getDouble("width") ?? 198), h = CGFloat(call.getDouble("height") ?? 242)
        let scale = CGFloat(call.getDouble("scale") ?? 3)
        func points(_ key: String) -> [[Double]] { (call.getArray(key) as? [[Any]] ?? []).map { $0.compactMap { ($0 as? NSNumber)?.doubleValue } } }
        let roads = (call.getArray("roads") as? [[[Any]]] ?? []).map { $0.map { $0.compactMap { ($0 as? NSNumber)?.doubleValue } } }
        model.preview(frame: frame, page: page, selected: selected, route: points("route"), trail: points("trail"))
        var set = RoadSet(); set.l = roads
        if let ks = call.getArray("kinds") as? [NSNumber] { set.k = ks.map { $0.intValue } }
        model.previewRoads(set)
        model.previewHits = false
        guard let picture = png(w, h, scale) else { call.reject("Not drawn"); return }
        model.previewHits = true
        let hits = png(w, h, 1)
        model.previewHits = false
        call.resolve(["png": picture, "hits": hits ?? "", "width": w, "height": h])
    }

    private static func png(_ w: CGFloat, _ h: CGFloat, _ scale: CGFloat) -> String? {
        let r = ImageRenderer(content: WatchPicture().environmentObject(model).frame(width: w, height: h))
        r.scale = scale
        r.isOpaque = true
        return r.uiImage?.pngData()?.base64EncodedString()
    }
}
