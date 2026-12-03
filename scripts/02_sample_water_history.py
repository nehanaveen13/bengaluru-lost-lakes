"""
Step 2: ask 40 years of satellite water records what sits under each flood spot.

No account or API key needed. The script reads two sets of free public map tiles:

  JRC Global Surface Water "transitions" (Pekel et al. 2016, Nature; Landsat, 1984-2021)
      every pixel says whether water was there, and whether it is still there
  Terrarium elevation tiles (Mapzen / AWS open data; SRTM in this region)
      height above sea level

For each clean BBMP flood spot, and for 1,000 random spots spread over the same part
of the city (the baseline), it records:

  ever_water        1 if water was seen within 150 m at any time from 1984 to 2021
  lost_water        1 if a pixel within 150 m was water and is not any more
  dist_to_water_m   distance to the nearest pixel that was ever water (capped at 2,000 m)
  rel_elev_m        spot height minus the average height within 500 m (negative = a dip)
  on_current_water  1 if the spot itself sits on water that still exists (dropped in step 3)

Tiles are read at zoom 13 (about 18.6 m per pixel at Bengaluru's latitude); the
water data underneath is 30 m Landsat.

Usage
  pip install requests pillow numpy pandas
  python scripts/02_sample_water_history.py

Writes outputs/point_metrics.csv and docs/data/point_metrics.js
"""
from pathlib import Path
from io import BytesIO
import json
import math

import numpy as np
import pandas as pd
import requests
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
CLEAN = ROOT / "data" / "bbmp_vulnerable_points_2020_clean.csv"
RANDOM_OUT = ROOT / "data" / "random_baseline_points.csv"
OUT_CSV = ROOT / "outputs" / "point_metrics.csv"
OUT_JS = ROOT / "docs" / "data" / "point_metrics.js"

Z = 13
WATER_URL = "https://storage.googleapis.com/global-surface-water/tiles2021/transitions/{z}/{x}/{y}.png"
ELEV_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"

NEAR_M = 150        # "on or next to" old water
DIST_CAP_M = 2000   # stop looking for water beyond this
ELEV_RING_M = 500   # neighbourhood used for "is this a dip?"
N_RANDOM = 1000
SEED = 42

# JRC transition classes and the colours the tiles use for them
PALETTE = {
    1: (0, 0, 221),       # permanent
    2: (34, 177, 76),     # new permanent
    3: (209, 45, 62),     # lost permanent
    4: (153, 217, 234),   # seasonal
    5: (181, 230, 29),    # new seasonal
    6: (230, 161, 170),   # lost seasonal
    7: (255, 127, 39),    # seasonal to permanent
    8: (255, 201, 14),    # permanent to seasonal
    9: (127, 127, 127),   # ephemeral permanent
    10: (195, 195, 195),  # ephemeral seasonal
}
LOST = {3, 6}
CURRENT = {1, 2, 4, 5, 7, 8}


# ---------- random baseline (same generator as the browser version) ----------

def mulberry32(seed):
    state = seed & 0xFFFFFFFF

    def imul(a, b):
        return (a * b) & 0xFFFFFFFF

    def rnd():
        nonlocal state
        state = (state + 0x6D2B79F5) & 0xFFFFFFFF
        t = state
        t = imul(t ^ (t >> 15), 1 | t)
        t = ((t + imul(t ^ (t >> 7), 61 | t)) & 0xFFFFFFFF) ^ t
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296

    return rnd


def convex_hull(pts):
    pts = sorted(set(pts))
    if len(pts) < 3:
        return pts

    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])

    lower, upper = [], []
    for p in pts:
        while len(lower) >= 2 and cross(lower[-2], lower[-1], p) <= 0:
            lower.pop()
        lower.append(p)
    for p in reversed(pts):
        while len(upper) >= 2 and cross(upper[-2], upper[-1], p) <= 0:
            upper.pop()
        upper.append(p)
    return lower[:-1] + upper[:-1]  # counter-clockwise


def inside(hull, p):
    n = len(hull)
    for i in range(n):
        a, b = hull[i], hull[(i + 1) % n]
        if (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) < 0:
            return False
    return True


def random_points(spots):
    hull = convex_hull([(lon, lat) for lat, lon in spots])
    lons, lats = [p[0] for p in hull], [p[1] for p in hull]
    rnd = mulberry32(SEED)
    out = []
    while len(out) < N_RANDOM:
        lon = min(lons) + rnd() * (max(lons) - min(lons))
        lat = min(lats) + rnd() * (max(lats) - min(lats))
        if inside(hull, (lon, lat)):
            out.append((lat, lon))
    return out


# ---------- tiles ----------

