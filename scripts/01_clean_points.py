"""
Step 1: clean BBMP's 2020 list of flood-vulnerable points.

Reads   data/bbmp_vulnerable_points_2020_raw.csv
Writes  data/bbmp_vulnerable_points_2020_clean.csv   (every row, with a qa_flag column)
        outputs/data_quality_report.md                (what was flagged and why)

Checks, in order (a row gets the first flag that applies):
  missing_coords   no latitude/longitude in the source
  outside_city     coordinates fall outside a box around Bengaluru (likely a typo)
  zone_mismatch    point sits far from the other points of its own BBMP zone
  duplicate        same coordinates as an earlier row (kept once for analysis)

Usage:  python scripts/01_clean_points.py
"""
from pathlib import Path
import math

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "bbmp_vulnerable_points_2020_raw.csv"
CLEAN = ROOT / "data" / "bbmp_vulnerable_points_2020_clean.csv"
REPORT = ROOT / "outputs" / "data_quality_report.md"

# Generous box around BBMP limits. Anything outside is almost certainly a typo.
LAT_MIN, LAT_MAX = 12.80, 13.20
LON_MIN, LON_MAX = 77.40, 77.80

# A point this far from its zone's median location is probably in the wrong place.
ZONE_MISMATCH_KM = 15


def haversine_km(lat1, lon1, lat2, lon2):
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def main():
    df = pd.read_csv(RAW)
    df.insert(0, "point_id", [f"BBMP-{i:03d}" for i in range(1, len(df) + 1)])
    df["qa_flag"] = "ok"
    df["qa_note"] = ""

    # 1. missing coordinates
    missing = df["latitude"].isna() | df["longitude"].isna()
    df.loc[missing, "qa_flag"] = "missing_coords"

    # 2. outside the city box
    has = ~missing
    outside = has & ~(
        df["latitude"].between(LAT_MIN, LAT_MAX) & df["longitude"].between(LON_MIN, LON_MAX)
    )
    df.loc[outside, "qa_flag"] = "outside_city"
    df.loc[outside, "qa_note"] = "coordinates fall outside Bengaluru; likely a digit typo"

    # 3. zone mismatch, measured against the zone median of rows still marked ok
    ok = df["qa_flag"] == "ok"
    medians = df[ok].groupby("zone")[["latitude", "longitude"]].median()
    for i, row in df[ok].iterrows():
        mlat, mlon = medians.loc[row["zone"]]
        d = haversine_km(row["latitude"], row["longitude"], mlat, mlon)
        if d > ZONE_MISMATCH_KM:
            df.at[i, "qa_flag"] = "zone_mismatch"
            df.at[i, "qa_note"] = f"{d:.1f} km from the rest of the {row['zone']} zone"

    # 4. duplicate coordinates among rows still ok
    ok = df["qa_flag"] == "ok"
    key = df["latitude"].round(6).astype(str) + "," + df["longitude"].round(6).astype(str)
    dup = ok & key.where(ok).duplicated(keep="first")
    for i in df[dup].index:
        first = df[ok & (key == key[i])].iloc[0]
        df.at[i, "qa_flag"] = "duplicate"
        df.at[i, "qa_note"] = f"same coordinates as {first['point_id']} ({first['location']})"

    CLEAN.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(CLEAN, index=False)

    # Report
    counts = df["qa_flag"].value_counts()
    lines = [
        "# Data quality report: BBMP flood-vulnerable points (2020)",
        "",
        f"Rows in source: **{len(df)}**",
        f"Usable for analysis (unique, in the right place): **{int(counts.get('ok', 0))}**",
        "",
        "| Flag | Rows | What it means |",
        "|---|---|---|",
        f"| ok | {int(counts.get('ok', 0))} | passed every check |",
        f"| duplicate | {int(counts.get('duplicate', 0))} | same coordinates as an earlier row; mapped, counted once |",
        f"| zone_mismatch | {int(counts.get('zone_mismatch', 0))} | more than {ZONE_MISMATCH_KM} km from the rest of its zone |",
        f"| outside_city | {int(counts.get('outside_city', 0))} | coordinates outside Bengaluru |",
        f"| missing_coords | {int(counts.get('missing_coords', 0))} | no coordinates given |",
        "",
        "## Rows that need a fix at source",
        "",
        "| ID | Zone | Location | Lat | Lon | Flag | Note |",
        "|---|---|---|---|---|---|---|",
    ]
    bad = df[df["qa_flag"].isin(["outside_city", "zone_mismatch", "missing_coords"])]
    for _, r in bad.iterrows():
        lat = "" if pd.isna(r["latitude"]) else f"{r['latitude']:.5f}"
        lon = "" if pd.isna(r["longitude"]) else f"{r['longitude']:.5f}"
        lines.append(f"| {r['point_id']} | {r['zone']} | {r['location']} | {lat} | {lon} | {r['qa_flag']} | {r['qa_note']} |")
    REPORT.parent.mkdir(parents=True, exist_ok=True)
    REPORT.write_text("\n".join(lines) + "\n")

    print(counts.to_string())
    print(f"\nwrote {CLEAN.relative_to(ROOT)}, {REPORT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
