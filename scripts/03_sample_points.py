"""
Step 3: measure the ground and the water history around every point.

No account or API key needed. The script reads two sets of free public map tiles:

  JRC Global Surface Water "transitions" (Pekel et al. 2016, Nature; Landsat, 1984-2021)
      every pixel says whether water was ever there, and whether it still is
  Terrarium elevation tiles (Mapzen / AWS open data; SRTM in this region)
      height above sea level

Three groups of points are measured:

  hotspot   BBMP's clean flood spots
  city      1,000 random points inside BBMP's city limits (the baseline)
  matched   4 random points 300 to 1,500 m from each flood spot (same-neighbourhood
            controls; only their height is measured)

Columns written
  ever_water        1 if water was seen within 150 m at any time from 1984 to 2021
  lost_water        1 if a pixel within 150 m was water and is not any more
  dist_to_water_m   distance to the nearest pixel that was ever water (capped at 2,000 m)
  on_current_water  1 if the point itself sits on water that still exists (dropped later)
  rel_250/500/1000  point height minus the average height within 250 / 500 / 1,000 m
                    (negative = a dip). rel_500 is the headline measure.
  smooth_150_1000   average height within 150 m minus the average within 1,000 m.
                    Averaging first irons out single buildings and road cuts.

Tiles are read at zoom 13 (about 18.6 m per pixel here); the data underneath is 30 m.
docs/tools/measure.js is the same code in JavaScript, for running in a browser.

Usage
  pip install -r requirements.txt
  python scripts/03_sample_points.py

Writes outputs/point_metrics.csv and docs/tools/points.json (the list of points, so the
browser version at docs/tools/measure.html measures exactly the same places).
Add --points-only to write just the list.
"""
from io import BytesIO
from pathlib import Path
import json
import math

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
CLEAN = ROOT / "data" / "bbmp_vulnerable_points_2020_clean.csv"
BOUNDARY = ROOT / "data" / "city_boundary.json"
OUT_CSV = ROOT / "outputs" / "point_metrics.csv"

Z = 13
MPP = 18.62            # metres per pixel at zoom 13 at Bengaluru's latitude
NEAR_M, CAP_M = 150, 2000
RADII = [150, 250, 500, 1000]
N_CITY, SEED_CITY = 1000, 42
K_MATCHED, SEED_MATCHED = 4, 7
WATER_URL = "https://storage.googleapis.com/global-surface-water/tiles2021/transitions/{z}/{x}/{y}.png"
ELEV_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"

# JRC transition classes 1..10 and the colours the tiles use for them
PAL = np.array([(0, 0, 221), (34, 177, 76), (209, 45, 62), (153, 217, 234), (181, 230, 29),
                (230, 161, 170), (255, 127, 39), (255, 201, 14), (127, 127, 127), (195, 195, 195)], dtype=np.int64)
LOST = [3, 6]                    # lost permanent, lost seasonal
CURRENT = [1, 2, 4, 5, 7, 8]     # water that still exists


# ---------- reproducible random points (same generator as measure.js) ----------

def mulberry32(seed):
    state = seed & 0xFFFFFFFF
    M = 0xFFFFFFFF

    def rnd():
        nonlocal state
        state = (state + 0x6D2B79F5) & M
        t = state
        t = ((t ^ (t >> 15)) * (1 | t)) & M
        t = ((t + (((t ^ (t >> 7)) * (61 | t)) & M)) & M) ^ t
        return ((t ^ (t >> 14)) & M) / 4294967296

    return rnd


