# Antogo Ride

Antogo's cycling computer for iPhone: records a ride from the phone's GPS and Bluetooth sensors, on pages of data fields the rider lays out themselves, with a live map.

This branch (`ride-computer`) holds only Antogo Ride. It shares nothing with Antogo Cycling's code and does not affect its web version, Mac app or releases; it lives in this repository to use the Apple signing secrets already here.

- `src/engine` — the recorder, zones and the catalogue of data fields (no screen, no phone: tested on their own).
- `src/sources` — what the phone and sensors report, and the practice ride.
- `src/ui` — the screens.
- `ios/App/App/SceneDelegate.swift` — the app's own side: Bluetooth, position, barometer.
- `.github/workflows/publish.yml` — every push tests, builds, signs and uploads to TestFlight.
