# בדיקה שמפת כל הארץ לאופליין (PMTiles שנבנה ב-tools/build-basemap.sh) מכסה את כל הארץ: גם יהודה ושומרון, הגולן, הערבה ואילת.
# בכל נקודה בודקים שהאריח בזום 14 קיים ומלא (כבישים/בניינים), לא רק רקע ריק. נכשל = לא מעלים את המפה החדשה (נשארת הקודמת).
# הרצה: python3 tools/basemap-cover.py israel.pmtiles   (רק ספריות סטנדרטיות)
import gzip, math, struct, sys

PLACES = [  # שם, קו רוחב, קו אורך
    ('תל אביב', 32.0853, 34.7818), ('ירושלים', 31.7784, 35.2066), ('חיפה', 32.7940, 34.9896),
    ('מטולה', 33.2780, 35.5780), ('קצרין (גולן)', 32.9925, 35.6925), ('מג\'דל שמס (גולן)', 33.2685, 35.7700),
    ('אריאל (שומרון)', 32.1050, 35.1850), ('קדומים (שומרון)', 32.2128, 35.1600), ('מעלה אדומים', 31.7770, 35.3000),
    ('קריית ארבע (יהודה)', 31.5300, 35.1200), ('אפרת (גוש עציון)', 31.6560, 35.1530), ('יריחו', 31.8560, 35.4600),
    ('באר שבע', 31.2520, 34.7915), ('מצפה רמון', 30.6100, 34.8010), ('אילת', 29.5580, 34.9480),
]
MIN_BYTES = 1000  # אריח עם רחובות ובניינים גדול בהרבה; אריח מחוץ לתחום הנתונים הוא כמה מאות בתים

def varint(b, i):
    r = s = 0
    while True:
        c = b[i]; i += 1; r |= (c & 0x7f) << s; s += 7
        if c < 0x80: return r, i

def zxy_to_id(z, x, y):
    acc = sum(4 ** k for k in range(z))  # אריחים בזומים הקודמים
    n = 1 << z; d = 0; s = n >> 1
    while s > 0:
        rx = 1 if x & s else 0; ry = 1 if y & s else 0
        d += s * s * ((3 * rx) ^ ry)
        if ry == 0:
            if rx == 1: x = n - 1 - x; y = n - 1 - y
            x, y = y, x
        s >>= 1
    return acc + d

def main(path):
    f = open(path, 'rb')
    h = f.read(127)
    assert h[:7] == b'PMTiles' and h[7] == 3, 'לא PMTiles v3'
    root_off, root_len, meta_off, meta_len, leaf_off, leaf_len, data_off, data_len = struct.unpack('<8Q', h[8:72])
    icomp = h[97]
    minlon, minlat, maxlon, maxlat = [v / 1e7 for v in struct.unpack('<4i', h[102:118])]
    print(f'bounds: lon {minlon:.3f}..{maxlon:.3f}  lat {minlat:.3f}..{maxlat:.3f}')
    def rd(off, ln):
        f.seek(off); b = f.read(ln)
        return gzip.decompress(b) if icomp == 2 else b
    def parse_dir(b):
        n, i = varint(b, 0); ids = []; last = 0
        for _ in range(n): d, i = varint(b, i); last += d; ids.append(last)
        rl = [];  ln = []; of = []
        for _ in range(n): v, i = varint(b, i); rl.append(v)
        for _ in range(n): v, i = varint(b, i); ln.append(v)
        for k in range(n):
            v, i = varint(b, i)
            of.append(of[k - 1] + ln[k - 1] if v == 0 and k > 0 else v - 1)
        return list(zip(ids, rl, ln, of))
    def find(tid):
        off, ln = root_off, root_len
        for _ in range(4):
            ents = parse_dir(rd(off, ln))
            lo, hi, best = 0, len(ents) - 1, None
            while lo <= hi:
                m = (lo + hi) // 2
                if ents[m][0] <= tid: best = ents[m]; lo = m + 1
                else: hi = m - 1
            if not best: return 0
            eid, rl, l, o = best
            if rl == 0: off, ln = leaf_off + o, l; continue
            return l if tid - eid < rl else 0
        return 0
    bad = 0
    for name, lat, lon in PLACES:
        z = 14; n = 1 << z
        x = int((lon + 180) / 360 * n)
        y = int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)
        size = find(zxy_to_id(z, x, y))
        ok = size >= MIN_BYTES
        bad += not ok
        print(('✓ ' if ok else '✗ ') + f'{name}: {size} bytes')
    if bad: print(f'{bad} מקומות בלי מפה מלאה'); sys.exit(1)

main(sys.argv[1])
