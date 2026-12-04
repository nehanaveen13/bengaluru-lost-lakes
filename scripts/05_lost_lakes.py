"""
Step 5: named lost lakes, and how close BBMP's flood spots are to them.

These are lakes that news reports and the state's environment records say were
built over (a bus stand, stadiums, layouts). Most disappeared before 1984, so the
satellite water layer cannot show them. Each pin sits at the OpenStreetMap location
of the landmark standing there today.

For a fair reading, the same question is asked of ordinary places: of the random
city points (step 3) that fall in the same central part of town as the lakes, how
many have a flood spot within 1 km?

Reads   data/lost_lakes.csv, data/bbmp_vulnerable_points_2020_clean.csv, outputs/point_metrics.csv
Writes  outputs/lost_lakes_nearest_spots.csv, outputs/lost_lakes.json

Usage:  python scripts/05_lost_lakes.py
"""
from pathlib import Path
import json
import math

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
PAD_DEG = 0.009   # about 1 km


def km(a, b, c, d):
    p1, p2 = math.radians(a), math.radians(c)
    h = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(d - b) / 2) ** 2
    return 2 * 6371 * math.asin(math.sqrt(h))


def main():
    lakes = pd.read_csv(ROOT / "data" / "lost_lakes.csv")
    spots = pd.read_csv(ROOT / "data" / "bbmp_vulnerable_points_2020_clean.csv")
    spots = spots[spots["qa_flag"] == "ok"]
    city = pd.read_csv(ROOT / "outputs" / "point_metrics.csv")
    city = city[(city["group"] == "city") & (city["on_current_water"] != 1)]

    def near(lat, lon):
        d = sorted((km(lat, lon, s.latitude, s.longitude), s.location) for s in spots.itertuples())
        return d[0][1], round(d[0][0], 2), sum(1 for x in d if x[0] <= 1.0)

    rows = []
    for l in lakes.itertuples():
        name, dist, n = near(l.latitude, l.longitude)
        rows.append({"lake": l.lake, "now": l.now, "latitude": l.latitude, "longitude": l.longitude,
                     "coord_precision": l.coord_precision, "source": l.source,
                     "nearest_spot": name, "nearest_spot_km": dist, "spots_within_1km": n})
    out = pd.DataFrame(rows)
    out.to_csv(ROOT / "outputs" / "lost_lakes_nearest_spots.csv", index=False)

    box = city[city["latitude"].between(lakes["latitude"].min() - PAD_DEG, lakes["latitude"].max() + PAD_DEG)
               & city["longitude"].between(lakes["longitude"].min() - PAD_DEG, lakes["longitude"].max() + PAD_DEG)]
    base = [near(p.latitude, p.longitude)[2] > 0 for p in box.itertuples()]
    summary = {"n_lakes": len(out), "lakes_with_spot_within_1km": int((out["spots_within_1km"] > 0).sum()),
               "baseline_n": len(base), "baseline_pct": round(100 * sum(base) / len(base)),
               "lakes": rows}
    (ROOT / "outputs" / "lost_lakes.json").write_text(json.dumps(summary, indent=2, ensure_ascii=False) + "\n")
    print(out[["lake", "now", "nearest_spot", "nearest_spot_km", "spots_within_1km"]].to_string(index=False))
    print(f"\n{summary['lakes_with_spot_within_1km']} of {len(out)} lost lakes have a flood spot within 1 km; "
          f"so do {summary['baseline_pct']}% of {len(base)} random points in the same part of the city")


if __name__ == "__main__":
    main()
