"""
Tests for the measuring code, on made-up tiles with known answers.

Run:  python -m pytest tests/        (or: python tests/test_measure.py)

The last test runs docs/tools/measure.js under Node on the same made-up tiles and
checks that the JavaScript and Python versions agree to the last digit. It is skipped
if Node is not installed.
"""
from pathlib import Path
import importlib.util
import json
import math
import shutil
import subprocess

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("sample", ROOT / "scripts" / "03_sample_points.py")
S = importlib.util.module_from_spec(spec)
spec.loader.exec_module(S)

LAT, LON = 12.9716, 77.5946


class FakeTiles:
    """A world defined by a function of global pixel coordinates."""

    def __init__(self, fn):
        self.fn = fn

    def window(self, cx, cy, r):
        yy, xx = np.mgrid[cy - r:cy + r + 1, cx - r:cx + r + 1]
        return self.fn(xx, yy).astype(np.uint8)


def terrarium(height):
    """Encode heights (metres, multiples of 1/256) the way Terrarium tiles do."""
    v = np.round((height + 32768) * 256).astype(np.int64)
    return np.stack([v // 65536, (v // 256) % 256, v % 256, np.full(v.shape, 255)], axis=-1)


def test_flat_ground_is_level():
    flat = FakeTiles(lambda x, y: terrarium(np.full(x.shape, 900.0)))
    t = S.measure_terrain(LAT, LON, flat)
    assert t["elev_m"] == 900.0
    assert t["rel_250"] == t["rel_500"] == t["rel_1000"] == t["smooth_150_1000"] == 0.0


def test_bowl_reads_as_a_dip():
    cx, cy = S.global_px(LAT, LON)
    # a 10 m deep hole, 5 pixels (about 93 m) across, in flat ground at 900 m
    bowl = FakeTiles(lambda x, y: terrarium(np.where((x - cx) ** 2 + (y - cy) ** 2 <= 25, 890.0, 900.0)))
    t = S.measure_terrain(LAT, LON, bowl)
    assert t["elev_m"] == 890.0
    assert -10.0 < t["rel_500"] < -9.5          # the hole is a small part of the 500 m disc
    assert t["rel_250"] > t["rel_500"] > t["rel_1000"] >= -10.0   # wider discs dilute the hole more
    # ... and the same place 300 m east is level ground
    east = S.measure_terrain(LAT, LON + 300 / 108480, bowl)
    assert east["elev_m"] == 900.0 and east["rel_500"] > 0


def test_lost_water_at_a_known_distance():
    cx, cy = S.global_px(LAT, LON)
    lost = np.array([209, 45, 62, 255])     # class 3, lost permanent water

    def world(x, y):
        out = np.zeros(x.shape + (4,), dtype=np.int64)
        out[(x == cx + 5) & (y == cy)] = lost        # 5 px east, about 93 m
        return out

    w = S.measure_water(LAT, LON, FakeTiles(world))
    assert w == {"ever_water": 1, "lost_water": 1, "dist_to_water_m": math.floor(5 * S.MPP + 0.5), "on_current_water": 0}


def test_no_water_hits_the_cap_and_current_water_is_flagged():
    dry = FakeTiles(lambda x, y: np.zeros(x.shape + (4,), dtype=np.int64))
    assert S.measure_water(LAT, LON, dry)["dist_to_water_m"] == S.CAP_M
    lake = FakeTiles(lambda x, y: np.broadcast_to(np.array([0, 0, 221, 255]), x.shape + (4,)))
    w = S.measure_water(LAT, LON, lake)
    assert w["on_current_water"] == 1 and w["dist_to_water_m"] == 0 and w["lost_water"] == 0


def test_random_points_are_reproducible_and_inside():
    poly = json.loads((ROOT / "data" / "city_boundary.json").read_text())
    a, b = S.random_in_polygon(poly, 50, 42), S.random_in_polygon(poly, 50, 42)
    assert a == b and all(S.in_polygon(poly, lon, lat) for lat, lon in a)
    ctrl = S.matched_controls([(LAT, LON)], 4, 7)
    for la, lo in ctrl:
        d = math.hypot((la - LAT) * 111320, (lo - LON) * 108480)
        assert 299 < d < 1501


NODE_CHECK = r"""
require(process.argv[1]);
const M = globalThis.Measure, [cx, cy] = M.globalPx(12.9716, 77.5946);
const height = (x, y) => Math.round((900 + 12 * Math.sin(x / 9) + 7 * Math.cos(y / 13) + ((x * 7 + y * 3) % 5)) * 256) / 256;
const lost = (x, y) => (x * 31 + y * 17) % 211 === 0, still = (x, y) => (x * 13 + y * 29) % 389 === 0;
const reader = px => ({ async window(cx, cy, r) {
  const n = 2 * r + 1, out = new Uint8ClampedArray(n * n * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) out.set(px(cx - r + i, cy - r + j), (j * n + i) * 4);
  return out; } });
const E = reader((x, y) => { const v = Math.round((height(x, y) + 32768) * 256); return [Math.floor(v / 65536), Math.floor(v / 256) % 256, v % 256, 255]; });
const W = reader((x, y) => lost(x, y) ? [230, 161, 170, 255] : still(x, y) ? [0, 0, 221, 255] : [0, 0, 0, 0]);
(async () => {
  const poly = JSON.parse(require('fs').readFileSync(process.argv[2], 'utf8'));
  const pts = M.randomInPolygon(poly, 25, 42).concat(M.matchedControls([[12.9716, 77.5946]], 4, 7));
  const out = [];
  for (const [la, lo] of pts) out.push({lat: la, lon: lo, ...(await M.measureWater(la, lo, W)), ...(await M.measureTerrain(la, lo, E))});
  console.log(JSON.stringify(out));
})();
"""


def test_javascript_and_python_agree():
    node = shutil.which("node")
    if not node:
        print("skipped: Node not installed")
        return
    res = subprocess.run([node, "-e", NODE_CHECK, str(ROOT / "docs" / "tools" / "measure.js"),
                          str(ROOT / "data" / "city_boundary.json")], capture_output=True, text=True, check=True)
    js = json.loads(res.stdout)

    def height(x, y):
        return np.round((900 + 12 * np.sin(x / 9) + 7 * np.cos(y / 13) + ((x * 7 + y * 3) % 5)) * 256) / 256

    def water(x, y):
        out = np.zeros(x.shape + (4,), dtype=np.int64)
        out[(x * 13 + y * 29) % 389 == 0] = [0, 0, 221, 255]
        out[(x * 31 + y * 17) % 211 == 0] = [230, 161, 170, 255]
        return out

    E, W = FakeTiles(lambda x, y: terrarium(height(x, y))), FakeTiles(water)
    poly = json.loads((ROOT / "data" / "city_boundary.json").read_text())
    pts = S.random_in_polygon(poly, 25, 42) + S.matched_controls([(LAT, LON)], 4, 7)
    assert len(js) == len(pts) == 29
    for (la, lo), j in zip(pts, js):
        assert (la, lo) == (j["lat"], j["lon"])
        py = {**S.measure_water(la, lo, W), **S.measure_terrain(la, lo, E)}
        for k, v in py.items():
            assert v == j[k], (k, v, j[k])


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn()
            print("ok  ", name)
