# Data science plan: from a finding to a flood-risk score

By Neha Naveen

The analysis in this repository read the tanks off a 1915 survey map, tested whether Bengaluru floods where they stood, and found that the valley explains the flood spots better than the lost tank does. This plan turns that finding into a model: a flood-proneness score for every 100 m square of the city, tested against floods it has never seen, that could drive a "prepare today" alert when heavy rain is forecast.

Nothing below is built yet unless it says so.

## 1. The question

**For any 100 m square in Bengaluru, how likely is it to waterlog in a heavy-rain event, compared with the rest of the city?**

The output is a relative score (which places first), not a flood depth and not a forecast. It becomes a warning only when combined with rainfall (section 7).

Who would use it: a resident deciding whether to move a car tonight, a ward engineer deciding which drains to desilt first, a product team deciding whom to alert.

## 2. Where the project is today

| Done | Result |
|---|---|
| Cleaned BBMP's 2020 list | 186 usable flood spots out of 209 |
| Read 154 tanks off the 1914-15 Survey of India sheets | 91 are gone or shrunk ([how](README.md#how-the-1915-tanks-were-read)) |
| Tested the "lost lakes" claim against them | Flood spots sit beside lost tanks about twice as often as chance (9% vs 4%), but distance to a lost tank only scores 0.56 AUC |
| Asked lake or valley | Once height is known, a lost tank adds x 1.2 (range 0.6 to 2.3): nothing measurable |
| Found the terrain signal | 60% of flood spots sit 1 m or more below their surroundings, against 39% of random points |
| Stress-tested it six ways | Held every time ([results](outputs/results.md)) |
| Drew low ground for the whole city | The map's purple layer, computed down to about 19 m pixels |

**The baseline any model must beat** is a single number, the valley score (average height within 150 m minus average within 1 km):

- AUC 0.73 at ranking flood spots above random city points
- The lowest 20% of the city's ground by this score holds 53% of the flood spots
- The lowest 10% holds 32%

If a model with twenty features cannot beat one subtraction, it is not worth shipping.

## 3. The grid

The unit of analysis is a **100 m square**. BBMP's limits cover about 715 km², so that is roughly 71,500 cells.

| Grid | Cells | Use |
|---|---|---|
| 30 m | about 795,000 | The elevation data's own resolution. Terrain features are computed here. |
| **100 m** | **about 71,500** | **The modelling grid.** Terrain features are averaged up to it; labels are attached to it. |
| Ward (243) | 243 | Reporting only: totals a ward engineer can act on. |

Why not model at 30 m: BBMP's coordinates are not that precise. Its own list gives each spot a buffer anywhere from 10 m to 1 km, and 18 of 209 points could not be placed at all. A finer grid than the labels support would only produce confident-looking noise.

## 4. Labels: what counts as "it flooded here"

This is the weakest part of the project and the first thing to fix.

| Source | Have it? | Problem |
|---|---|---|
| BBMP flood-vulnerable points, 2020 | Yes, 186 | A list of drain failures reported to BBMP, not of every flood |
| Floods in the news, 2017 to 2024 | 7 events, in `data/flood_events.csv` | Far too few; located by neighbourhood only |
| BBMP's lists from later years | To collect | Format changes year to year |
| Traffic police waterlogging advisories | To confirm they are archived | Roads only |
| Satellite radar (Sentinel-1) after big storms | To build in Earth Engine | Sees open water well, streets between buildings badly |
| Resident reports (complaints, social posts) | To scope | Follows who complains, not only where it floods |

A cell is marked positive if it falls inside a listed point's buffer (BBMP's own radius where given, otherwise 100 m).

**There are no true negatives.** A cell with no report may flood every year with nobody recording it. So this is treated as a presence-and-background problem: the model learns what flood cells look like compared with the city at large, and is judged on how many known floods it ranks near the top, never on "accuracy".

## 5. Features, per cell

All from free data. Grouped so the model can be run with and without each group.

| Group | Features | Source | Status |
|---|---|---|---|
| Terrain | Valley score at 250 m, 500 m, 1 km; slope | SRTM via Terrarium tiles | Built for points; to extend to the grid |
| Drainage | Upstream area, height above nearest drainage line, distance to a valley line | MERIT Hydro | To build (Earth Engine) |
| Drains | Distance to a mapped drain or stream | OpenStreetMap waterways; BBMP storm water drain maps if obtainable | To build |
| Water history | Distance to water seen since 1984; lost-water flag | JRC Global Surface Water | Built; no signal so far, kept as a check |
| Old tanks | Distance to the nearest 1915 tank; on a lost bed or not; downstream of an embankment | This repository's `data/lakes_1915.geojson` | Built; adds nothing to the valley score alone, worth retesting inside a full model |
| Surface | Share of the cell that is built up; share that is open ground | ESA WorldCover (10 m) | To build |
| Roads | Underpasses and bridges nearby; road density | OpenStreetMap | To build |
| Better ground | The same terrain features from a DEM with buildings removed | FABDEM | To build; tests whether buildings in SRTM distort the result |

Rainfall is deliberately **not** a feature here. It varies by storm, not by place, and enters at the alert stage.

Kept out of the model on purpose: ward name, zone, population, property values. They predict where floods get *reported*, which is not the same thing.

## 6. Modelling and validation

**Models, in order.** Each must beat the one before to earn its complexity.

1. Valley score alone (the baseline above).
2. Logistic regression on the terrain and drainage groups. Easy to explain: every cell's score is a weighted sum you can read.
3. Gradient-boosted trees (scikit-learn) on all groups.

**Validation.** Neighbouring cells look alike, so a random train/test split would leak answers and flatter the model. Two honest tests instead:

- **Leave one zone out.** Train on all BBMP zones but one, predict the held-out zone, repeat for each zone.
- **Leave the future out.** Train on the 2020 list only. Test on floods reported after 2020, such as the September 2022 Outer Ring Road floods and the October 2024 Yelahanka floods.

**Measures**, chosen for rare events:

- Capture rate: of the known flood cells, what share fall in the top 10% and top 20% of cells by score.
- AUC against background cells, for comparison with the baseline.
- Calibration: do cells scored "1 in 5" turn out positive about one time in five.

**Targets, set now so they cannot drift later:**

| Measure | Baseline (valley score) | Target on held-out zones |
|---|---|---|
| Flood spots in the top 20% of cells | 53% | 65% or more |
| AUC | 0.73 | 0.80 or more |
| Post-2020 events in the top 20% of cells | not yet measured | no worse than the held-out zone result |

If the model misses these, the write-up says so and the valley score stays as the product.

**Checks carried over from the current analysis:** neighbourhood-matched controls, de-clustered spots, and a run on terrain features alone to see how much the other groups really add.

## 7. From score to alert

A score says where. Rain says when.

- Rule to test first: alert a cell when its score is in the city's top 10% **and** the forecast crosses the India Meteorological Department's "heavy rain" line (64.5 mm in 24 hours).
- Back-test: replay September 2022 and October 2024. For the places that flooded, would the alert have fired? For the rest of the city, how many false alarms?
- Rainfall data to obtain: IMD gridded daily rainfall and satellite estimates (GPM IMERG) for back-tests; Karnataka's KSNDMC rain gauges for hourly intensity, if access is granted.

The map's "Check any place" tool is the first sketch of the user-facing end: it already reads the ground at any point in the city.

## 8. Phases

| Phase | Work | Output | Rough effort |
|---|---|---|---|
| 0 | Finding, stress tests, map | This repository | Done |
| 1 | Build the 100 m grid; terrain features for every cell | `grid.parquet`, a city-wide valley map checked against the point results | 1 week |
| 2 | Labels: later BBMP lists, more news events with dates, radar flood masks | A dated, sourced label table; a count of positives per year | 2 to 3 weeks |
| 3 | Remaining features in Earth Engine | Feature table with a data dictionary | 2 weeks |
| 4 | Models 1 to 3, both validation schemes | Results table against the targets above, including failures | 2 weeks |
| 5 | Alert back-test on 2022 and 2024 | Hit and false-alarm rates; a go or no-go note | 1 week |
| 6 | Score layer on the map; one-page write-up | Updated live map | 1 week |

Phase 2 decides everything after it. If it yields fewer than a few hundred dated positives outside the 2020 list, the "leave the future out" test is too thin to trust and the plan stops at an improved terrain score.

## 9. Risks

- **Labels follow voice.** Well-connected neighbourhoods get on BBMP's list faster. A model trained on that list can learn where people complain. Mitigation: radar-derived labels, and reporting-related variables kept out of the features.
- **False comfort.** A low score will be read as "safe". It only means "no terrain reason and no report". The map already says a reading is not a forecast; the score layer must say it too.
- **Old elevation data.** SRTM is from 2000. Flyovers, filled lakes and new layouts since then are missing. Mitigation: compare with FABDEM and flag cells where the two disagree.
- **Harm from publishing.** A public flood-risk map can affect rents and insurance. Scores are published at 100 m, never per building, with the method and limits beside them.

## 10. Open questions

1. Can BBMP's storm water drain network be obtained as map data? Drain condition probably explains what terrain cannot, including BBMP's own "severe" rating.
2. The 1915 tank layer misses dry beds that had no clear outline on the sheet, and lakes built over before 1915 (Siddikatte, Karanji). Would the 1938 and 1958 editions of the same sheets, or the 1970s ones, fill those in and date when each tank went?
3. How many dated flood reports exist per storm? This sets how far section 7 can go.
