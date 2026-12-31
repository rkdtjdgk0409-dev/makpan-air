"""숙소 지도에 쓰는 도시 그림(src/maps/<공항 코드>.json)을 공개 지도 자료로 그려요.

    python3 -m venv /tmp/map && /tmp/map/bin/pip install requests pyarrow shapely
    /tmp/map/bin/python scripts/map.py DAD 15.94 108.12 16.16 108.36    # 공항 코드, 남쪽 위도, 서쪽 경도, 북쪽 위도, 동쪽 경도

자료는 Overture Maps(https://docs.overturemaps.org)이고 대부분 OpenStreetMap에서 와요. ODbL이라 화면에 출처를 적어야 해요(src/StayMap.tsx).
"""
import io, json, math, re, sys
from concurrent.futures import ThreadPoolExecutor
import pyarrow.compute as pc, pyarrow.parquet as pq, requests
from shapely import affinity, from_wkb
from shapely.geometry import box
from shapely.ops import linemerge, unary_union

RELEASE, HOST, UNIT = '2026-12-16.0', 'https://overturemaps-us-west-2.s3.amazonaws.com/', 5  # 그림의 1은 5m
code, (S, W, N, E) = sys.argv[1], map(float, sys.argv[2:6])
http = requests.Session()
http.mount('https://', requests.adapters.HTTPAdapter(pool_maxsize=24, max_retries=3))


class Remote(io.RawIOBase):
    """큰 파일에서 필요한 자리만 받아요."""
    def __init__(self, key, size): self.url, self.size, self.at = HOST + key, int(size), 0
    def seekable(self): return True
    def readable(self): return True
    def tell(self): return self.at
    def seek(self, to, whence=0):
        self.at = to + (0, self.at, self.size)[whence]
        return self.at
    def read(self, n=-1):
        n = self.size - self.at if n < 0 else n
        if not n: return b''
        r = http.get(self.url, headers={'Range': f'bytes={self.at}-{self.at + n - 1}'}, timeout=60)
        r.raise_for_status()
        self.at += len(r.content)
        return r.content


def fetch(theme, kind):
    """이 도시에 걸치는 것만 [모양, 정보]로 받아요."""
    listing = http.get(f'{HOST}?list-type=2&prefix=release/{RELEASE}/theme={theme}/type={kind}/', timeout=30).text
    def groups(file):
        meta = pq.ParquetFile(Remote(*file)).metadata
        at = {meta.row_group(0).column(i).path_in_schema: i for i in range(meta.num_columns)}
        def near(g):
            side = lambda name: meta.row_group(g).column(at['bbox.' + name]).statistics
            return side('xmin').min <= E and side('xmax').max >= W and side('ymin').min <= N and side('ymax').max >= S
        return [(file, g) for g in range(meta.num_row_groups) if near(g)]
    def rows(job):
        t = pq.ParquetFile(Remote(*job[0])).read_row_group(job[1])
        b = {k: t['bbox'].combine_chunks().field(k) for k in ('xmin', 'xmax', 'ymin', 'ymax')}
        near = pc.and_(pc.and_(pc.less_equal(b['xmin'], E), pc.greater_equal(b['xmax'], W)), pc.and_(pc.less_equal(b['ymin'], N), pc.greater_equal(b['ymax'], S)))
        return t.filter(near).select([c for c in ('geometry', 'subtype', 'class') if c in t.column_names]).to_pylist()
    with ThreadPoolExecutor(16) as pool:
        jobs = sum(pool.map(groups, re.findall(r'<Key>([^<]+)</Key>.*?<Size>(\d+)</Size>', listing)), [])
        found = [(from_wkb(r['geometry']).intersection(FRAME), r) for l in pool.map(rows, jobs) for r in l]
    print(kind, len(found), flush=True)
    return [(g, r) for g, r in found if not g.is_empty]


FRAME = box(W, S, E, N)
KY, KX = 110574 / UNIT, 111320 * math.cos(math.radians((N + S) / 2)) / UNIT
flat = lambda g: affinity.affine_transform(g, [KX, 0, 0, -KY, -W * KX, N * KY])
parts = lambda g, kind: [g] if g.geom_type == kind else [p for q in getattr(g, 'geoms', []) for p in parts(q, kind)]


def path(points, close):
    """처음 점 뒤로는 앞 점에서 움직인 만큼만 적어요."""
    out = []
    for p in ((round(x), round(y)) for x, y in points):
        if not out or p != out[-1]: out.append(p)
    if close and out[0] == out[-1]: out.pop()
    if len(out) < (3 if close else 2): return ''
    moves = [f'{b[0] - a[0]} {b[1] - a[1]}' for a, b in zip(out, out[1:])]
    return re.sub(r' (?=-)', '', f'M{out[0][0]} {out[0][1]}l{" ".join(moves)}') + ('z' if close else '')


def area(shapes, tolerance, least=60):
    whole = unary_union([flat(g.buffer(1e-6)) for g in shapes]).simplify(tolerance)
    return ''.join(path(p.exterior.coords, True) + ''.join(path(i.coords, True) for i in p.interiors) for p in parts(whole, 'Polygon') if p.area >= least)


def roads(shapes, least=300):
    """이어진 길이 least보다 짧은 토막 길은 빼요."""
    lines = [l for g in shapes for l in parts(flat(g), 'LineString')]
    webs = [w for w in parts(unary_union([l.buffer(3) for l in lines]), 'Polygon') if sum(l.length for l in lines if w.intersects(l)) >= least]
    kept = linemerge([l for l in lines if any(w.intersects(l) for w in webs)])
    return ''.join(path(l.simplify(3).coords, False) for l in parts(kept, 'LineString') if l.length > 6)


km2 = lambda g: g.area * 110.574 * 111.32 * math.cos(math.radians((N + S) / 2))
land, water, infra, use, ways = fetch('base', 'land'), fetch('base', 'water'), fetch('base', 'infrastructure'), fetch('base', 'land_use'), fetch('transportation', 'segment')
pick = lambda rows, *names, least=0: [g for g, r in rows if r['class'] in names and km2(g) >= least]
faces = lambda shapes: [p for g in shapes for p in parts(g, 'Polygon')]
airport = faces(pick(infra, 'international_airport'))
way = lambda *names: [g for g, r in ways if r['subtype'] == 'road' and r['class'] in names]
main, road = way('motorway', 'trunk', 'primary'), way('secondary')
chart = {
    'origin': [N, W], 'scale': [round(KY, 2), round(KX, 2)], 'size': [round((E - W) * KX), round((N - S) * KY)],
    'land': area(faces(pick(land, 'land', 'island', 'islet')), 2.5),
    'green': area(faces(pick(land, 'forest', 'wood', least=.05) + pick(use, 'park', 'nature_reserve', least=.05)), 6, 600),
    'sand': area(faces(pick(land, 'beach', 'sand')), 1.6),
    'water': area([p for g, r in water if r['subtype'] in ('river', 'lake', 'water', 'pond', 'canal') and r['class'] != 'swimming_pool' and km2(g) >= .03 for p in parts(g, 'Polygon')], 2.5),
    'airport': area(airport, 3),
    'runway': ''.join(path(flat(l).simplify(2).coords, False) for g in pick(infra, 'runway') if any(g.intersects(a) for a in airport) for l in parts(g, 'LineString')),
    'main': roads(main), 'road': roads(road),
}
with open(f'src/maps/{code}.json', 'w') as f: json.dump(chart, f, separators=(',', ':'))
print({k: len(v) for k, v in chart.items() if isinstance(v, str)})
