"""
Optional cross-check of step 2, run on Google Earth Engine at the data's native
30 m resolution instead of map tiles. Needs a free Earth Engine account.

For every clean BBMP flood spot, and for the same 1,000 random spots step 2 uses
(data/random_baseline_points.csv), this pulls from Google Earth Engine:

  ever_water       1 if Landsat saw water within 150 m at any time from 1984 to 2021
  lost_water       1 if any pixel within 150 m was water and is gone now
  max_occurrence   highest share of months water was seen within 150 m (0-100)
  dist_to_water_m  distance from the spot to the nearest pixel that was ever water
  rel_elev_m       spot elevation minus the average within 500 m (negative = a dip)
  on_current_water 1 if the spot itself sits on water that still exists (dropped later)

Data
  JRC Global Surface Water v1.4 (Pekel et al. 2016, Nature), 30 m, 1984-2021
  Copernicus GLO-30 DEM, 30 m

Setup (one time)
  pip install earthengine-api pandas
  earthengine authenticate
  You need a Google Cloud project registered for Earth Engine (free for
  non-commercial use): https://code.earthengine.google.com/register

Usage
  python scripts/optional_earth_engine_check.py --project YOUR_GCP_PROJECT_ID

Writes outputs/point_metrics_earth_engine.csv (compare it with outputs/point_metrics.csv).
Runs in Google Colab too: upload the repo, then run the same command.
"""
from pathlib import Path
import argparse

import ee
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
CLEAN = ROOT / "data" / "bbmp_vulnerable_points_2020_clean.csv"
OUT_CSV = ROOT / "outputs" / "point_metrics_earth_engine.csv"
RANDOM = ROOT / "data" / "random_baseline_points.csv"

BUFFER_M = 150          # how close counts as "on or next to" old water


def build_layers():
    gsw = ee.Image("JRC/GSW1_4/GlobalSurfaceWater")
    proj = gsw.select("occurrence").projection()

    occurrence = gsw.select("occurrence").unmask(0)
    ever = gsw.select("max_extent").unmask(0)
    transition = gsw.select("transition").unmask(0)
    # JRC transition classes: 3 = lost permanent, 6 = lost seasonal
    lost = transition.eq(3).Or(transition.eq(6))
    # water that still exists: permanent, new permanent, seasonal, new seasonal, and the two swaps
    current = transition.remap([1, 2, 4, 5, 7, 8], [1, 1, 1, 1, 1, 1], 0)

    # distance to the nearest pixel that was ever water, in metres
    dist = (
        ever
        .fastDistanceTransform(256, "pixels", "squared_euclidean")
        .sqrt()
        .multiply(ee.Image.pixelArea().sqrt())
        .reproject(proj)
        .rename("dist_to_water_m")
    )

    dem_col = ee.ImageCollection("COPERNICUS/DEM/GLO30").select("DEM")
    dem = dem_col.mosaic().setDefaultProjection(dem_col.first().projection())
    rel_elev = dem.subtract(
        dem.focalMean(radius=500, kernelType="circle", units="meters")
    ).rename("rel_elev_m")

    water_stack = ee.Image.cat([
        ever.rename("ever_water"),
        lost.rename("lost_water"),
        occurrence.rename("max_occurrence"),
    ])
    point_stack = ee.Image.cat([dist, rel_elev, current.rename("on_current_water")])
    return water_stack, point_stack


def to_fc(df, group):
    feats = [
        ee.Feature(ee.Geometry.Point([float(r.longitude), float(r.latitude)]), {"id": r.id, "group": group})
        for r in df.itertuples()
    ]
    return ee.FeatureCollection(feats)


def fetch(fc, water_stack, point_stack):
    buffered = fc.map(lambda f: f.buffer(BUFFER_M))
    w = (water_stack.reduceRegions(collection=buffered, reducer=ee.Reducer.max(), scale=30)
         .select(["id", "ever_water", "lost_water", "max_occurrence"], None, False)
         .getInfo())
    p = point_stack.reduceRegions(collection=fc, reducer=ee.Reducer.first(), scale=30).getInfo()
    w_rows = {f["properties"]["id"]: f["properties"] for f in w["features"]}
    rows = []
    for f in p["features"]:
        props = dict(f["properties"])
        props.update({k: v for k, v in w_rows[props["id"]].items() if k not in props})
        lon, lat = f["geometry"]["coordinates"]
        props["longitude"], props["latitude"] = lon, lat
        rows.append(props)
    return rows


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--project", required=True, help="Google Cloud project registered for Earth Engine")
    args = ap.parse_args()
    ee.Initialize(project=args.project)

    df = pd.read_csv(CLEAN)
    df = df[df["qa_flag"] == "ok"]
    print(f"{len(df)} clean flood spots")

    water_stack, point_stack = build_layers()
    hot = to_fc(df.rename(columns={"point_id": "id"}), "hotspot")
    rand = to_fc(pd.read_csv(RANDOM), "random")

    rows = fetch(hot, water_stack, point_stack) + fetch(rand, water_stack, point_stack)
    out = pd.DataFrame(rows)
    cols = ["id", "group", "latitude", "longitude", "ever_water", "lost_water",
            "max_occurrence", "dist_to_water_m", "rel_elev_m", "on_current_water"]
    out = out[cols]
    OUT_CSV.parent.mkdir(parents=True, exist_ok=True)
    out.to_csv(OUT_CSV, index=False)
    print(f"wrote {OUT_CSV.relative_to(ROOT)} ({len(out)} rows)")


if __name__ == "__main__":
    main()
