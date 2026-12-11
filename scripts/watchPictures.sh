#!/bin/bash
# Real pictures of the watch screens (brief of 10 Dec, late night, section 1), from Apple's watch simulator on the build
# machine: the watch app is built for the simulator, started on the smallest and the largest watch in pictures mode
# (launch arguments a rider can never give), once for each screen and look, and a picture is taken of each.
# Usage: scripts/watchPictures.sh <app path> <out dir> [screens…]
set -u
APP="$1"; OUT="$2"; shift 2
SCREENS="${*:-launch}"
LOOKS="${LOOKS:-day night black red}"
mkdir -p "$OUT"
BUNDLE=cycling.antogo.ride.watchkitapp
xcrun simctl list runtimes | tee "$OUT/runtimes.txt"
xcrun simctl list devicetypes | grep -i watch | tee "$OUT/devicetypes.txt"
RUNTIME=$(xcrun simctl list runtimes -j | python3 -c "import json,sys; r=[x for x in json.load(sys.stdin)['runtimes'] if x['platform']=='watchOS' and x['isAvailable']]; print(r[-1]['identifier'] if r else '')")
if [ -z "$RUNTIME" ]; then echo "NO WATCH SIMULATOR RUNTIME" | tee "$OUT/FAILED.txt"; exit 1; fi
# The smallest and largest watches this runtime offers (by the screen sizes in their names).
PICK=$(xcrun simctl list devicetypes -j | python3 -c "
import json,sys,re
t=[d for d in json.load(sys.stdin)['devicetypes'] if 'Watch' in d['name']]
def mm(d):
    m=re.search(r'(\d\d)mm',d['name']); return int(m.group(1)) if m else 0
t=[d for d in t if mm(d)]
t.sort(key=lambda d:(mm(d), d['name']))
small=[d for d in t if mm(d)==mm(t[0])][-1]; large=[d for d in t if mm(d)==mm(t[-1])][-1]
print(small['identifier']+'|small|'+small['name']); print(large['identifier']+'|large|'+large['name'])")
echo "$PICK" | tee "$OUT/watches.txt"
echo "$PICK" | while IFS='|' read -r TYPE SIZE NAME; do
  [ -z "$TYPE" ] && continue
  UDID=$(xcrun simctl create "pic-$SIZE" "$TYPE" "$RUNTIME") || { echo "create failed $NAME" >> "$OUT/FAILED.txt"; continue; }
  xcrun simctl boot "$UDID" || { echo "boot failed $NAME" >> "$OUT/FAILED.txt"; continue; }
  xcrun simctl bootstatus "$UDID" -b > /dev/null 2>&1 || true
  # The simulator's own clock shows a fixed time, as Apple's screenshots do.
  xcrun simctl status_bar "$UDID" override --time "9:41" > /dev/null 2>&1 || true
  xcrun simctl install "$UDID" "$APP" || { echo "install failed $NAME" >> "$OUT/FAILED.txt"; continue; }
  for SCREEN in $SCREENS; do for LOOK in $LOOKS; do
    xcrun simctl terminate "$UDID" "$BUNDLE" > /dev/null 2>&1 || true
    xcrun simctl launch "$UDID" "$BUNDLE" -CockpitPictures "$SCREEN" -CockpitLook "$LOOK" > /dev/null 2>&1 || echo "launch failed $NAME $SCREEN $LOOK" >> "$OUT/FAILED.txt"
    sleep "${WAIT:-6}"
    xcrun simctl io "$UDID" screenshot "$OUT/$SIZE-$SCREEN-$LOOK.png" > /dev/null 2>&1 || echo "screenshot failed $NAME $SCREEN $LOOK" >> "$OUT/FAILED.txt"
  done; done
  xcrun simctl shutdown "$UDID" || true
done
ls "$OUT"
