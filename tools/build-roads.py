# רשת הכבישים של ישראל לניתוב בלי קליטה (1.210, ori): נבנית מ-OpenStreetMap בכל עלייה לאוויר (.github/workflows/pages.yml)
# ונשמרת באתר כקובץ בינארי קטן. האפליקציה (js/roads.js) מורידה אותו פעם אחת לטאבלט ומחשבת בו זמני נסיעה ומסלולים בלי אינטרנט.
# הרצה: python tools/build-roads.py israel-and-palestine-latest.osm.pbf routing
#
# הקובץ (little endian):  'RDS1' | uint32 N | uint32 M | int32 lat[N] (מעלות*1e6) | int32 lon[N] | uint32 off[N+1] | uint32 to[M] | uint16 t[M] (עשיריות שנייה)
# קשתות יוצאות מצומת i: to[off[i]..off[i+1]). צמתים = צמתי דרכים, קצוות, ונקודה כל 250 מ' לאורך דרך (כדי שתחנה תיצמד לכביש הקרוב)
import sys, os, json, math, struct, time
from array import array
import osmium

SPEED = {  # קמ"ש ממוצע בפועל (כולל רמזורים), לא המהירות המותרת
    'motorway': 95, 'motorway_link': 50, 'trunk': 75, 'trunk_link': 45, 'primary': 50, 'primary_link': 38,
    'secondary': 42, 'secondary_link': 33, 'tertiary': 36, 'tertiary_link': 30, 'unclassified': 30, 'road': 20,
    'residential': 22, 'living_street': 10, 'service': 12,
}
NO_ACCESS = {'no', 'private'}
SPLIT_M = 250.0


def hav(lat1, lon1, lat2, lon2):
    r = math.radians
    a = math.sin(r(lat2 - lat1) / 2) ** 2 + math.cos(r(lat1)) * math.cos(r(lat2)) * math.sin(r(lon2 - lon1) / 2) ** 2
    return 12742000 * math.asin(math.sqrt(a))


class Ways(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.ways = []  # (ids, lats, lons, speed, oneway)
        self.use = {}

    def way(self, w):
        t = w.tags
        hw = t.get('highway')
        if hw not in SPEED or t.get('area') == 'yes':
            return
        if hw == 'service' and t.get('service') in ('parking_aisle', 'driveway', 'drive-through', 'emergency_access'):
            return
        acc = t.get('motor_vehicle') or t.get('motorcar') or t.get('vehicle') or t.get('access')
        if acc in NO_ACCESS:
            return
        ow = t.get('oneway')
        oneway = 1 if ow in ('yes', 'true', '1') else -1 if ow == '-1' else 0
        if ow is None and (t.get('junction') in ('roundabout', 'circular') or hw in ('motorway', 'motorway_link')):
            oneway = 1
        if ow == 'reversible':
            return
        ids, la, lo = [], [], []
        try:
            for n in w.nodes:
                if not n.location.valid():
                    continue
                ids.append(n.ref); la.append(n.location.lat); lo.append(n.location.lon)
        except osmium.InvalidLocationError:
            return
        if len(ids) < 2:
            return
        self.ways.append((ids, la, lo, SPEED[hw], oneway))
        for i, r in enumerate(ids):
            k = 2 if i in (0, len(ids) - 1) else 1
            self.use[r] = self.use.get(r, 0) + k


def main(pbf, out):
    t0 = time.time()
    h = Ways()
    h.apply_file(pbf, locations=True, idx='flex_mem')
    print('ways', len(h.ways), 'nodes used', len(h.use), round(time.time() - t0), 's')
    idx = {}  # osm id -> graph id
    lat, lon = [], []
    edges = []  # (a, b, tenths)

    def gid(ref, la, lo):
        g = idx.get(ref)
        if g is None:
            g = idx[ref] = len(lat); lat.append(la); lon.append(lo)
        return g

    syn = -1
    for ids, la, lo, sp, ow in h.ways:
        prev = gid(ids[0], la[0], lo[0])
        acc = 0.0
        for i in range(1, len(ids)):
            acc += hav(la[i - 1], lo[i - 1], la[i], lo[i])
            last = i == len(ids) - 1
            if last or h.use.get(ids[i], 0) >= 2 or acc >= SPLIT_M:
                if h.use.get(ids[i], 0) >= 2 or last:
                    cur = gid(ids[i], la[i], lo[i])
                else:  # נקודת ביניים: מזהה משלה לכל דרך (לא משותפת)
                    cur = gid(('s', syn), la[i], lo[i]); syn -= 1
                tt = max(1, min(65535, round(acc / (sp / 3.6) * 10)))
                if cur != prev:
                    if ow >= 0: edges.append((prev, cur, tt))
                    if ow <= 0: edges.append((cur, prev, tt))
                prev = cur; acc = 0.0
    n = len(lat)
    print('graph nodes', n, 'edges', len(edges))
    # רק הרכיב הקשור הגדול (בלי איים של כבישים מנותקים שתחנה עלולה להיצמד אליהם)
    par = list(range(n))

    def find(x):
        while par[x] != x:
            par[x] = par[par[x]]; x = par[x]
        return x
    for a, b, _ in edges:
        ra, rb = find(a), find(b)
        if ra != rb: par[ra] = rb
    cnt = {}
    for i in range(n):
        r = find(i); cnt[r] = cnt.get(r, 0) + 1
    big = max(cnt, key=cnt.get)
    keep = [i for i in range(n) if find(i) == big]
    # סדר מרחבי (תאים של כ-1 ק"מ) לדחיסה טובה ולקריאה מהירה
    keep.sort(key=lambda i: (int(lat[i] * 100), int(lon[i] * 100)))
    new = {o: k for k, o in enumerate(keep)}
    N = len(keep)
    adj = [[] for _ in range(N)]
    for a, b, tt in edges:
        if a in new and b in new:
            adj[new[a]].append((new[b], tt))
    off = array('I', [0]); to = array('I'); tm = array('H')
    for lst in adj:
        best = {}
        for b, tt in lst:
            if b not in best or tt < best[b]: best[b] = tt
        for b in sorted(best):
            to.append(b); tm.append(best[b])
        off.append(len(to))
    M = len(to)
    la_ = array('i', (round(lat[o] * 1e6) for o in keep)); lo_ = array('i', (round(lon[o] * 1e6) for o in keep))
    for a in (la_, lo_, off, to, tm):
        if sys.byteorder != 'little': a.byteswap()
    os.makedirs(out, exist_ok=True)
    name = 'roads-' + time.strftime('%Y%m%d') + '.bin'
    with open(os.path.join(out, name), 'wb') as f:
        f.write(b'RDS1'); f.write(struct.pack('<II', N, M))
        for a in (la_, lo_, off, to, tm): f.write(a.tobytes())
    size = os.path.getsize(os.path.join(out, name))
    with open(os.path.join(out, 'index.json'), 'w') as f:
        json.dump({'file': name, 'n': N, 'm': M, 'bytes': size, 'built': time.strftime('%Y-%m-%d')}, f)
    print('kept nodes', N, 'edges', M, 'bytes', size, round(time.time() - t0), 's')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
