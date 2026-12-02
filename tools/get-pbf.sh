#!/bin/bash
# מוריד את קובץ OpenStreetMap של ישראל (לבניית רשת הכבישים והמפה לאופליין). Geofabrik לפעמים לא עונה לשרתי GitHub,
# אז מנסים כמה שרתים, IPv4 ו-IPv6. הרצה: bash tools/get-pbf.sh /tmp/il.osm.pbf
set -u
OUT=${1:-/tmp/il.osm.pbf}
# (1.228) רק קבצים של ישראל + יהודה ושומרון (והגולן). הורד israel-latest של openstreetmap.fr: בלי יהודה ושומרון
URLS=(
  https://download.geofabrik.de/asia/israel-and-palestine-latest.osm.pbf
  https://download.openstreetmap.fr/extracts/asia/israel_and_palestine-latest.osm.pbf
)
for round in 1 2 3; do
  for u in "${URLS[@]}"; do
    for ip in -4 -6; do
      echo "try $round $ip $u"
      if curl -fsSL $ip --connect-timeout 20 --retry 2 --retry-all-errors --retry-delay 5 -o "$OUT.part" "$u"; then
        SZ=$(stat -c %s "$OUT.part")
        if [ "$SZ" -gt 50000000 ]; then mv "$OUT.part" "$OUT"; echo "ok $u $SZ"; exit 0; fi
        echo "too small: $SZ"
      fi
    done
  done
  sleep 60
done
echo "all mirrors failed"; exit 1
