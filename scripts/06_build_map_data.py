"""
Step 6: pack everything the map needs into one file.

Reads   the cleaned flood spots, outputs/point_metrics.csv, results.json, lost_lakes.json,
        data/flood_events.csv, data/city_boundary.json
Writes  docs/data/data.js

Usage:  python scripts/06_build_map_data.py
"""
from pathlib import Path
import json

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]


def main():
    listed = pd.read_csv(ROOT / "data" / "bbmp_vulnerable_points_2020_clean.csv")
    clean = listed[listed["qa_flag"] == "ok"].set_index("point_id")
    m = pd.read_csv(ROOT / "outputs" / "point_metrics.csv")
    m = m[m["on_current_water"] != 1]
    hot = m[m["group"] == "hotspot"].set_index("id")
    city = m[m["group"] == "city"]

    spots = []
    for pid, r in hot.iterrows():
        c = clean.loc[pid]
        spots.append({"id": pid, "name": c["location"], "zone": c["zone"], "severe": int(c["severity"] == "severe"),
                      "lat": round(float(c["latitude"]), 6), "lon": round(float(c["longitude"]), 6),
                      "rel": float(r["rel_500"]), "valley": float(r["smooth_150_1000"]), "dist": int(r["dist_to_water_m"]),
                      "note": "" if pd.isna(c["remarks"]) else c["remarks"]})
    data = {
        "spots": spots,
        # random city points: [lat, lon, height vs surroundings, distance to water]
        "random": [[round(r.latitude, 5), round(r.longitude, 5), float(r.rel_500), int(r.dist_to_water_m)] for r in city.itertuples()],
        "lakes": json.loads((ROOT / "outputs" / "lost_lakes.json").read_text()),
        "events": pd.read_csv(ROOT / "data" / "flood_events.csv").to_dict(orient="records"),
        "city": [[lat, lon] for lon, lat in json.loads((ROOT / "data" / "city_boundary.json").read_text())],
        "results": json.loads((ROOT / "outputs" / "results.json").read_text()),
        "n_listed": int(len(listed)),
        "n_unplaced": int(listed["qa_flag"].isin(["missing_coords", "outside_city", "zone_mismatch"]).sum()),
    }
    out = ROOT / "docs" / "data" / "data.js"
    out.write_text("window.DATA = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n")
    print(f"wrote {out.relative_to(ROOT)}: {len(spots)} flood spots, {len(data['random'])} random points, {out.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
