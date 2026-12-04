"""
Step 4: put named lost lakes on the map and measure how close BBMP's flood spots are.

These are lakes that news reports and the state's environment records say were
built over (bus stand, stadiums, layouts). Most disappeared before 1984, so the
satellite water layer cannot show them. Pins sit on the landmark built on top,
so locations are approximate.

Reads   data/lost_lakes.csv, data/bbmp_vulnerable_points_2020_clean.csv
Writes  docs/data/lost_lakes.js, outputs/lost_lakes_nearest_spots.csv

Usage:  python scripts/04_lost_lakes.py
"""
from pathlib import Path
import json
import math

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]


def km(a, b, c, d):
    p1, p2 = math.radians(a), math.radians(c)
    h = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(d - b) / 2) ** 2
    return 2 * 6371 * math.asin(math.sqrt(h))


def main():
    lakes = pd.read_csv(ROOT / "data" / "lost_lakes.csv")
    spots = pd.read_csv(ROOT / "data" / "bbmp_vulnerable_points_2020_clean.csv")
    spots = spots[spots["qa_flag"] == "ok"]

    rows = []
    for l in lakes.itertuples():
        d = [(km(l.latitude, l.longitude, s.latitude, s.longitude), s.location) for s in spots.itertuples()]
        d.sort()
        rows.append({
            "lake": l.lake, "now": l.now, "latitude": l.latitude, "longitude": l.longitude,
            "coord_precision": l.coord_precision, "source": l.source,
            "nearest_spot": d[0][1], "nearest_spot_km": round(d[0][0], 2),
            "spots_within_1km": sum(1 for x in d if x[0] <= 1.0),
        })
    out = pd.DataFrame(rows)
    out.to_csv(ROOT / "outputs" / "lost_lakes_nearest_spots.csv", index=False)
    (ROOT / "docs" / "data" / "lost_lakes.js").write_text(
        "window.LOST_LAKES = " + json.dumps(out.to_dict(orient="records"), ensure_ascii=False) + ";\n")
    print(out[["lake", "now", "nearest_spot", "nearest_spot_km", "spots_within_1km"]].to_string(index=False))


if __name__ == "__main__":
    main()
