"""
Read-only look at Antogo's Apple developer account, through the App Store Connect API, for the TestFlight signing of
Cockpit and its Apple Watch app (11 Dec 2026). It only asks (GET); it creates, changes and deletes nothing, and it never
prints the key or the token. Run by .github/workflows/asc-diagnose.yml.

It reports, in plain words: whether each of the three identifiers is registered and exactly how it is spelled, its
capabilities (App Groups, HealthKit and the rest), the profiles for it, the distribution certificates, and what the
key's role allows (as far as the API shows: it has no way to read a key's own role directly).
"""
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

import jwt  # PyJWT, with cryptography for ES256

WANTED = ["cycling.antogo.ride", "cycling.antogo.ride.watchkitapp", "cycling.antogo.ride.watchkitapp.tile"]
API = "https://api.appstoreconnect.apple.com"


def token() -> str:
    key = os.environ["APPLE_API_KEY_TEXT"]
    now = int(time.time())
    return jwt.encode({"iss": os.environ["APPLE_API_ISSUER_ID"], "iat": now, "exp": now + 600, "aud": "appstoreconnect-v1"},
                      key, algorithm="ES256", headers={"kid": os.environ["APPLE_API_KEY_ID"], "typ": "JWT"})


TOKEN = None


def get(path: str, params: dict | None = None):
    """One GET. Returns (status, json or None). Never prints the token."""
    url = API + path + ("?" + urllib.parse.urlencode(params) if params else "")
    req = urllib.request.Request(url, method="GET", headers={"Authorization": "Bearer " + TOKEN})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        try:
            body = json.loads(e.read() or b"{}")
        except Exception:
            body = None
        return e.code, body


def errors(body) -> str:
    if not body or "errors" not in body:
        return ""
    return "; ".join(f"{x.get('title', '')}: {x.get('detail', '')}" for x in body["errors"])


def main() -> int:
    global TOKEN
    missing = [n for n in ("APPLE_API_ISSUER_ID", "APPLE_API_KEY_ID", "APPLE_API_KEY_TEXT") if not os.environ.get(n)]
    if missing:
        print("These GitHub secrets are missing or empty: " + ", ".join(missing) + ". Nothing was asked.")
        return 1
    TOKEN = token()
    print("== Antogo's Apple developer account, read only ==\n")

    # The key itself: the API cannot show a key's own role; what it may read hints at it.
    s, b = get("/v1/apps", {"filter[bundleId]": "cycling.antogo.ride", "limit": 5})
    if s == 401:
        print("The key was refused outright (401): the key, its ID or the issuer ID is wrong, or the key was revoked.")
        print("Apple said: " + errors(b))
        return 1
    print(f"The key can sign in: yes (asking for the app gave {s}).")
    if s == 200:
        apps = b.get("data", [])
        print("App Store Connect listing for cycling.antogo.ride: " + (", ".join(f"\"{a['attributes'].get('name')}\" ({a['attributes'].get('bundleId')})" for a in apps) or "none found"))
    s, b = get("/v1/users", {"limit": 1})
    print("Reading the team's users: " + ("allowed. Only an Admin key may do this, so the key is very likely Admin." if s == 200 else f"refused ({s}). The key is not Admin; its role is App Manager or lower. Apple said: {errors(b)}"))
    s, b = get("/v1/certificates", {"limit": 200})
    if s == 200:
        kinds = {}
        for c in b.get("data", []):
            t = c["attributes"].get("certificateType")
            kinds[t] = kinds.get(t, 0) + 1
        print("Reading certificates: allowed. Certificates by kind: " + (", ".join(f"{k} × {v}" for k, v in sorted(kinds.items())) or "none"))
    else:
        print(f"Reading certificates: refused ({s}). This key cannot manage certificates, identifiers and profiles. Apple said: {errors(b)}")
    print()

    # The three identifiers: registered? spelled how? with what capabilities and profiles?
    s, b = get("/v1/bundleIds", {"filter[identifier]": ",".join(WANTED), "limit": 200, "include": "bundleIdCapabilities,profiles"})
    if s != 200:
        print(f"Reading identifiers: refused ({s}). Apple said: {errors(b)}")
        return 0
    found = b.get("data", [])
    included = {(x["type"], x["id"]): x for x in b.get("included", [])}
    by_ident = {}
    for d in found:
        by_ident.setdefault(d["attributes"]["identifier"], []).append(d)
    for want in WANTED:
        rows = by_ident.get(want, [])
        if not rows:
            close = [i for i in by_ident if i.strip().lower() == want.lower() and i != want]
            print(f"- {want}: NOT registered under exactly this spelling." + (f" Close matches registered: {', '.join(close)}." if close else ""))
            continue
        for d in rows:
            a = d["attributes"]
            print(f"- {want}: registered as \"{a.get('name')}\", platform {a.get('platform')}, exactly \"{a['identifier']}\".")
            caps = [included.get(("bundleIdCapabilities", r["id"])) for r in d.get("relationships", {}).get("bundleIdCapabilities", {}).get("data", [])]
            names = []
            for c in caps:
                if not c:
                    continue
                t = c["attributes"].get("capabilityType")
                settings = c["attributes"].get("settings") or []
                extra = ""
                if settings:
                    extra = " (" + "; ".join(f"{st.get('key')}: " + ", ".join(o.get("key", "") for o in st.get("options", []) if o.get("enabled", True)) for st in settings) + ")"
                names.append(f"{t}{extra}")
            print("    capabilities: " + (", ".join(sorted(names)) or "none"))
            print("    App Groups: " + ("on" if any(n.startswith("APP_GROUPS") for n in names) else "NOT on") + "; HealthKit: " + ("on" if any(n.startswith("HEALTHKIT") for n in names) else "not on")
                  + ". (The API does not say which group an identifier is joined to; that is seen only on developer.apple.com.)")
            profs = [included.get(("profiles", r["id"])) for r in d.get("relationships", {}).get("profiles", {}).get("data", [])]
            if not profs:
                print("    profiles: none")
            for p in profs:
                if p:
                    pa = p["attributes"]
                    print(f"    profile: \"{pa.get('name')}\", {pa.get('profileType')}, {pa.get('profileState')}, expires {pa.get('expirationDate')}")
    others = sorted(i for i in by_ident if i not in WANTED)
    if others:
        print("\nOther identifiers that matched the search: " + ", ".join(others))
    print("\nNothing was created, changed or deleted.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
