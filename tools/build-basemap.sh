#!/bin/bash
# מפת OpenStreetMap של כל הארץ לעבודה בלי קליטה (1.210): Protomaps basemap (PMTiles) של ישראל, עד זום 15
# הרצה: bash tools/build-basemap.sh <תיקיית פלט>
set -euo pipefail
OUT=${1:-basemap}
W=$(mktemp -d)
git clone --depth 1 https://github.com/protomaps/basemaps "$W/bm"
(cd "$W/bm/tiles" && mvn -q -B -DskipTests package)
JAR=$(ls "$W"/bm/tiles/target/*-with-deps.jar | head -1)
mkdir -p "$W/data/sources"
if [ -n "${PBF:-}" ] && [ -f "$PBF" ]; then cp "$PBF" "$W/data/sources/israel-and-palestine.osm.pbf"; else
  bash "$(dirname "$0")/get-pbf.sh" "$W/data/sources/israel-and-palestine.osm.pbf"; fi
(cd "$W" && java -Xmx6g -jar "$JAR" --download --area=israel-and-palestine --maxzoom=15 --output="$W/israel.pmtiles" 2>&1 | tail -40)
# (1.228 ori) המפה חייבת לכסות את כל הארץ: גם יהודה ושומרון והגולן. אם לא, נכשל ולא מחליפים את הקודמת
python3 "$(dirname "$0")/basemap-cover.py" "$W/israel.pmtiles"
mkdir -p "$OUT"
NAME="israel-$(date +%Y%m%d).pmtiles"
# חלקים של 40MB (קבצים קטנים יותר לאתר, וההורדה בטאבלט ממשיכה מאיפה שנעצרה)
(cd "$OUT" && split -b 40m -d -a 2 "$W/israel.pmtiles" "$NAME.")
SIZE=$(stat -c %s "$W/israel.pmtiles")
PARTS=$(cd "$OUT" && for f in "$NAME".*; do printf '{"f":"%s","b":%s},' "$f" "$(stat -c %s "$f")"; done)
echo "{\"file\":\"$NAME\",\"bytes\":$SIZE,\"built\":\"$(date +%F)\",\"parts\":[${PARTS%,}]}" > "$OUT/index.json"
cat "$OUT/index.json"
