import CoreLocation
import Foundation

/// Weather from Open-Meteo: no key or account. Free for personal use only.
enum WeatherService {
    struct Reply: Decodable {
        struct Current: Decodable {
            let temperature_2m, apparent_temperature, relative_humidity_2m: Double?
            let wind_speed_10m, wind_direction_10m, wind_gusts_10m: Double?
            let weather_code, is_day: Int?
        }
        struct Hourly: Decodable {
            let time: [Double]?
            let precipitation_probability, uv_index, temperature_2m, wind_speed_10m, wind_direction_10m, wind_gusts_10m, weather_code, is_day: [Double?]?
        }
        struct Daily: Decodable { let sunrise, sunset: [Double] }
        let current: Current
        let hourly: Hourly?
        let daily: Daily?
    }

    static func url(_ place: CLLocationCoordinate2D) -> URL? {
        var parts = URLComponents(string: "https://api.open-meteo.com/v1/forecast")
        // Two decimals is within about a kilometre, which is all a forecast needs.
        parts?.queryItems = [
            URLQueryItem(name: "latitude", value: String(format: "%.2f", place.latitude)),
            URLQueryItem(name: "longitude", value: String(format: "%.2f", place.longitude)),
            URLQueryItem(name: "current", value: "temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m,weather_code,is_day"),
            URLQueryItem(name: "hourly", value: "precipitation_probability,uv_index,temperature_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m,weather_code,is_day"),
            URLQueryItem(name: "daily", value: "sunrise,sunset"),
            URLQueryItem(name: "forecast_hours", value: "36"),
            URLQueryItem(name: "forecast_days", value: "1"),
            URLQueryItem(name: "temperature_unit", value: "fahrenheit"),
            URLQueryItem(name: "wind_speed_unit", value: "mph"),
            URLQueryItem(name: "timeformat", value: "unixtime"),
            URLQueryItem(name: "timezone", value: "auto"),
        ]
        return parts?.url
    }

    static func fetch(at place: CLLocationCoordinate2D, into old: Snapshot) async throws -> Snapshot {
        guard let url = url(place) else { throw URLError(.badURL) }
        let (data, response) = try await URLSession.shared.data(from: url)
        guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
        return try merge(data, into: old, now: Date())
    }

    static func merge(_ data: Data, into old: Snapshot, now: Date) throws -> Snapshot {
        let r = try JSONDecoder().decode(Reply.self, from: data)
        var s = old
        s.weatherDate = now
        s.temperature = r.current.temperature_2m
        s.feelsLike = r.current.apparent_temperature
        s.humidity = r.current.relative_humidity_2m
        s.windSpeed = r.current.wind_speed_10m
        s.windBearing = r.current.wind_direction_10m
        s.windGust = r.current.wind_gusts_10m
        s.weatherCode = r.current.weather_code
        s.isDay = r.current.is_day.map { $0 == 1 }
        // The higher of this hour and the next.
        s.rainChance = r.hourly?.precipitation_probability?.prefix(2).compactMap { $0 }.max()
        if let h = r.hourly, let times = h.time {
            func at(_ list: [Double?]?, _ i: Int) -> Double? { (list.map { i < $0.count ? $0[i] : nil }) ?? nil }
            var hours: [Hour] = []
            for (i, t) in times.enumerated() {
                hours.append(Hour(date: Date(timeIntervalSince1970: t), temp: at(h.temperature_2m, i), wind: at(h.wind_speed_10m, i),
                                  gust: at(h.wind_gusts_10m, i), bearing: at(h.wind_direction_10m, i), rain: at(h.precipitation_probability, i),
                                  code: at(h.weather_code, i).map { Int($0) }, day: at(h.is_day, i).map { $0 == 1 }))
            }
            s.hours = hours
        } else {
            s.hours = nil
        }
        s.uv = r.hourly?.uv_index?.first ?? nil
        s.sunrise = r.daily?.sunrise.first.map { Date(timeIntervalSince1970: $0) }
        s.sunset = r.daily?.sunset.first.map { Date(timeIntervalSince1970: $0) }
        return s
    }
}
