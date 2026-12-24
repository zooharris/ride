"""Looks at the developer account for Grand Tour. With 'register', adds any missing identifier and Apple Health."""
import json, os, sys, time, urllib.error, urllib.request
import jwt

IDS = {"cycling.antogo.grandtour": "Grand Tour",
       "cycling.antogo.grandtour.watchkitapp": "Grand Tour Watch",
       "cycling.antogo.grandtour.watchkitapp.widgets": "Grand Tour Dials"}
HEALTH = "cycling.antogo.grandtour.watchkitapp"

def call(method, path, body=None):
    now = int(time.time())
    token = jwt.encode({"iss": os.environ["APPLE_API_ISSUER_ID"].strip(), "iat": now, "exp": now + 600, "aud": "appstoreconnect-v1"},
                       os.environ["APPLE_API_KEY_TEXT"], algorithm="ES256", headers={"kid": os.environ["APPLE_API_KEY_ID"].strip()})
    req = urllib.request.Request("https://api.appstoreconnect.apple.com/v1/" + path, method=method,
                                 data=json.dumps(body).encode() if body else None,
                                 headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req) as r:
            raw = r.read()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        errors = json.loads(e.read() or b"{}").get("errors", [])
        print(f"{method} {path.split('?')[0].split('/')[0]}: {e.code}", "; ".join(x.get("detail", x.get("title", "")) for x in errors))
        return None

ok = True
found = {}
listed = call("GET", "bundleIds?limit=200&filter[identifier]=cycling.antogo.grandtour")
for x in (listed or {}).get("data", []):
    found[x["attributes"]["identifier"]] = x["id"]
for ident, name in IDS.items():
    if ident in found:
        print("identifier present:", ident)
    elif "register" in sys.argv:
        made = call("POST", "bundleIds", {"data": {"type": "bundleIds", "attributes": {"identifier": ident, "name": name, "platform": "IOS"}}})
        if made:
            found[ident] = made["data"]["id"]; print("identifier added:", ident)
        else:
            ok = False
    else:
        print("identifier missing:", ident)
if HEALTH in found:
    caps = [c["attributes"]["capabilityType"] for c in (call("GET", f"bundleIds/{found[HEALTH]}/bundleIdCapabilities") or {}).get("data", [])]
    if "HEALTHKIT" in caps:
        print("Apple Health: on")
    elif "register" in sys.argv:
        print("Apple Health: turned on" if call("POST", "bundleIdCapabilities", {"data": {"type": "bundleIdCapabilities", "attributes": {"capabilityType": "HEALTHKIT"},
              "relationships": {"bundleId": {"data": {"type": "bundleIds", "id": found[HEALTH]}}}}}) else "Apple Health: NOT turned on")
    if "WEATHERKIT" in caps:
        print("Apple Weather: on")
    elif "register" in sys.argv:
        print("Apple Weather: turned on" if call("POST", "bundleIdCapabilities", {"data": {"type": "bundleIdCapabilities", "attributes": {"capabilityType": "WEATHERKIT"},
              "relationships": {"bundleId": {"data": {"type": "bundleIds", "id": found[HEALTH]}}}}}) else "Apple Weather: NOT turned on")
    else:
        print("Apple Weather: off")
apps = call("GET", "apps?filter[bundleId]=cycling.antogo.grandtour")
mine = [a for a in (apps or {}).get("data", []) if a["attributes"]["bundleId"] == "cycling.antogo.grandtour"]
print("App Store Connect listing:", "present, named " + mine[0]["attributes"]["name"] if mine else "none yet")
if mine:
    if "declare" in sys.argv:
        # Todd's declaration (24 Dec 2026): only the system's own secure web connection is used.
        for x in (call("GET", f"builds?filter[app]={mine[0]['id']}&limit=5") or {}).get("data", []):
            if x["attributes"].get("usesNonExemptEncryption") is None:
                r = call("PATCH", f"builds/{x['id']}", {"data": {"type": "builds", "id": x["id"], "attributes": {"usesNonExemptEncryption": False}}})
                print("build", x["attributes"]["version"], "encryption answer:", "sent" if r else "refused")
        time.sleep(20)
    b = call("GET", f"builds?filter[app]={mine[0]['id']}&sort=-uploadedDate&limit=5")
    for x in (b or {}).get("data", []):
        d = (call("GET", f"builds/{x['id']}/buildBetaDetail") or {}).get("data") or {}
        print("build", x["attributes"]["version"], x["attributes"]["processingState"], "expired" if x["attributes"].get("expired") else "",
              "internal:", d.get("attributes", {}).get("internalBuildState"), "encryption:", x["attributes"].get("usesNonExemptEncryption"))
    # Counts only: this log is public, so no names or addresses.
    for g in (call("GET", f"betaGroups?filter[app]={mine[0]['id']}") or {}).get("data", []):
        t = call("GET", f"betaGroups/{g['id']}/betaTesters?limit=50") or {}
        n = call("GET", f"betaGroups/{g['id']}/builds?limit=50") or {}
        print("tester group: internal", g["attributes"].get("isInternalGroup"), "| gets every build", g["attributes"].get("hasAccessToAllBuilds"),
              "| testers", len(t.get("data", [])), [y["attributes"].get("state") for y in t.get("data", [])], "| builds", len(n.get("data", [])))
sys.exit(0 if ok else 1)
