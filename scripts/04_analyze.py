"""
Step 4: compare BBMP's flood spots with ordinary places, then try to break the result.

Reads   outputs/point_metrics.csv (step 3), data/bbmp_vulnerable_points_2020_clean.csv
Writes  outputs/results.md      the comparison and the stress tests, in plain language
        outputs/results.json    the same numbers, for the map and the README
        outputs/charts/*.png    two charts

Main comparison: flood spots vs 1,000 random points inside the city limits.
Points sitting on water that still exists are dropped from every group, so a random
point landing in a living lake cannot flatter the baseline.

Stress tests (does "flood spots sit in dips" survive?)
  1. neighbourhood controls   each spot vs 4 random points 300 to 1,500 m away
  2. smoothed terrain         average height within 150 m vs within 1,000 m
  3. other radii              250 m and 1,000 m instead of 500 m
  4. other cut-offs           0.5 m and 2 m instead of 1 m
  5. de-clustered spots       only spots at least 250 m apart
  6. bootstrap                a 95% interval for the gap

Usage:  python scripts/04_analyze.py
"""
from pathlib import Path
import json
import math

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from scipy import stats

ROOT = Path(__file__).resolve().parents[1]
METRICS = ROOT / "outputs" / "point_metrics.csv"
CLEAN = ROOT / "data" / "bbmp_vulnerable_points_2020_clean.csv"
RESULTS_MD = ROOT / "outputs" / "results.md"
RESULTS_JSON = ROOT / "outputs" / "results.json"
CHARTS = ROOT / "outputs" / "charts"

DIP_M = -1.0
SPOT, RAND, INK, MUTED = "#6b2f8c", "#7a8990", "#13232b", "#566870"


def P(x):
    """Whole number, halves rounded up (the map's JavaScript rounds the same way)."""
    return str(math.floor(x + 0.5))


def pct(mask):
    return 100 * float(np.mean(mask))


def fisher(a, b):
    """p-value for 'share of True differs' between two yes/no arrays."""
    return stats.fisher_exact([[int(a.sum()), int((~a).sum())], [int(b.sum()), int((~b).sum())]])[1]


def p_txt(p):
    return "p < 0.001" if p < 0.001 else f"p = {p:.2f}" if p >= 0.01 else f"p = {p:.3f}"


def km(a, b, c, d):
    p1, p2 = math.radians(a), math.radians(c)
    h = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(d - b) / 2) ** 2
    return 2 * 6371 * math.asin(math.sqrt(h))


def dot_histogram(ax, hot, rand, lo, hi, step, title, xlabel, fmt, marks):
    """Every flood spot is one dot; the grey shape is where the dots would stack
    if flood spots were spread like random points."""
    edges = np.arange(lo, hi + step, step)
    nb = len(edges) - 1
    which = lambda v: np.clip(np.ceil((np.asarray(v) - lo) / step).astype(int) - 1, 0, nb - 1)
    hb, rb = np.bincount(which(hot), minlength=nb), np.bincount(which(rand), minlength=nb)
    expect = rb / rb.sum() * len(hot)
    ax.fill_between(edges, np.r_[expect, expect[-1]], step="post", color=RAND, alpha=0.28, lw=0)
    ax.step(edges, np.r_[expect, expect[-1]], where="post", color=RAND, lw=1.2)
    xs, ys = [], []
    for b, n in enumerate(hb):
        xs += [edges[b] + step / 2] * n
        ys += list(np.arange(n) + 0.5)
    top = max(hb.max(), expect.max())
    ax.scatter(xs, ys, s=max(6, 1900 / top / max(nb / 30, 1)), color=SPOT, edgecolor="white", lw=0.5, zorder=3)
    lo_mark = min(m[0] for m in marks)
    for x, label, colour in marks:      # the lower value is labelled on its left, the higher on its right
        left = x == lo_mark
        ax.axvline(x, color=colour, lw=1.3, ls=(0, (4, 3)), zorder=2)
        ax.text(x, top * 1.07, f"{label} " if left else f" {label}", color=INK, fontsize=9,
                ha="right" if left else "left", va="center")
    ax.set_ylim(0, top * 1.14)
    ax.set_xlim(lo, hi)
    ax.set_yticks([])
    ax.xaxis.set_major_formatter(plt.FuncFormatter(fmt))
    ax.tick_params(axis="x", colors=MUTED, length=0, labelsize=9)
    ax.set_xlabel(xlabel, color=MUTED, fontsize=9.5)
    for s in ("top", "right", "left"):
        ax.spines[s].set_visible(False)
    ax.spines["bottom"].set_color("#c9d3d7")
    ax.set_title(title, loc="left", fontsize=13, fontweight="bold", color=INK, pad=30)
    ax.scatter([], [], s=28, color=SPOT, label="BBMP flood spots (one dot each)")
    ax.fill_between([], [], color=RAND, alpha=0.4, label="Where the dots would stack if flood spots were spread like random points")
    ax.legend(frameon=False, fontsize=8.5, loc="lower left", bbox_to_anchor=(-0.01, 1.0), ncol=2, labelcolor=MUTED,
              handletextpad=0.5, columnspacing=1.6, borderaxespad=0)


