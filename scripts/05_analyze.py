"""
Step 5: compare BBMP's flood spots with ordinary places, then try to break the result.

Reads   outputs/point_metrics.csv (step 3), outputs/lake_metrics.csv and outputs/lakes_1915.csv (step 4),
        data/bbmp_vulnerable_points_2020_clean.csv
Writes  outputs/results.md      the comparisons and the stress tests, in plain language
        outputs/results.json    the same numbers, for the map and the README
        outputs/charts/*.png    three charts

Main comparison: flood spots vs 1,000 random points inside the city limits.
Points sitting on water that still exists are dropped from every group, so a random
point landing in a living lake cannot flatter the baseline.

Three questions, in order:
  A. Do flood spots sit on or beside the tanks drawn on the 1914-15 survey sheets, lost ones above all?
  B. Do they sit in low ground?
  C. When both are known for a place, which one carries the signal?

Stress tests (does "flood spots sit in dips" survive?)
  1. neighbourhood controls   each spot vs 4 random points 300 to 1,500 m away
  2. smoothed terrain         average height within 150 m vs within 1,000 m
  3. other radii              250 m and 1,000 m instead of 500 m
  4. other cut-offs           0.5 m and 2 m instead of 1 m
  5. de-clustered spots       only spots at least 250 m apart
  6. bootstrap                a 95% interval for the gap

Usage:  python scripts/05_analyze.py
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
LAKE_METRICS = ROOT / "outputs" / "lake_metrics.csv"
LAKES = ROOT / "outputs" / "lakes_1915.csv"
CLEAN = ROOT / "data" / "bbmp_vulnerable_points_2020_clean.csv"
RESULTS_MD = ROOT / "outputs" / "results.md"
RESULTS_JSON = ROOT / "outputs" / "results.json"
CHARTS = ROOT / "outputs" / "charts"

DIP_M = -1.0
SPOT, RAND, INK, MUTED = "#6b2f8c", "#7a8990", "#13232b", "#566870"
NEAR_M = 150      # "beside a tank"


def logit_fit(X, y, iters=40):
    """Plain logistic regression by Newton's method. X already has its constant column."""
    b = np.zeros(X.shape[1])
    for _ in range(iters):
        p = 1 / (1 + np.exp(-X @ b))
        w = p * (1 - p)
        step = np.linalg.solve(X.T @ (X * w[:, None]) + 1e-9 * np.eye(X.shape[1]), X.T @ (y - p))
        b += step
        if np.abs(step).max() < 1e-8:
            break
    return b


