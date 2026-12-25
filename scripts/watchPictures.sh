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
# The smallest and the largest watch this runtime runs (watchOS 26 runs no 38 mm watch): 40 mm and 49 mm.
PICK=$(xcrun simctl list devicetypes -j | python3 -c "
import json,sys
names={d['name']:d['identifier'] for d in json.load(sys.stdin)['devicetypes']}
def first(c):
    for n in c:
        if n in names: return names[n]+'|'+n
    return ''
s=first(['Apple Watch SE 3 (40mm)','Apple Watch SE (40mm) (2nd generation)','Apple Watch Series 6 (40mm)'])
l=first(['Apple Watch Ultra 3 (49mm)','Apple Watch Ultra 2 (49mm)'])
print(s.split('|')[0]+'|small|'+s.split('|')[1]); print(l.split('|')[0]+'|large|'+l.split('|')[1])
# Every watch size sold with watchOS 26 (25 Dec), each under its own millimetres: SIZES=all, or SIZES=40,46.
for mm,c in [('40',['Apple Watch SE 3 (40mm)','Apple Watch SE (40mm) (2nd generation)']),('41',['Apple Watch Series 9 (41mm)','Apple Watch Series 8 (41mm)']),('42',['Apple Watch Series 11 (42mm)','Apple Watch Series 10 (42mm)']),
             ('44',['Apple Watch SE 3 (44mm)','Apple Watch SE (44mm) (2nd generation)']),('45',['Apple Watch Series 9 (45mm)','Apple Watch Series 8 (45mm)']),('46',['Apple Watch Series 11 (46mm)','Apple Watch Series 10 (46mm)']),('49',['Apple Watch Ultra 3 (49mm)','Apple Watch Ultra 2 (49mm)'])]:
    x=first(c)
    if x: print(x.split('|')[0]+'|'+mm+'|'+x.split('|')[1])")
# SIZES=small or SIZES=large: one watch only (a quick run).
case "${SIZES:-}" in
  ""|both) PICK=$(echo "$PICK" | grep -E '[|](small|large)[|]') ;;
  all) PICK=$(echo "$PICK" | grep -E '[|][0-9]+[|]') ;;
  *) PICK=$(echo "$PICK" | grep -E "[|]($(echo "$SIZES" | tr , '|'))[|]") ;;
esac
# The watch simulator shows the machine's own time whatever "status_bar" is told, so for the widest clock (four digits)
# the machine's time zone is set to one where the hour is HOUR (such as 10 or 22) before the simulators start.
if [ -n "${HOUR:-}" ]; then
  Z=$(python3 -c "
import datetime,sys
d=(int('$HOUR')-datetime.datetime.now(datetime.timezone.utc).hour)%24
print('Etc/GMT-%d'%d if d<=14 else 'Etc/GMT+%d'%(24-d))")
  sudo systemsetup -settimezone "$Z" > /dev/null 2>&1 || true
  sudo ln -sf "/usr/share/zoneinfo/$Z" /etc/localtime || true
  echo "time zone $Z, now $(date)" | tee "$OUT/time.txt"
fi
echo "$PICK" | tee "$OUT/watches.txt"
echo "$PICK" | while IFS='|' read -r TYPE SIZE NAME; do
  [ -z "$TYPE" ] && continue
  UDID=$(xcrun simctl create "pic-$SIZE" "$TYPE" "$RUNTIME") || { echo "create failed $NAME" >> "$OUT/FAILED.txt"; continue; }
  xcrun simctl boot "$UDID" || { echo "boot failed $NAME" >> "$OUT/FAILED.txt"; continue; }
  xcrun simctl bootstatus "$UDID" -b > /dev/null 2>&1 || true
  # The simulator's own clock shows a fixed time, as Apple's screenshots do.
  xcrun simctl status_bar "$UDID" override --time "9:41" > /dev/null 2>&1 || true
  xcrun simctl install "$UDID" "$APP" || { echo "install failed $NAME" >> "$OUT/FAILED.txt"; continue; }
  # A screen may name its own looks ("ready-loaded:black,red"); otherwise every look.
  for ENTRY in $SCREENS; do SCREEN="${ENTRY%%:*}"; LIST="$LOOKS"; [ "$ENTRY" != "$SCREEN" ] && LIST="$(echo "${ENTRY#*:}" | tr , " ")"; for LOOK in $LIST; do
    xcrun simctl terminate "$UDID" "$BUNDLE" > /dev/null 2>&1 || true
    xcrun simctl launch "$UDID" "$BUNDLE" -CockpitPictures "$SCREEN" -CockpitLook "$LOOK" > /dev/null 2>&1 || echo "launch failed $NAME $SCREEN $LOOK" >> "$OUT/FAILED.txt"
    sleep "${WAIT:-6}"
    xcrun simctl io "$UDID" screenshot "$OUT/$SIZE-$SCREEN-$LOOK.png" > /dev/null 2>&1 || echo "screenshot failed $NAME $SCREEN $LOOK" >> "$OUT/FAILED.txt"
  done; done
  xcrun simctl shutdown "$UDID" || true
done
ls "$OUT"
