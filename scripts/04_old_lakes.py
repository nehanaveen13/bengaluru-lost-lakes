"""
Step 4: the lakes of 1915, and how far every point is from one.

Input:  data/lakes_1915.geojson       (made by docs/tools/oldlakes.html from Survey of India sheets)
        data/lakes_1915_hand.geojson  (lakes the sheet names in print that the rules cannot see, traced by hand)
        data/lost_lakes.csv      (eleven lost lakes named in news reports, used only as labels)
        outputs/point_metrics.csv
Output: outputs/lakes_1915.csv   (one row per tank: size, status, name)
        outputs/lake_metrics.csv (one row per point: distance to the nearest tank of each kind)

A tank is called
    gone    if under 10% of its 1915 outline is water today,
    shrunk  if 10% to 50% is,
    still   if at least half is.
"Water today" means inside an OpenStreetMap water body or classed as current water in the
JRC satellite record, whichever says yes.
"""
import json
from pathlib import Path

import numpy as np
import pandas as pd
from shapely.geometry import Point, Polygon, shape
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parents[1]
GONE, SHRUNK = 0.10, 0.50
CAP_M = 2000
NAME_WITHIN_M = 400

# metres per degree at Bengaluru's latitude, the same constants the browser code uses
MLAT, MLON = 110620.0, 108500.0


def to_m(geom):
    """Scale a lon/lat shape to metres (a local flat grid is fine over 40 km)."""
    if geom.geom_type == "Polygon":
        return Polygon([(x * MLON, y * MLAT) for x, y in geom.exterior.coords])
    return Point(geom.x * MLON, geom.y * MLAT)


def status(water_now):
    return "gone" if water_now < GONE else "shrunk" if water_now < SHRUNK else "still"


def load_lakes():
    gj = json.loads((ROOT / "data" / "lakes_1915.geojson").read_text())
    by_hand = json.loads((ROOT / "data" / "lakes_1915_hand.geojson").read_text())
    city = Polygon(json.loads((ROOT / "data" / "city_boundary.json").read_text()))
    rows = []
    for f in gj["features"] + by_hand["features"]:
        p = {"traced": "", **f["properties"]}
        g = shape(f["geometry"])
        if not g.is_valid:
            g = g.buffer(0)
        if g.geom_type == "MultiPolygon":       # a self-touching outline; keep its largest piece
            g = max(g.geoms, key=lambda q: q.area)
        rows.append({**p, "geom": g, "geom_m": to_m(g), "in_city": city.contains(Point(p["lon"], p["lat"]))})
    lakes = pd.DataFrame(rows)

    # A tank that straddles two sheets arrives as two outlines with one group number.
    # Give the whole tank one status, from its combined area.
    w = lakes.groupby("group").apply(lambda d: np.average(d.water_now, weights=d.area_ha))
    lakes["tank_water_now"] = lakes.group.map(w)
    lakes["status"] = lakes.tank_water_now.map(status)

    # Labels: today's name from OpenStreetMap, or the name a news report gives a lost lake.
    lakes["name"] = lakes.name_today.fillna("")
    lakes["now"] = ""
    lakes["tour"] = -1          # position in the site's tour of named lost lakes
    named = pd.read_csv(ROOT / "data" / "lost_lakes.csv")
    for r in named.itertuples():
        pt = to_m(Point(r.longitude, r.latitude))
        d = lakes.geom_m.map(lambda g: g.distance(pt))
        i = d.idxmin()
        if d[i] <= NAME_WITHIN_M and lakes.at[i, "status"] != "still":
            lakes.loc[lakes.group == lakes.at[i, "group"], ["name", "now", "tour"]] = [r.lake, r.now, r.Index]
    return lakes, gj.get("properties", {})


def main():
    lakes, meta = load_lakes()
    kinds = {
        "any": unary_union(list(lakes.geom_m)),
        "gone": unary_union(list(lakes.geom_m[lakes.status == "gone"])),
        "shrunk": unary_union(list(lakes.geom_m[lakes.status == "shrunk"])),
        "still": unary_union(list(lakes.geom_m[lakes.status == "still"])),
    }
    kinds["lost"] = unary_union([kinds["gone"], kinds["shrunk"]])      # gone or mostly gone

    pts = pd.read_csv(ROOT / "outputs" / "point_metrics.csv")
    out = pts[["id", "group", "latitude", "longitude"]].copy()
    xy = [Point(lon * MLON, lat * MLAT) for lat, lon in zip(pts.latitude, pts.longitude)]
    for k, g in kinds.items():
        out[f"dist_{k}_m"] = [int(min(CAP_M, round(g.distance(p)))) for p in xy]
    out.to_csv(ROOT / "outputs" / "lake_metrics.csv", index=False)

    cols = ["id", "group", "sheet", "sheet_year", "lat", "lon", "area_ha", "drawn_as_water", "water_now", "water_now_osm",
            "water_now_satellite", "lost_since_1984_satellite", "status", "name", "now", "in_city", "traced", "tour"]
    lakes[cols].to_csv(ROOT / "outputs" / "lakes_1915.csv", index=False)

    tanks = lakes.groupby("group").agg(area=("area_ha", "sum"), status=("status", "first"), in_city=("in_city", "max"))
    inside = tanks[tanks.in_city]
    print(f"{len(tanks)} tanks in or within 2.2 km of the city, {len(inside)} of them inside it")
    for s in ["gone", "shrunk", "still"]:
        d = inside[inside.status == s]
        print(f"  {s:6s} {len(d):4d} tanks  {d.area.sum():7.0f} ha")
    print("named lost lakes matched:", sorted(set(lakes.name[lakes.now != ""])))
    print("traced by hand:", list(lakes.id[lakes.traced != ""]))
    print("datum shift used (m):", meta.get("datum_shift_m"))


if __name__ == "__main__":
    main()