def main():
    df = pd.read_csv(METRICS)
    clean = pd.read_csv(CLEAN).set_index("point_id")
    dropped = df[df["on_current_water"] == 1].groupby("group").size().to_dict()
    df = df[df["on_current_water"] != 1]
    h, c, m = (df[df["group"] == g].copy() for g in ("hotspot", "city", "matched"))
    R = {"n_hotspots": len(h), "n_city": len(c), "n_matched": len(m),
         "dropped_on_water": {g: int(dropped.get(g, 0)) for g in ("hotspot", "city", "matched")}}

    # ---------- main comparison ----------
    rows = []

    def yes_no(key, label, hm, cm):
        a, b = pct(hm), pct(cm)
        p = fisher(np.asarray(hm), np.asarray(cm))
        R[key] = {"hot": round(a, 3), "city": round(b, 3), "p": float(p)}
        rows.append(f"| {label} | {P(a)}% | {P(b)}% | {p_txt(p)} |")

    yes_no("water_500", "Water seen within 500 m at any time since 1984", h["dist_to_water_m"] <= 500, c["dist_to_water_m"] <= 500)
    yes_no("water_150", "Water seen within 150 m at any time since 1984", h["ever_water"] == 1, c["ever_water"] == 1)
    yes_no("lost_150", "Water within 150 m that has since disappeared", h["lost_water"] == 1, c["lost_water"] == 1)
    p = stats.mannwhitneyu(h["dist_to_water_m"], c["dist_to_water_m"])[1]
    R["dist_median"] = {"hot": float(h["dist_to_water_m"].median()), "city": float(c["dist_to_water_m"].median()), "p": float(p)}
    rows.append(f"| Median distance to the nearest water seen since 1984 | {P(R['dist_median']['hot'])} m | {P(R['dist_median']['city'])} m | {p_txt(p)} |")
    yes_no("dip", "Sits at least 1 m below the land within 500 m", h["rel_500"] <= DIP_M, c["rel_500"] <= DIP_M)
    p = stats.mannwhitneyu(h["rel_500"], c["rel_500"])[1]
    R["rel_median"] = {"hot": float(h["rel_500"].median()), "city": float(c["rel_500"].median()), "p": float(p)}
    rows.append(f"| Median height vs. the land within 500 m | {R['rel_median']['hot']:+.1f} m | {R['rel_median']['city']:+.1f} m | {p_txt(p)} |")

    # ---------- stress tests ----------
    tests = []
    # 1. neighbourhood controls: is each spot lower than the typical point around it?
    m["spot"] = m["id"].str.slice(5, 8).astype(int)
    order = {pid: i for i, pid in enumerate(clean[clean["qa_flag"] == "ok"].index)}
    h["spot"] = h["id"].map(order)
    ctrl_med = m.groupby("spot")["rel_500"].median()
    paired = h.set_index("spot")["rel_500"].to_frame("spot_rel").join(ctrl_med.rename("ctrl_rel"), how="inner")
    lower = int((paired["spot_rel"] < paired["ctrl_rel"]).sum())
    higher = int((paired["spot_rel"] > paired["ctrl_rel"]).sum())
    p = stats.binomtest(lower, lower + higher, 0.5).pvalue
    R["matched"] = {"lower_pct": round(100 * lower / (lower + higher), 3), "n": lower + higher, "p": float(p),
                    "dip_ctrl": round(pct(m["rel_500"] <= DIP_M), 3)}
    tests.append(f"| Neighbourhood controls | {P(R['matched']['lower_pct'])}% of flood spots sit lower than the typical point 300 to 1,500 m away (50% expected by chance; {p_txt(p)}). {P(R['matched']['dip_ctrl'])}% of those nearby points are 1 m dips, against {P(R['dip']['hot'])}% of flood spots. |")
    # 2. smoothed terrain
    a, b = pct(h["smooth_150_1000"] <= DIP_M), pct(c["smooth_150_1000"] <= DIP_M)
    p = fisher(np.asarray(h["smooth_150_1000"] <= DIP_M), np.asarray(c["smooth_150_1000"] <= DIP_M))
    R["smooth"] = {"hot": round(a, 3), "city": round(b, 3), "p": float(p),
                   "median_hot": float(h["smooth_150_1000"].median()), "median_city": float(c["smooth_150_1000"].median())}
    tests.append(f"| Smoothed terrain (150 m average vs 1,000 m average) | {P(a)}% of flood spots vs {P(b)}% of random points sit 1 m or more below ({p_txt(p)}); medians {R['smooth']['median_hot']:+.1f} m vs {R['smooth']['median_city']:+.1f} m. |")
    # 3. other radii
    R["radii"] = {}
    parts = []
    for r in (250, 1000):
        a, b = pct(h[f"rel_{r}"] <= DIP_M), pct(c[f"rel_{r}"] <= DIP_M)
        p = fisher(np.asarray(h[f"rel_{r}"] <= DIP_M), np.asarray(c[f"rel_{r}"] <= DIP_M))
        R["radii"][str(r)] = {"hot": round(a, 3), "city": round(b, 3), "p": float(p)}
        parts.append(f"{r:,} m: {P(a)}% vs {P(b)}% ({p_txt(p)})")
    tests.append(f"| Other radii for \"surroundings\" | {'; '.join(parts)}. |")
    # 4. other cut-offs
    R["cutoffs"] = {}
    parts = []
    for cut in (-0.5, -2.0):
        a, b = pct(h["rel_500"] <= cut), pct(c["rel_500"] <= cut)
        p = fisher(np.asarray(h["rel_500"] <= cut), np.asarray(c["rel_500"] <= cut))
        R["cutoffs"][str(cut)] = {"hot": round(a, 3), "city": round(b, 3), "p": float(p)}
        parts.append(f"{abs(cut):g} m or more below: {P(a)}% vs {P(b)}% ({p_txt(p)})")
    tests.append(f"| Other cut-offs for a \"dip\" | {'; '.join(parts)}. |")
    # 5. de-clustered spots: BBMP lists some drains several times
    kept = []
    for r in h.itertuples():
        if all(km(r.latitude, r.longitude, k.latitude, k.longitude) >= 0.25 for k in kept):
            kept.append(r)
    kd = pd.DataFrame(kept)
    a = pct(kd["rel_500"] <= DIP_M)
    p = fisher(np.asarray(kd["rel_500"] <= DIP_M), np.asarray(c["rel_500"] <= DIP_M))
    R["declustered"] = {"n": len(kd), "hot": round(a, 3), "p": float(p)}
    tests.append(f"| Only spots at least 250 m apart ({len(kd)} of {len(h)}) | {P(a)}% vs {P(R['dip']['city'])}% ({p_txt(p)}). |")
    # 6. bootstrap interval for the gap in dip share
    rng = np.random.default_rng(42)
    hv, cv = (h["rel_500"] <= DIP_M).to_numpy(), (c["rel_500"] <= DIP_M).to_numpy()
    gaps = [100 * (rng.choice(hv, len(hv)).mean() - rng.choice(cv, len(cv)).mean()) for _ in range(10000)]
    lo_, hi_ = np.percentile(gaps, [2.5, 97.5])
    R["bootstrap_gap"] = {"gap": round(R["dip"]["hot"] - R["dip"]["city"], 3), "lo": round(float(lo_), 3), "hi": round(float(hi_), 3)}
    tests.append(f"| Bootstrap (10,000 resamples) | The gap is {P(R['bootstrap_gap']['gap'])} percentage points, 95% interval {P(lo_)} to {P(hi_)}. |")

    # ---------- a baseline for any future model ----------
    # How well does one terrain number rank flood spots above random city points?
    # AUC: 0.5 is a coin flip, 1.0 is perfect. Capture: share of flood spots that fall
    # in the lowest 10 / 20 / 30% of the city's ground by that number.
    base = []
    R["baseline"] = {}
    for col, label in (("smooth_150_1000", "Valley score (150 m average vs 1 km average)"), ("rel_1000", "Height vs land within 1 km"),
                       ("rel_500", "Height vs land within 500 m"), ("rel_250", "Height vs land within 250 m")):
        auc = stats.mannwhitneyu(c[col], h[col]).statistic / (len(c) * len(h))
        cap = [pct(h[col] <= np.percentile(c[col], q)) for q in (10, 20, 30)]
        R["baseline"][col] = {"auc": round(float(auc), 3), "capture_10": round(cap[0], 3), "capture_20": round(cap[1], 3), "capture_30": round(cap[2], 3)}
        base.append(f"| {label} | {auc:.2f} | {P(cap[0])}% | {P(cap[1])}% | {P(cap[2])}% |")
    auc = 1 - stats.mannwhitneyu(h["dist_to_water_m"], c["dist_to_water_m"]).statistic / (len(c) * len(h))
    R["baseline"]["dist_to_water_m"] = {"auc": round(float(auc), 3)}
    base.append(f"| Closeness to water seen since 1984 | {auc:.2f} | | | |")

    # BBMP's own rating: do "severe" spots sit lower than "moderate" ones?
    sev = h["id"].map(clean["severity"])
    R["severity"] = {s: {"n": int((sev == s).sum()), "dip": round(pct(h.loc[sev == s, "rel_500"] <= DIP_M), 3),
                         "median": float(h.loc[sev == s, "rel_500"].median())} for s in ("severe", "moderate")}

    RESULTS_JSON.write_text(json.dumps(R, indent=2) + "\n")
    md = [
        "# Results", "",
        f"Flood spots: **{len(h)}**  |  Random points inside the city limits: **{len(c)}**  |  Neighbourhood controls: **{len(m)}**",
        f"(dropped because they sit on water that still exists: flood spots {R['dropped_on_water']['hotspot']}, random {R['dropped_on_water']['city']}, controls {R['dropped_on_water']['matched']})",
        "", "## Flood spots vs. random points in the city", "",
        "| Question | BBMP flood spots | Random points | Difference |", "|---|---|---|---|", *rows, "",
        "Tests: Fisher's exact test for the yes/no rows, Mann-Whitney U for the medians.", "",
        "## Stress tests: does \"flood spots sit in dips\" survive?", "",
        "| Test | Result |", "|---|---|", *tests, "",
        f"BBMP's own rating: {P(R['severity']['severe']['dip'])}% of the {R['severity']['severe']['n']} \"severe\" spots are 1 m dips "
        f"(median {R['severity']['severe']['median']:+.1f} m) against {P(R['severity']['moderate']['dip'])}% of the "
        f"{R['severity']['moderate']['n']} \"moderate\" ones (median {R['severity']['moderate']['median']:+.1f} m).", "",
        "## Baseline for a model: one number at a time", "",
        "How well a single measure ranks flood spots above random city points (AUC: 0.5 is a coin flip),",
        "and what share of flood spots sit in the lowest slice of the city's ground by that measure.", "",
        "| Measure | AUC | In lowest 10% | In lowest 20% | In lowest 30% |", "|---|---|---|---|---|", *base, "",
        "## How to read this", "",
        "- A negative height means the spot is lower than its surroundings, so water runs to it.",
        "- Landsat starts in 1984 and a 30 m pixel cannot see a narrow drain. Lakes built over",
        "  before 1984, and most rajakaluves, are invisible to the water test.",
        "- The elevation data is a 30 m surface model from 2000. It partly includes buildings, so a road",
        "  can read lower than the roofs beside it. The smoothed-terrain test is there to check for that.",
    ]
    RESULTS_MD.write_text("\n".join(md) + "\n")

    # ---------- charts ----------
    CHARTS.mkdir(parents=True, exist_ok=True)
    plt.rcParams["font.family"] = "DejaVu Sans"
    fig, ax = plt.subplots(figsize=(8.4, 3.9))
    dot_histogram(ax, h["rel_500"], c["rel_500"], -16, 16, 1,
                  "Flood spots sit lower than their surroundings", "Height compared with the land within 500 m",
                  lambda v, _: "level" if v == 0 else f"{v:+.0f} m",
                  [(R["rel_median"]["hot"], f"typical flood spot {R['rel_median']['hot']:+.1f} m", SPOT),
                   (R["rel_median"]["city"], f"typical random point {R['rel_median']['city']:+.1f} m", RAND)])
    fig.tight_layout()
    fig.savefig(CHARTS / "height_vs_surroundings.png", dpi=170)
    plt.close(fig)

    fig, ax = plt.subplots(figsize=(8.4, 3.9))
    dot_histogram(ax, h["dist_to_water_m"].clip(upper=1999), c["dist_to_water_m"].clip(upper=1999), 0, 2000, 100,
                  "Flood spots are no closer to old or current lakes", "Distance to the nearest water seen since 1984",
                  lambda v, _: "0" if v == 0 else f"{v / 1000:g} km",
                  [(R["dist_median"]["hot"], f"typical flood spot {P(R['dist_median']['hot'])} m", SPOT),
                   (R["dist_median"]["city"], f"typical random point {P(R['dist_median']['city'])} m", RAND)])
    fig.tight_layout()
    fig.savefig(CHARTS / "distance_to_water.png", dpi=170)
    plt.close(fig)

    print(RESULTS_MD.read_text())


if __name__ == "__main__":
    main()
