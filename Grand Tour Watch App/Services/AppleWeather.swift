import CoreLocation
import Foundation
import WeatherKit

/// Weather from Apple (WeatherKit). It needs the WeatherKit capability on the app's identifier;
/// without it the request throws and the caller falls back to Open-Meteo.
enum AppleWeather {
    static let legal = URL(string: "https://weatherkit.apple.com/legal-attribution.html")!

    static func fetch(at place: CLLocationCoordinate2D, into old: Snapshot) async throws -> Snapshot {
        let spot = CLLocation(latitude: place.latitude, longitude: place.longitude)
        let service = WeatherKit.WeatherService.shared
        let (current, hourly, daily) = try await service.weather(for: spot, including: .current, .hourly, .daily)
        let now = Date()
        var s = old
        s.weatherDate = now
        s.temperature = current.temperature.converted(to: .fahrenheit).value
        s.feelsLike = current.apparentTemperature.converted(to: .fahrenheit).value
        s.humidity = current.humidity * 100
        s.windSpeed = current.wind.speed.converted(to: .milesPerHour).value
        s.windBearing = current.wind.direction.converted(to: .degrees).value
        s.windGust = current.wind.gust?.converted(to: .milesPerHour).value
        s.weatherCode = code(current.condition.rawValue)
        s.isDay = current.isDaylight
        s.uv = Double(current.uvIndex.value)
        // The higher of this hour and the next.
        let from = now.addingTimeInterval(-3600), to = now.addingTimeInterval(3600)
        let soon: [Double] = hourly.forecast.filter { $0.date > from && $0.date <= to }.map { $0.precipitationChance * 100 }
        s.rainChance = soon.max()
        var hours: [Hour] = []
        for h in hourly.forecast.prefix(36) {
            hours.append(Hour(date: h.date, temp: h.temperature.converted(to: .fahrenheit).value,
                              wind: h.wind.speed.converted(to: .milesPerHour).value,
                              gust: h.wind.gust?.converted(to: .milesPerHour).value,
                              bearing: h.wind.direction.converted(to: .degrees).value,
                              rain: h.precipitationChance * 100, code: code(h.condition.rawValue), day: h.isDaylight))
        }
        s.hours = hours
        let today = daily.forecast.first { Calendar.current.isDate($0.date, inSameDayAs: now) } ?? daily.forecast.first
        s.sunrise = today?.sun.sunrise
        s.sunset = today?.sun.sunset
        return s
    }

    /// Apple's condition names, as the same numbers the faces already draw pictures for.
    static func code(_ condition: String) -> Int {
        switch condition {
        case "clear", "mostlyClear", "hot", "frigid", "windy", "breezy": return 0
        case "partlyCloudy": return 2
        case "mostlyCloudy", "cloudy": return 3
        case "foggy", "haze", "smoky", "blowingDust": return 45
        case "drizzle", "freezingDrizzle": return 51
        case "rain", "heavyRain", "sunShowers", "freezingRain": return 61
        case "snow", "heavySnow", "flurries", "sunFlurries", "sleet", "blizzard", "blowingSnow", "wintryMix", "hail": return 71
        case "thunderstorms", "isolatedThunderstorms", "scatteredThunderstorms", "strongStorms", "hurricane", "tropicalStorm": return 95
        default: return 3
        }
    }
}