def in_polygon(poly, x, y):
    inside = False
    j = len(poly) - 1
    for i in range(len(poly)):
        xi, yi = poly[i]
        xj, yj = poly[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside


def random_in_polygon(poly, n, seed):
    xs, ys = [p[0] for p in poly], [p[1] for p in poly]
    x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
    rnd, out = mulberry32(seed), []
    while len(out) < n:
        lon = x0 + rnd() * (x1 - x0)
        lat = y0 + rnd() * (y1 - y0)
        if in_polygon(poly, lon, lat):
            out.append((lat, lon))
    return out


def matched_controls(spots, k, seed):
    rnd, out = mulberry32(seed), []
    for lat0, lon0 in spots:
        made = 0
        while made < k:
            dx = (rnd() * 2 - 1) * 1500
            dy = (rnd() * 2 - 1) * 1500
            r2 = dx * dx + dy * dy
            if r2 < 90000 or r2 > 2250000:
                continue
            out.append((lat0 + dy / 111320, lon0 + dx / 108480))
            made += 1
    return out


# ---------- tiles ----------

class Tiles:
    """Fetches PNG tiles and hands back raw pixels. Missing tiles count as empty."""

    def __init__(self, url):
        import requests
        self.url, self.cache, self.session = url, {}, requests.Session()

    def tile(self, tx, ty):
        from PIL import Image
        if (tx, ty) not in self.cache:
            r = self.session.get(self.url.format(z=Z, x=tx, y=ty), timeout=30)
            if r.status_code in (403, 404):
                self.cache[(tx, ty)] = np.zeros((256, 256, 4), dtype=np.uint8)
            else:
                r.raise_for_status()
                self.cache[(tx, ty)] = np.array(Image.open(BytesIO(r.content)).convert("RGBA"))
        return self.cache[(tx, ty)]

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
    r = lat * math.pi / 180
    return (math.floor((lon + 180) / 360 * n),
            math.floor((1 - math.log(math.tan(r) + 1 / math.cos(r)) / math.pi) / 2 * n))


def water_classes(win):
    """0 = never water, otherwise the JRC transition class (nearest palette colour)."""
    rgb = win[..., :3].astype(np.int64)
    cls = ((rgb[..., None, :] - PAL) ** 2).sum(-1).argmin(-1) + 1
    return np.where(win[..., 3] == 0, 0, cls)


def r10(v):
    return math.floor(v * 10 + 0.5) / 10


def measure_water(lat, lon, water):
    cx, cy = global_px(lat, lon)
    R = math.ceil(CAP_M / MPP)
    cls = water_classes(water.window(cx, cy, R))
    yy, xx = np.mgrid[-R:R + 1, -R:R + 1]
    d2 = xx * xx + yy * yy
    wet = (cls > 0) & (d2 <= (CAP_M / MPP) ** 2)
    near = wet & (d2 <= (NEAR_M / MPP) ** 2)
    best = int(d2[wet].min()) if wet.any() else -1
    return {
        "ever_water": int(near.any()),
        "lost_water": int((near & np.isin(cls, LOST)).any()),
        "dist_to_water_m": CAP_M if best < 0 else min(CAP_M, math.floor(math.sqrt(best) * MPP + 0.5)),
        "on_current_water": int(cls[R, R] in CURRENT),
    }


def measure_terrain(lat, lon, elev):
    cx, cy = global_px(lat, lon)
    R = math.ceil(1000 / MPP)
    w = elev.window(cx, cy, R).astype(np.float64)
    el = w[..., 0] * 256 + w[..., 1] + w[..., 2] / 256 - 32768
    yy, xx = np.mgrid[-R:R + 1, -R:R + 1]
    d2 = xx * xx + yy * yy
    # heights are multiples of 1/256, so these sums are exact in any order
    mean = [float(el[d2 <= (r / MPP) ** 2].sum()) / int((d2 <= (r / MPP) ** 2).sum()) for r in RADII]
    c0 = float(el[R, R])
    return {
        "elev_m": r10(c0),
        "rel_250": r10(c0 - mean[1]), "rel_500": r10(c0 - mean[2]), "rel_1000": r10(c0 - mean[3]),
        "smooth_150_1000": r10(mean[0] - mean[3]),
    }


COLUMNS = ["id", "group", "latitude", "longitude", "ever_water", "lost_water", "dist_to_water_m",
           "on_current_water", "rel_250", "rel_500", "rel_1000", "smooth_150_1000"]


def build_points():
    """Every point to measure, as (id, group, lat, lon), in a fixed order."""
    df = pd.read_csv(CLEAN)
    df = df[df["qa_flag"] == "ok"]
    spots = list(zip(df["latitude"], df["longitude"]))
    poly = json.loads(BOUNDARY.read_text())
    pts = [(pid, "hotspot", la, lo) for pid, (la, lo) in zip(df["point_id"], spots)]
    pts += [(f"CITY-{i:04d}", "city", la, lo) for i, (la, lo) in enumerate(random_in_polygon(poly, N_CITY, SEED_CITY))]
    ctrl = matched_controls(spots, K_MATCHED, SEED_MATCHED)
    pts += [(f"CTRL-{i // K_MATCHED:03d}-{i % K_MATCHED}", "matched", la, lo) for i, (la, lo) in enumerate(ctrl)]
    return pts


def measure_all(points, water, elev, progress=True):
    rows = []
    for i, (pid, group, la, lo) in enumerate(points, 1):
        row = {"id": pid, "group": group, "latitude": f"{la:.6f}", "longitude": f"{lo:.6f}"}
        w = measure_water(la, lo, water)
        if group == "matched":   # controls are only used for the height comparison
            row["on_current_water"] = w["on_current_water"]
            row["rel_500"] = measure_terrain(la, lo, elev)["rel_500"]
        else:
            row.update(w)
            row.update(measure_terrain(la, lo, elev))
        rows.append(row)
        if progress and i % 200 == 0:
            print(f"  {i}/{len(points)}")
    df = pd.DataFrame(rows, columns=COLUMNS)
    for col in ("ever_water", "lost_water", "dist_to_water_m", "on_current_water"):
        df[col] = df[col].astype("Int64")     # whole numbers, blank where not measured
    return df


def main():
    import sys
    points = build_points()
    (ROOT / "docs" / "tools" / "points.json").write_text(json.dumps(points, separators=(",", ":")) + "\n")
    if "--points-only" in sys.argv:
        print(f"wrote docs/tools/points.json ({len(points)} points)")
        return
    out = measure_all(points, Tiles(WATER_URL), Tiles(ELEV_URL))
    OUT_CSV.parent.mkdir(parents=True, exist_ok=True)
    out.to_csv(OUT_CSV, index=False)
    print(f"wrote {OUT_CSV.relative_to(ROOT)} ({len(out)} rows)")


if __name__ == "__main__":
    main()