class Tiles:
    def __init__(self, url):
        self.url, self.cache = url, {}
        self.session = requests.Session()

    def tile(self, tx, ty):
        key = (tx, ty)
        if key not in self.cache:
            r = self.session.get(self.url.format(z=Z, x=tx, y=ty), timeout=30)
            if r.status_code == 404:
                self.cache[key] = np.zeros((256, 256, 4), dtype=np.uint8)
            else:
                r.raise_for_status()
                self.cache[key] = np.array(Image.open(BytesIO(r.content)).convert("RGBA"))
        return self.cache[key]

    def window(self, cx, cy, r):
        """Square of pixels (2r+1 on a side) centred on global pixel (cx, cy)."""
        out = np.zeros((2 * r + 1, 2 * r + 1, 4), dtype=np.uint8)
        x0, y0, x1, y1 = cx - r, cy - r, cx + r, cy + r
        for ty in range(y0 // 256, y1 // 256 + 1):
            for tx in range(x0 // 256, x1 // 256 + 1):
                t = self.tile(tx, ty)
                gx0, gy0 = max(x0, tx * 256), max(y0, ty * 256)
                gx1, gy1 = min(x1, tx * 256 + 255), min(y1, ty * 256 + 255)
                out[gy0 - y0:gy1 - y0 + 1, gx0 - x0:gx1 - x0 + 1] = \
                    t[gy0 - ty * 256:gy1 - ty * 256 + 1, gx0 - tx * 256:gx1 - tx * 256 + 1]
        return out


def global_px(lat, lon):
    n = 256 * 2 ** Z
    r = math.radians(lat)
    x = (lon + 180) / 360 * n
    y = (1 - math.log(math.tan(r) + 1 / math.cos(r)) / math.pi) / 2 * n
    return int(x), int(y)


def m_per_px(lat):
    return 156543.03392 * math.cos(math.radians(lat)) / 2 ** Z


PAL = np.array([PALETTE[k] for k in range(1, 11)], dtype=np.int32)


def water_classes(win):
    """0 = never water, otherwise the JRC transition class (nearest palette colour)."""
    rgb = win[..., :3].astype(np.int32)
    d2 = ((rgb[..., None, :] - PAL) ** 2).sum(-1)
    cls = d2.argmin(-1) + 1
    return np.where(win[..., 3] == 0, 0, cls)


def elevations(win):
    w = win.astype(np.float64)
    return w[..., 0] * 256 + w[..., 1] + w[..., 2] / 256 - 32768


def measure(lat, lon, water, elev):
    cx, cy = global_px(lat, lon)
    mpp = m_per_px(lat)
    near_r, cap_r, ring_r = NEAR_M / mpp, DIST_CAP_M / mpp, ELEV_RING_M / mpp

    R = int(math.ceil(cap_r))
    cls = water_classes(water.window(cx, cy, R))
    yy, xx = np.mgrid[-R:R + 1, -R:R + 1]
    d = np.hypot(xx, yy)
    is_water = (cls > 0) & (d <= cap_r)
    near = (cls > 0) & (d <= near_r)
    ever = int(near.any())
    lost = int((near & np.isin(cls, list(LOST))).any())
    dist = DIST_CAP_M if not is_water.any() else round(float(d[is_water].min()) * mpp, 1)
    on_current = int(cls[R, R] in CURRENT)

    Rr = int(math.ceil(ring_r))
    el = elevations(elev.window(cx, cy, Rr))
    yy, xx = np.mgrid[-Rr:Rr + 1, -Rr:Rr + 1]
    ring = el[np.hypot(xx, yy) <= ring_r]
    rel = round(float(el[Rr, Rr] - ring.mean()), 2)

    return dict(ever_water=ever, lost_water=lost, dist_to_water_m=dist,
                rel_elev_m=rel, on_current_water=on_current)


def main():
    df = pd.read_csv(CLEAN)
    df = df[df["qa_flag"] == "ok"]
    spots = list(zip(df["latitude"], df["longitude"]))
    rand = random_points(spots)
    pd.DataFrame([{"id": f"RAND-{i:04d}", "latitude": round(a, 6), "longitude": round(b, 6)}
                  for i, (a, b) in enumerate(rand)]).to_csv(RANDOM_OUT, index=False)

    water, elev = Tiles(WATER_URL), Tiles(ELEV_URL)
    rows = []
    jobs = [(pid, "hotspot", la, lo) for pid, la, lo in zip(df["point_id"], df["latitude"], df["longitude"])]
    jobs += [(f"RAND-{i:04d}", "random", la, lo) for i, (la, lo) in enumerate(rand)]
    for i, (pid, group, la, lo) in enumerate(jobs, 1):
        rows.append({"id": pid, "group": group, "latitude": la, "longitude": lo, **measure(la, lo, water, elev)})
        if i % 100 == 0:
            print(f"  {i}/{len(jobs)}")

    out = pd.DataFrame(rows)
    OUT_CSV.parent.mkdir(parents=True, exist_ok=True)
    out.to_csv(OUT_CSV, index=False)
    hot = out[out["group"] == "hotspot"].set_index("id")
    OUT_JS.write_text("window.SPOT_METRICS = " + json.dumps(
        hot[["ever_water", "lost_water", "dist_to_water_m", "rel_elev_m"]].to_dict(orient="index")
    ) + ";\n")
    print(f"wrote {OUT_CSV.relative_to(ROOT)} ({len(out)} rows) and {OUT_JS.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
