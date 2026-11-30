#!/bin/bash
# מפת OpenStreetMap של כל הארץ לעבודה בלי קליטה (1.209): Protomaps basemap (PMTiles) של ישראל, עד זום 15
# הרצה: bash tools/build-basemap.sh <תיקיית פלט>
set -euo pipefail
OUT=${1:-basemap}
W=$(mktemp -d)
git clone --depth 1 https://github.com/protomaps/basemaps "$W/bm"
(cd "$W/bm/tiles" && mvn -q -B -DskipTests package)
JAR=$(ls "$W"/bm/tiles/target/*-with-deps.jar | head -1)
mkdir -p "$W/data/sources"
curl -fsSL --retry 6 --retry-all-errors --retry-delay 15 -o "$W/data/sources/israel-and-palestine.osm.pbf" https://download.geofabrik.de/asia/israel-and-palestine-latest.osm.pbf
(cd "$W" && java -Xmx6g -jar "$JAR" --download --area=israel-and-palestine --maxzoom=15 --output="$W/israel.pmtiles" 2>&1 | tail -40)
mkdir -p "$OUT"
NAME="israel-$(date +%Y%m%d).pmtiles"
cp "$W/israel.pmtiles" "$OUT/$NAME"
SIZE=$(stat -c %s "$OUT/$NAME")
echo "{\"file\":\"$NAME\",\"bytes\":$SIZE,\"built\":\"$(date +%F)\"}" > "$OUT/index.json"
cat "$OUT/index.json"
