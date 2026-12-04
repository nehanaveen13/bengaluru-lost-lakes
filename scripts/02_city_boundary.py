"""
Step 2: build the city limits.

Merges BBMP's ward polygons (DataMeet, Municipal Spatial Data) into one outline
and simplifies it. The outline is drawn on the map and is the area the random
baseline points are drawn from in step 3.

Writes  data/city_boundary.json   ([longitude, latitude] pairs)

Usage
  pip install shapely requests
  python scripts/02_city_boundary.py
"""
from pathlib import Path
import json

import requests
from shapely.geometry import Polygon, shape
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parents[1]
URL = "https://raw.githubusercontent.com/datameet/Municipal_Spatial_Data/master/Bangalore/BBMP.geojson"


def main():
    wards = requests.get(URL, timeout=60).json()["features"]
    # a tiny buffer closes slivers between neighbouring wards before merging
    city = unary_union([shape(f["geometry"]).buffer(0.0003) for f in wards]).buffer(-0.0003)
    if city.geom_type == "MultiPolygon":
        city = max(city.geoms, key=lambda g: g.area)
    city = Polygon(city.simplify(0.0004, preserve_topology=True).exterior)
    coords = [[round(x, 5), round(y, 5)] for x, y in city.exterior.coords]
    (ROOT / "data" / "city_boundary.json").write_text(json.dumps(coords, separators=(",", ":")) + "\n")
    print(f"{len(wards)} wards merged into one outline of {len(coords)} points")


if __name__ == "__main__":
    main()
