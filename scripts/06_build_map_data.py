"""
Step 6: pack everything the map needs into one file.

Reads   the cleaned flood spots, data/lakes_1915.geojson, data/lakes_1915_hand.geojson, outputs/lakes_1915.csv, outputs/point_metrics.csv,
        outputs/lake_metrics.csv, outputs/results.json, data/flood_events.csv, data/city_boundary.json
Writes  docs/data/data.js

Usage:  python scripts/06_build_map_data.py
"""
from pathlib import Path
import json

import pandas as pd
from shapely.geometry import Point, Polygon

ROOT = Path(__file__).resolve().parents[1]
MLAT, MLON = 110620.0, 108500.0
STATUS = {"gone": 0, "shrunk": 1, "still": 2}


def main():
    listed = pd.read_csv(ROOT / "data" / "bbmp_vulnerable_points_2020_clean.csv")
    clean = listed[listed["qa_flag"] == "ok"].set_index("point_id")
    m = pd.read_csv(ROOT / "outputs" / "point_metrics.csv").merge(
        pd.read_csv(ROOT / "outputs" / "lake_metrics.csv").drop(columns=["group", "latitude", "longitude"]), on="id")
    m = m[m["on_current_water"] != 1]
    hot = m[m["group"] == "hotspot"].set_index("id")
    city = m[m["group"] == "city"]

    # tanks: outline plus what the map says about each one
    info = pd.read_csv(ROOT / "outputs" / "lakes_1915.csv").set_index("id")
    gj = json.loads((ROOT / "data" / "lakes_1915.geojson").read_text())
    by_hand = json.loads((ROOT / "data" / "lakes_1915_hand.geojson").read_text())
    spot_xy = [(pid, Point(clean.loc[pid, "longitude"] * MLON, clean.loc[pid, "latitude"] * MLAT)) for pid in hot.index]
    tanks, tank_of = [], {}
    for f in gj["features"] + by_hand["features"]:
        tid = f["properties"]["id"]
        r = info.loc[tid]
        ring = [[round(lat, 5), round(lon, 5)] for lon, lat in f["geometry"]["coordinates"][0][:-1]]
        poly = Polygon([(lon * MLON, lat * MLAT) for lat, lon in ring]).buffer(0)
        d = sorted((poly.distance(p), pid) for pid, p in spot_xy)
        for dist, pid in d:
            if dist == 0 and r["status"] != "still":
                tank_of[pid] = len(tanks)
        tanks.append({"id": tid, "name": "" if pd.isna(r["name"]) else r["name"], "now": "" if pd.isna(r["now"]) else r["now"],
                      "ha": float(r["area_ha"]), "st": STATUS[r["status"]], "w": round(100 * float(r["water_now"])),
                      "wet": round(100 * float(r["drawn_as_water"])), "yr": int(r["sheet_year"]), "in": int(bool(r["in_city"])),
                      "c": [round(float(r["lat"]), 5), round(float(r["lon"]), 5)], "r": ring,
                      "near": [d[0][1], int(round(d[0][0]))], "n150": sum(1 for x in d if x[0] <= 150),
                      "hand": int(f["properties"].get("traced") == "by hand"), "t": int(r["tour"])})

    spots = []
    for pid, r in hot.iterrows():
        c = clean.loc[pid]
        spots.append({"id": pid, "name": c["location"], "zone": c["zone"], "severe": int(c["severity"] == "severe"),
                      "lat": round(float(c["latitude"]), 6), "lon": round(float(c["longitude"]), 6),
                      "rel": float(r["rel_500"]), "valley": float(r["smooth_150_1000"]), "dist": int(r["dist_to_water_m"]),
                      "tk": int(r["dist_lost_m"]), "bed": tank_of.get(pid, -1),
                      "note": "" if pd.isna(c["remarks"]) else c["remarks"]})
    data = {
        "spots": spots,
        # random city points: [lat, lon, height vs surroundings, distance to satellite water, distance to a lost tank]
        "random": [[round(r.latitude, 5), round(r.longitude, 5), float(r.rel_500), int(r.dist_to_water_m), int(r.dist_lost_m)] for r in city.itertuples()],
        "tanks": tanks,
        "events": pd.read_csv(ROOT / "data" / "flood_events.csv").to_dict(orient="records"),
        "city": [[lat, lon] for lon, lat in json.loads((ROOT / "data" / "city_boundary.json").read_text())],
        "results": json.loads((ROOT / "outputs" / "results.json").read_text()),
        "shift": gj["properties"]["datum_shift_m"],
        "n_listed": int(len(listed)),
        "n_unplaced": int(listed["qa_flag"].isin(["missing_coords", "outside_city", "zone_mismatch"]).sum()),
    }
    out = ROOT / "docs" / "data" / "data.js"
    out.write_text("window.DATA = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n")
    on_bed = [s["name"] for s in spots if s["bed"] >= 0]
    print(f"wrote {out.relative_to(ROOT)}: {len(spots)} flood spots, {len(data['random'])} random points, {len(tanks)} tank outlines, {out.stat().st_size // 1024} KB")
    print(f"flood spots standing on a gone or shrunk tank: {len(on_bed)}: {on_bed}")


if __name__ == "__main__":
    main()