def auc(score_pos, score_neg):
    """Chance that a random flood spot scores higher than a random ordinary point."""
    return float(stats.mannwhitneyu(score_pos, score_neg).statistic / (len(score_pos) * len(score_neg)))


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
    df = pd.read_csv(METRICS).merge(pd.read_csv(LAKE_METRICS).drop(columns=["group", "latitude", "longitude"]), on="id")
    clean = pd.read_csv(CLEAN).set_index("point_id")
    dropped = df[df["on_current_water"] == 1].groupby("group").size().to_dict()
    df = df[df["on_current_water"] != 1]
    h, c, m = (df[df["group"] == g].copy() for g in ("hotspot", "city", "matched"))
    R = {"n_hotspots": len(h), "n_city": len(c), "n_matched": len(m),
         "dropped_on_water": {g: int(dropped.get(g, 0)) for g in ("hotspot", "city", "matched")}}

    # ---------- A. the tanks of 1914-15 ----------
    lakes = pd.read_csv(LAKES)
    tanks = lakes.groupby("group").agg(area=("area_ha", "sum"), status=("status", "first"), in_city=("in_city", "max"),
                                       water=("water_now", lambda v: float(np.average(v, weights=lakes.loc[v.index, "area_ha"]))))
    inside = tanks[tanks["in_city"]]
    R["tanks"] = {"n_all": int(len(tanks)), "n_city": int(len(inside)), "area_city_ha": round(float(inside["area"].sum()), 1),
                  "water_left_pct": round(100 * float((inside["area"] * inside["water"]).sum() / inside["area"].sum()), 3)}
    for s in ("gone", "shrunk", "still"):
        d = inside[inside["status"] == s]
        R["tanks"][s] = {"n": int(len(d)), "ha": round(float(d["area"].sum()), 1)}
    R["tanks"]["lost_n"] = R["tanks"]["gone"]["n"] + R["tanks"]["shrunk"]["n"]
    R["tanks"]["lost_pct"] = round(100 * R["tanks"]["lost_n"] / len(inside), 3)

    lake_rows = []

    def lake_yes_no(key, label, hm, cm):
        a, b = pct(hm), pct(cm)
        p = fisher(np.asarray(hm), np.asarray(cm))
        R[key] = {"hot": round(a, 3), "city": round(b, 3), "p": float(p), "hot_n": int(np.sum(hm)), "city_n": int(np.sum(cm))}
        lake_rows.append(f"| {label} | {P(a)}% ({int(np.sum(hm))}) | {P(b)}% ({int(np.sum(cm))}) | {p_txt(p)} |")

    lake_yes_no("tank_bed", "Stands inside the outline of a 1915 tank", h["dist_any_m"] == 0, c["dist_any_m"] == 0)
    lake_yes_no("losttank_bed", "Stands inside a tank that is now gone or shrunk", h["dist_lost_m"] == 0, c["dist_lost_m"] == 0)
    lake_yes_no("losttank_150", f"Within {NEAR_M} m of a tank that is now gone or shrunk", h["dist_lost_m"] <= NEAR_M, c["dist_lost_m"] <= NEAR_M)
    lake_yes_no("losttank_500", "Within 500 m of a tank that is now gone or shrunk", h["dist_lost_m"] <= 500, c["dist_lost_m"] <= 500)
    lake_yes_no("gonetank_150", f"Within {NEAR_M} m of a tank that is gone entirely", h["dist_gone_m"] <= NEAR_M, c["dist_gone_m"] <= NEAR_M)
    lake_yes_no("stilltank_150", f"Within {NEAR_M} m of a tank that still holds water", h["dist_still_m"] <= NEAR_M, c["dist_still_m"] <= NEAR_M)
    lake_yes_no("tank_150", f"Within {NEAR_M} m of any 1915 tank", h["dist_any_m"] <= NEAR_M, c["dist_any_m"] <= NEAR_M)
    p = stats.mannwhitneyu(h["dist_lost_m"], c["dist_lost_m"])[1]
    R["losttank_dist_median"] = {"hot": float(h["dist_lost_m"].median()), "city": float(c["dist_lost_m"].median()), "p": float(p)}
    lake_rows.append(f"| Median distance to the nearest gone or shrunk tank | {P(R['losttank_dist_median']['hot'])} m | {P(R['losttank_dist_median']['city'])} m | {p_txt(p)} |")
    R["losttank_ratio_150"] = round(R["losttank_150"]["hot"] / R["losttank_150"]["city"], 3)

    # ---------- B. the shape of the ground ----------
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

    # ---------- C. lake or valley? ----------
    # Tanks were built across valleys, so "near an old tank" and "in low ground" overlap.
    # Put both in one model and see what each is worth once the other is known.
    both = pd.concat([h.assign(y=1), c.assign(y=0)], ignore_index=True)
    y = both["y"].to_numpy(float)
    near = (both["dist_lost_m"] <= NEAR_M).to_numpy(float)
    low = -both["smooth_150_1000"].to_numpy(float)                 # metres below the land within 1 km
    one = np.ones(len(both))
    b_lake = logit_fit(np.c_[one, near], y)
    b_low = logit_fit(np.c_[one, low], y)
    b_both = logit_fit(np.c_[one, near, low], y)
    rng = np.random.default_rng(7)
    boot = []
    for _ in range(2000):
        i = rng.integers(0, len(both), len(both))
        boot.append(np.r_[logit_fit(np.c_[one, near[i]], y[i])[1], logit_fit(np.c_[one, near[i], low[i]], y[i])[1:]])
    lo_b, hi_b = np.percentile(np.array(boot), [2.5, 97.5], axis=0)
    hy, cy_ = y == 1, y == 0
    score = np.c_[one, near, low] @ b_both
    R["lake_vs_valley"] = {
        "odds_lake_alone": round(float(np.exp(b_lake[1])), 3), "odds_lake_alone_lo": round(float(np.exp(lo_b[0])), 3), "odds_lake_alone_hi": round(float(np.exp(hi_b[0])), 3),
        "odds_lake_given_valley": round(float(np.exp(b_both[1])), 3), "odds_lake_given_valley_lo": round(float(np.exp(lo_b[1])), 3), "odds_lake_given_valley_hi": round(float(np.exp(hi_b[1])), 3),
        "odds_per_m_lower_alone": round(float(np.exp(b_low[1])), 3),
        "odds_per_m_lower_given_lake": round(float(np.exp(b_both[2])), 3), "odds_per_m_lo": round(float(np.exp(lo_b[2])), 3), "odds_per_m_hi": round(float(np.exp(hi_b[2])), 3),
        "auc_lake": round(auc(-both["dist_lost_m"][hy], -both["dist_lost_m"][cy_]), 3),
        "auc_valley": round(auc(low[hy], low[cy_]), 3), "auc_both": round(auc(score[hy], score[cy_]), 3),
    }
    # The same question without a model: split places by how low they are, then look at tanks.
    cut = float(np.percentile(c["smooth_150_1000"], 20))
    R["lake_vs_valley"]["low_cut_m"] = round(cut, 3)
    for name, hh, cc in (("low", h[h["smooth_150_1000"] <= cut], c[c["smooth_150_1000"] <= cut]),
                         ("rest", h[h["smooth_150_1000"] > cut], c[c["smooth_150_1000"] > cut])):
        hm, cm = hh["dist_lost_m"] <= NEAR_M, cc["dist_lost_m"] <= NEAR_M
        R["lake_vs_valley"][name] = {"hot_n": int(len(hh)), "city_n": int(len(cc)), "hot": round(pct(hm), 3), "city": round(pct(cm), 3),
                                     "p": float(fisher(np.asarray(hm), np.asarray(cm)))}
    # And the other way round: among places beside a lost tank, and among the rest, are flood spots lower?
    for name, hh, cc in (("beside", h[h["dist_lost_m"] <= NEAR_M], c[c["dist_lost_m"] <= NEAR_M]),
                         ("away", h[h["dist_lost_m"] > NEAR_M], c[c["dist_lost_m"] > NEAR_M])):
        R["lake_vs_valley"][name] = {"hot_n": int(len(hh)), "city_n": int(len(cc)),
                                     "hot_median": float(hh["smooth_150_1000"].median()), "city_median": float(cc["smooth_150_1000"].median()),
                                     "p": float(stats.mannwhitneyu(hh["smooth_150_1000"], cc["smooth_150_1000"])[1])}
    # Neighbourhood controls for tanks: is each spot closer to a lost tank than the typical point around it?
    ctrl_d = m.groupby("spot")["dist_lost_m"].median()
    pd_ = h.set_index("spot")["dist_lost_m"].to_frame("spot_d").join(ctrl_d.rename("ctrl_d"), how="inner")
    closer, farther = int((pd_["spot_d"] < pd_["ctrl_d"]).sum()), int((pd_["spot_d"] > pd_["ctrl_d"]).sum())
    R["tank_matched"] = {"closer_pct": round(100 * closer / (closer + farther), 3), "n": closer + farther,
                         "p": float(stats.binomtest(closer, closer + farther, 0.5).pvalue)}
    V = R["lake_vs_valley"]
    lv = [
        f"| Beside a lost tank, nothing else known | odds of being a flood spot x {V['odds_lake_alone']:.1f} (95% range {V['odds_lake_alone_lo']:.1f} to {V['odds_lake_alone_hi']:.1f}) |",
        f"| Beside a lost tank, once the valley score is known | x {V['odds_lake_given_valley']:.1f} ({V['odds_lake_given_valley_lo']:.1f} to {V['odds_lake_given_valley_hi']:.1f}) |",
        f"| Each metre lower than the land within 1 km, once tanks are known | x {V['odds_per_m_lower_given_lake']:.2f} ({V['odds_per_m_lo']:.2f} to {V['odds_per_m_hi']:.2f}) |",
        f"| Ranking flood spots above random points (AUC) | distance to a lost tank {V['auc_lake']:.2f}, valley score {V['auc_valley']:.2f}, both together {V['auc_both']:.2f} |",
        f"| In the lowest fifth of the city's ground | {P(V['low']['hot'])}% of {V['low']['hot_n']} flood spots are beside a lost tank, {P(V['low']['city'])}% of {V['low']['city_n']} random points ({p_txt(V['low']['p'])}) |",
        f"| Everywhere else | {P(V['rest']['hot'])}% of {V['rest']['hot_n']} flood spots, {P(V['rest']['city'])}% of {V['rest']['city_n']} random points ({p_txt(V['rest']['p'])}) |",
        f"| Among places beside a lost tank | flood spots sit {V['beside']['hot_median']:+.1f} m, random points {V['beside']['city_median']:+.1f} m against the land within 1 km ({p_txt(V['beside']['p'])}) |",
        f"| Among places away from one | flood spots {V['away']['hot_median']:+.1f} m, random points {V['away']['city_median']:+.1f} m ({p_txt(V['away']['p'])}) |",
        f"| Neighbourhood controls | {P(R['tank_matched']['closer_pct'])}% of flood spots are closer to a lost tank than the typical point 300 to 1,500 m away (50% by chance; {p_txt(R['tank_matched']['p'])}) |",
    ]

    # ---------- a baseline for any future model ----------
    # How well does one terrain number rank flood spots above random city points?
    # AUC: 0.5 is a coin flip, 1.0 is perfect. Capture: share of flood spots that fall
    # in the lowest 10 / 20 / 30% of the city's ground by that number.
    base = []
    R["baseline"] = {}
    for col, label in (("smooth_150_1000", "Valley score (150 m average vs 1 km average)"), ("rel_1000", "Height vs land within 1 km"),
                       ("rel_500", "Height vs land within 500 m"), ("rel_250", "Height vs land within 250 m")):
        a_ = stats.mannwhitneyu(c[col], h[col]).statistic / (len(c) * len(h))
        cap = [pct(h[col] <= np.percentile(c[col], q)) for q in (10, 20, 30)]
        R["baseline"][col] = {"auc": round(float(a_), 3), "capture_10": round(cap[0], 3), "capture_20": round(cap[1], 3), "capture_30": round(cap[2], 3)}
        base.append(f"| {label} | {a_:.2f} | {P(cap[0])}% | {P(cap[1])}% | {P(cap[2])}% |")
    a_ = 1 - stats.mannwhitneyu(h["dist_to_water_m"], c["dist_to_water_m"]).statistic / (len(c) * len(h))
    R["baseline"]["dist_to_water_m"] = {"auc": round(float(a_), 3)}
    base.append(f"| Closeness to water seen since 1984 | {a_:.2f} | | | |")
    base.append(f"| Closeness to a lost 1915 tank | {R['lake_vs_valley']['auc_lake']:.2f} | | | |")

    # BBMP's own rating: do "severe" spots sit lower than "moderate" ones?
    sev = h["id"].map(clean["severity"])
    R["severity"] = {s: {"n": int((sev == s).sum()), "dip": round(pct(h.loc[sev == s, "rel_500"] <= DIP_M), 3),
                         "median": float(h.loc[sev == s, "rel_500"].median())} for s in ("severe", "moderate")}

    RESULTS_JSON.write_text(json.dumps(R, indent=2) + "\n")
    md = [
        "# Results", "",
        f"Flood spots: **{len(h)}**  |  Random points inside the city limits: **{len(c)}**  |  Neighbourhood controls: **{len(m)}**",
        f"(dropped because they sit on water that still exists: flood spots {R['dropped_on_water']['hotspot']}, random {R['dropped_on_water']['city']}, controls {R['dropped_on_water']['matched']})",
        "", "## A. The tanks of 1914-15", "",
        f"Tanks read off the survey sheets inside the city limits: **{R['tanks']['n_city']}**, covering {P(R['tanks']['area_city_ha'])} ha.",
        f"Gone (under 10% still water): {R['tanks']['gone']['n']} tanks, {P(R['tanks']['gone']['ha'])} ha.  "
        f"Shrunk (10 to 50%): {R['tanks']['shrunk']['n']}, {P(R['tanks']['shrunk']['ha'])} ha.  "
        f"Still there: {R['tanks']['still']['n']}, {P(R['tanks']['still']['ha'])} ha.",
        f"By area, {P(R['tanks']['water_left_pct'])}% of the 1915 tank surface is water today.", "",
        "| Question | BBMP flood spots | Random points | Difference |", "|---|---|---|---|", *lake_rows, "",
        "## B. The shape of the ground, and water seen by satellite since 1984", "",
        "| Question | BBMP flood spots | Random points | Difference |", "|---|---|---|---|", *rows, "",
        "Tests: Fisher's exact test for the yes/no rows, Mann-Whitney U for the medians.", "",
        "## C. Lake or valley?", "",
        "Tanks were built across valleys, so the two overlap. Each row asks what one is worth once the other is known.", "",
        "| Question | Answer |", "|---|---|", *lv, "",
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
        "- The 1915 tanks are what the survey sheets show: beds with a drawn embankment, and printed water.",
        "  Tanks already drained when the surveyors came, and beds drawn without an embankment, are missing.",
        "- Landsat starts in 1984 and a 30 m pixel cannot see a narrow drain, so the satellite water rows",
        "  miss lakes built over before 1984 and most rajakaluves.",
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
                  "Flood spots are no closer to water that satellites have seen", "Distance to the nearest water seen since 1984",
                  lambda v, _: "0" if v == 0 else f"{v / 1000:g} km",
                  [(R["dist_median"]["hot"], f"typical flood spot {P(R['dist_median']['hot'])} m", SPOT),
                   (R["dist_median"]["city"], f"typical random point {P(R['dist_median']['city'])} m", RAND)])
    fig.tight_layout()
    fig.savefig(CHARTS / "distance_to_water.png", dpi=170)
    plt.close(fig)

    fig, ax = plt.subplots(figsize=(8.4, 3.9))
    dot_histogram(ax, h["dist_lost_m"].clip(upper=1999), c["dist_lost_m"].clip(upper=1999), 0, 2000, 100,
                  "Flood spots and the lost tanks of 1915", "Distance to the nearest tank that is now gone or shrunk",
                  lambda v, _: "0" if v == 0 else f"{v / 1000:g} km",
                  [(R["losttank_dist_median"]["hot"], f"typical flood spot {P(R['losttank_dist_median']['hot'])} m", SPOT),
                   (R["losttank_dist_median"]["city"], f"typical random point {P(R['losttank_dist_median']['city'])} m", RAND)])
    fig.tight_layout()
    fig.savefig(CHARTS / "distance_to_lost_tank.png", dpi=170)
    plt.close(fig)

    print(RESULTS_MD.read_text())


if __name__ == "__main__":
    main()
