import Foundation

/*
 What the watch-face tile shows (board 17), shared by the watch app and the tile through the App Group
 `group.cycling.antogo.ride.watch` (set up in Antogo's Apple account, 10 Dec). The watch app writes it; the tile reads
 it. This file is part of both.
 */
struct TileState: Codable, Equatable {
    /// A ride is on, and whether it is paused.
    var riding: Bool
    var paused: Bool
    /// Ride time when written (seconds), and when it was written; while riding and not paused, the tile counts on from there.
    var rideSecs: Double
    var at: Date
    /// Distance ridden (metres) and whether miles are used.
    var dist: Double
    var imperial: Bool
    /// The workout loaded for today, or today's calendar workout not loaded yet; nil with neither ("Ready to ride").
    var name: String?
    var mins: Double?
    var notLoaded: Bool

    static let group = "group.cycling.antogo.ride.watch"
    static let key = "tileState"
    static let kind = "CockpitTile"

    static func read() -> TileState? {
        guard let d = UserDefaults(suiteName: group)?.data(forKey: key) else { return nil }
        return try? JSONDecoder().decode(TileState.self, from: d)
    }
    func write() {
        guard let d = try? JSONEncoder().encode(self) else { return }
        UserDefaults(suiteName: TileState.group)?.set(d, forKey: TileState.key)
    }

    /// When the ride (as written) began, so the tile's clock can count on by itself.
    var rideStart: Date { at.addingTimeInterval(-rideSecs) }
}
