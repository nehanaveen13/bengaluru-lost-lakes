"""
Step 3: are BBMP's flood spots more likely to sit on old water than a random spot?

Reads   outputs/point_metrics.csv  (from step 2)
Writes  outputs/results.md         (the numbers, in plain language)
        outputs/charts/*.png       (two charts for the README)
        docs/data/results.js, docs/data/random.js     (headline numbers for the map)

The comparison is flood spots vs 1,000 random spots across the same part of the
city. Spots sitting on water that still exists today are dropped from both groups,
so a random point landing inside a living lake cannot flatter the baseline.

Usage:  python scripts/03_analyze.py
"""
from pathlib import Path
import json

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import pandas as pd
from scipy import stats

ROOT = Path(__file__).resolve().parents[1]
METRICS = ROOT / "outputs" / "point_metrics.csv"
RESULTS = ROOT / "outputs" / "results.md"
CHARTS = ROOT / "outputs" / "charts"
RESULTS_JSON = ROOT / "docs" / "data" / "results.js"

HOT, RAND = "#c2410c", "#64748b"


def share(s):
    return 100 * s.mean()


def main():
    df = pd.read_csv(METRICS)
    dropped = df[df["on_current_water"] == 1].groupby("group").size().to_dict()
    df = df[df["on_current_water"] != 1].copy()
    h, r = df[df["group"] == "hotspot"], df[df["group"] == "random"]

    def compare_binary(col):
        hs, rs = share(h[col]), share(r[col])
        table = [[int(h[col].sum()), int(len(h) - h[col].sum())],
                 [int(r[col].sum()), int(len(r) - r[col].sum())]]
        _, p = stats.fisher_exact(table)
        lift = hs / rs if rs else float("nan")
        return hs, rs, lift, p

    df["water_within_500m"] = (df["dist_to_water_m"] <= 500).astype(int)
    h, r = df[df["group"] == "hotspot"], df[df["group"] == "random"]
    ever_h, ever_r, ever_lift, ever_p = compare_binary("ever_water")
    w5_h, w5_r, w5_lift, w5_p = compare_binary("water_within_500m")
    df["dip_1m"] = (df["rel_elev_m"] <= -1).astype(int)
    h, r = df[df["group"] == "hotspot"], df[df["group"] == "random"]
    dip_h, dip_r, dip_lift, dip_p = compare_binary("dip_1m")
    lost_h, lost_r, lost_lift, lost_p = compare_binary("lost_water")
    d_h, d_r = h["dist_to_water_m"].median(), r["dist_to_water_m"].median()
    _, d_p = stats.mannwhitneyu(h["dist_to_water_m"].dropna(), r["dist_to_water_m"].dropna())
    e_h, e_r = h["rel_elev_m"].median() + 0.0, r["rel_elev_m"].median() + 0.0
    e_h, e_r = round(e_h, 1) + 0.0, round(e_r, 1) + 0.0
    _, e_p = stats.mannwhitneyu(h["rel_elev_m"].dropna(), r["rel_elev_m"].dropna())

    def p_txt(p):
        return "p < 0.001" if p < 0.001 else f"p = {p:.3f}"

    lines = [
        "# Results",
        "",
        f"Flood spots analysed: **{len(h)}**  |  Random baseline spots: **{len(r)}**",
        f"(dropped because they sit on water that still exists: flood spots {dropped.get('hotspot', 0)}, random {dropped.get('random', 0)})",
        "",
        "| Question | BBMP flood spots | Random spots | Difference |",
        "|---|---|---|---|",
        f"| Water seen within 150 m at any time since 1984 | {ever_h:.0f}% | {ever_r:.0f}% | {ever_lift:.1f}x ({p_txt(ever_p)}) |",
        f"| Water seen within 500 m at any time since 1984 | {w5_h:.0f}% | {w5_r:.0f}% | {w5_lift:.1f}x ({p_txt(w5_p)}) |",
        f"| Water within 150 m that has since disappeared | {lost_h:.0f}% | {lost_r:.0f}% | {lost_lift:.1f}x ({p_txt(lost_p)}) |",
        f"| Median distance to the nearest old or current water | {d_h:.0f} m | {d_r:.0f} m | {p_txt(d_p)} |",
        f"| Sits at least 1 m below its surroundings (500 m) | {dip_h:.0f}% | {dip_r:.0f}% | {dip_lift:.1f}x ({p_txt(dip_p)}) |",
        f"| Median height vs. surroundings within 500 m | {e_h:+.1f} m | {e_r:+.1f} m | {p_txt(e_p)} |",
        "",
        "Tests: Fisher's exact test for the yes/no rows, Mann-Whitney U for distance and height.",
        "",
        "## How to read this",
        "",
        "- A lift above 1x would mean flood spots sit on or next to old water more often than chance;",
    "  around 1x or below means they do not.",
        "- A negative height means the spot is a dip compared with its neighbourhood, so water runs to it.",
        "- Landsat only starts in 1984, and a 30 m pixel cannot see a narrow drain. Lakes built over",
        "  before 1984, and most rajakaluves, are invisible to this test.",
    ]
    RESULTS.write_text("\n".join(lines) + "\n")

    RESULTS_JSON.parent.mkdir(parents=True, exist_ok=True)
    RESULTS_JSON.write_text("window.RESULTS = " + json.dumps({
        "n_hotspots": int(len(h)), "n_random": int(len(r)),
        "water_500m_hot": round(w5_h), "water_500m_rand": round(w5_r),
        "ever_water_hot": round(ever_h), "ever_water_rand": round(ever_r), "ever_water_lift": round(ever_lift, 1),
        "lost_water_hot": round(lost_h), "lost_water_rand": round(lost_r), "lost_water_lift": round(lost_lift, 1),
        "median_dist_hot_m": round(d_h), "median_dist_rand_m": round(d_r),
        "dip_hot": round(dip_h), "dip_rand": round(dip_r),
        "median_rel_elev_hot_m": round(e_h, 1), "median_rel_elev_rand_m": round(e_r, 1),
    }, indent=2) + ";\n")

    # random baseline spots for the map's "The test" step
    (ROOT / "docs" / "data" / "random.js").write_text("window.RANDOM_SPOTS = " + json.dumps(
        [[round(a, 5), round(b, 5)] for a, b in zip(r["latitude"], r["longitude"])], separators=(",", ":")) + ";\n")

    CHARTS.mkdir(parents=True, exist_ok=True)

    # Chart 1: share of spots with old water nearby
    fig, ax = plt.subplots(figsize=(8, 3.8))
    labels = ["Water within 500 m\n(any time 1984 to 2021)", "Water within 150 m\n(any time 1984 to 2021)", "Water within 150 m\nthat has since gone"]
    x = range(len(labels))
    pairs = [(w5_h, w5_r), (ever_h, ever_r), (lost_h, lost_r)]
    ax.bar([i - 0.18 for i in x], [p[0] for p in pairs], width=0.34, color=HOT, label="BBMP flood spots")
    ax.bar([i + 0.18 for i in x], [p[1] for p in pairs], width=0.34, color=RAND, label="Random spots")
    for i, (a, b) in enumerate(pairs):
        ax.text(i - 0.18, a + 1, f"{a:.0f}%", ha="center", fontsize=10)
        ax.text(i + 0.18, b + 1, f"{b:.0f}%", ha="center", fontsize=10)
    ax.set_xticks(list(x), labels)
    ax.set_ylabel("% of spots")
    ax.set_ylim(0, max(max(p) for p in pairs) * 1.25 + 5)
    ax.spines[["top", "right"]].set_visible(False)
    ax.legend(frameon=False, loc="upper right")
    ax.set_title("Flood spots are not closer to old water than random spots", loc="left", fontsize=12)
    fig.tight_layout()
    fig.savefig(CHARTS / "old_water_nearby.png", dpi=160)
    plt.close(fig)

    # Chart 2: height compared with the surrounding 500 m
    fig, ax = plt.subplots(figsize=(7, 3.6))
    bins = [x / 2 for x in range(-30, 31)]
    ax.hist(r["rel_elev_m"].clip(-15, 15), bins=bins, density=True, color=RAND, alpha=0.55, label="Random spots")
    ax.hist(h["rel_elev_m"].clip(-15, 15), bins=bins, density=True, color=HOT, alpha=0.75, label="BBMP flood spots")
    ax.axvline(0, color="#111", lw=0.8)
    ax.axvline(e_h, color=HOT, lw=1.5, ls="--")
    ax.axvline(e_r, color=RAND, lw=1.5, ls="--")
    ax.text(e_h - 0.3, ax.get_ylim()[1] * 0.92, f"median {e_h:+.1f} m", color=HOT, ha="right", fontsize=9)
    ax.text(e_r + 0.3, ax.get_ylim()[1] * 0.80, f"median {e_r:+.1f} m", color=RAND, ha="left", fontsize=9)
    ax.set_xlabel("Height compared with the surrounding 500 m (m; below zero = a dip)")
    ax.set_yticks([])
    ax.spines[["top", "right", "left"]].set_visible(False)
    ax.legend(frameon=False, loc="upper right")
    ax.set_title("Flood spots sit in dips", loc="left", fontsize=12)
    fig.tight_layout()
    fig.savefig(CHARTS / "height_vs_surroundings.png", dpi=160)
    plt.close(fig)

    print(RESULTS.read_text())


if __name__ == "__main__":
    main()
