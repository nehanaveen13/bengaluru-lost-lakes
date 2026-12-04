# Where Bengaluru floods

Bengaluru was once called the city of lakes, and every monsoon someone points out that the flooded neighbourhoods were built on lake beds. This project tests that claim: the city corporation's own list of flood-prone spots, checked against 40 years of satellite water records and the shape of the ground.

**[Open the live map](https://nehanaveen13.github.io/bengaluru-lost-lakes/)**

[![The map: flood spots as dots on a purple wash that marks low ground inside Bengaluru's city limits](docs/preview.jpg)](https://nehanaveen13.github.io/bengaluru-lost-lakes/)

## What the data says

1. **Flood spots are no closer to lakes that satellites can see.** 31% of BBMP's flood spots have had water within 500 m at some point since 1984. For random points in the city it is 37%. If anything, flood spots sit a little farther from water (4% vs 9% have it within 150 m).
2. **They sit in the valleys.** 60% of flood spots lie at least 1 m below the land within 500 m, against 39% of random points. Look wider and it gets clearer: against the land within 1 km it is 75% vs 42%. The typical flood spot is about 2 m lower than its surroundings; the typical random point is level.
3. **BBMP's list needs cleaning before anyone builds on it.** 18 of its 209 points are missing coordinates, fall outside the city, or sit in the wrong zone (one Mahadevapura point is in west Bengaluru). Five more are exact duplicates.

| | BBMP flood spots | Random points in the city | Difference |
|---|---|---|---|
| Water within 500 m at any time since 1984 | 31% | 37% | p = 0.10 |
| Water within 150 m at any time since 1984 | 4% | 9% | p = 0.02 |
| Water within 150 m that has since disappeared | 2% | 3% | p = 0.25 |
| Typical distance to the nearest water | 724 m | 675 m | p = 0.05 |
| Sits at least 1 m below the land within 500 m | 60% | 39% | p < 0.001 |
| Typical height vs. the land within 500 m | -1.9 m | +0.2 m | p < 0.001 |

186 usable flood spots against 986 random points inside BBMP's limits. Full numbers: [outputs/results.md](outputs/results.md).

![Flood spots sit lower than their surroundings](outputs/charts/height_vs_surroundings.png)

![Flood spots are no closer to old or current lakes](outputs/charts/distance_to_water.png)

## Does the valley finding hold up?

I tried to break it six ways. It held each time.

| Test | Why | Result |
|---|---|---|
| Neighbourhood controls | Maybe BBMP only looked in hilly parts of town. Compare each spot with 4 random points 300 to 1,500 m away. | 68% of flood spots are lower than the typical point nearby. Chance would give 50% (p < 0.001). |
| Smoothed terrain | The elevation data partly includes buildings, so a road can read lower than the roofs beside it. Average the ground over 150 m first, then compare with the land within 1 km. | 77% vs 43% sit 1 m or more below (p < 0.001). Typical values: -5.0 m vs +0.2 m. |
| Other radii | Why 500 m? | 250 m: 45% vs 34% (p = 0.01). 1,000 m: 75% vs 42% (p < 0.001). The wider the view, the clearer the valley. |
| Other cut-offs | Why 1 m? | 0.5 m: 65% vs 44%. 2 m: 50% vs 30% (both p < 0.001). |
| De-clustered spots | BBMP lists some drains several times, which could double-count one dip. Keep only spots at least 250 m apart (166 of 186). | 57% vs 39% (p < 0.001). |
| Bootstrap | How wide is the uncertainty on the 21-point gap? | 95% interval: 13 to 28 points. |

As a single predictor, the valley score (150 m average vs 1 km average) ranks flood spots above random points with an AUC of 0.73, and the lowest 20% of the city's ground holds 53% of the flood spots. Closeness to water scores 0.45, worse than a coin flip.

One thing the terrain does not explain: BBMP's own "severe" rating. Severe spots are no lower than moderate ones (54% vs 62% are 1 m dips), so the rating is tracking something else, likely drain condition.

## So is the lake story wrong?

Not necessarily. It may be true in a form this test cannot see:

- **Most of the loss happened before 1984.** IISc counts 209 lakes in Bengaluru that had fallen to 93 by 2011. Landsat's water record only starts in 1984, so a lake filled in the 1970s looks like ordinary land here.
- **The lakes were built in the valleys.** Bengaluru's old tanks were chained down the same valleys the flood spots sit in. "Floods happen in valleys" and "floods happen where lakes were" may be the same statement.
- **The drains are too narrow to see.** The rajakaluves that carry water between lakes are often only a few metres wide. A 30 m satellite pixel misses them.
- **Eleven named lost lakes don't settle it.** The map marks 11 lakes recorded as built over (Majestic bus stand, Kanteerava stadium, KR Market and others). 7 of them have a BBMP flood spot within 1 km, but so do 69% of random points in the same part of the city ([details](outputs/lost_lakes_nearest_spots.csv)).

What would settle it: digitising the 1970s Survey of India maps of the lakes and the rajakaluve network, then rerunning the same comparison.

## Why it matters for a warning product

If you were building flood alerts for Bengaluru residents, this suggests:

- **Start with terrain, not lake maps.** A valley score from free elevation data already separates flood spots from ordinary places. Lake proximity from satellites does not.
- **Fix the input list first.** Nearly one in ten official points cannot be placed correctly. An alert tied to a wrong coordinate warns the wrong street.
- **Rainfall is the trigger, terrain is the filter.** "Heavy rain is forecast and you live in a dip" is a specific, explainable message. The map's "Check any place" tool is a first sketch of that: click anywhere and it reads the ground there.

## What comes next

**[PLAN.md](PLAN.md)** is the data science plan for turning this finding into a flood-proneness score for every 100 m square of the city: the grid, the labels problem, features, validation that does not leak, targets set in advance, and how a score becomes an alert.

## How it works

| Step | Script | What it does |
|---|---|---|
| 1 | `scripts/01_clean_points.py` | Checks BBMP's 209 points for missing, out-of-city, wrong-zone and duplicate coordinates. Writes the clean list and [a data quality report](outputs/data_quality_report.md). |
| 2 | `scripts/02_city_boundary.py` | Merges BBMP's 243 ward outlines into one city boundary. |
| 3 | `scripts/03_sample_points.py` | Measures water history and terrain around every flood spot, 1,000 random points inside the city limits, and 4 neighbourhood controls per spot. |
| 4 | `scripts/04_analyze.py` | Runs the comparison and the stress tests, draws the charts. |
| 5 | `scripts/05_lost_lakes.py` | Measures how close flood spots are to 11 named lost lakes, with a baseline. |
| 6 | `scripts/06_build_map_data.py` | Packs everything the map needs into one file. |

```bash
pip install -r requirements.txt
python scripts/01_clean_points.py
python scripts/02_city_boundary.py
python scripts/03_sample_points.py     # downloads public map tiles
python scripts/04_analyze.py
python scripts/05_lost_lakes.py
python scripts/06_build_map_data.py
python tests/test_measure.py           # 6 tests on made-up terrain with known answers
```

No Python? [docs/tools/measure.html](https://nehanaveen13.github.io/bengaluru-lost-lakes/tools/measure.html) runs step 3 in a browser in about half a minute. It is the same code in JavaScript, and a test checks that the two versions agree to the last digit. The numbers in this repository came from that browser run.

**Measures used**

- *Water nearby*: any pixel within 150 m or 500 m that Landsat saw as water at any time from 1984 to 2021 (JRC Global Surface Water, "transitions" layer).
- *Height vs. surroundings*: the point's elevation minus the average elevation within 500 m. Negative means a dip. Also computed for 250 m and 1 km.
- *Low ground on the map*: the average elevation within about 60 m minus the average within 1 km, worked out in the browser for every pixel at the zoom you are looking at, down to about 19 m per pixel (the 30 m elevation data goes no finer). Zoom in far enough and you see the individual cells.
- *Fair baseline*: random points are drawn inside BBMP's limits with a fixed seed. Points sitting on water that still exists are dropped from every group.

## Limits

- The water record starts in 1984 and works at 30 m. Older and smaller water bodies are invisible to it.
- Weed-covered lakes such as Bellandur can read as "water lost", because the satellite sees vegetation, not water.
- The elevation data is SRTM, a 30 m surface model from 2000 that partly includes buildings and flyovers. It is good enough for "is this a dip", not for flood depth. The smoothed-terrain test exists to check that the result is not an artefact of this.
- BBMP's list marks where drains fail, as reported to BBMP. A valley with a working drain is not on it, and neither is a flood nobody reported.
- The BBMP list was transcribed from the PDF published by Citizen Matters. Zone labels for a few sections were inferred because the PDF's headings are out of order. Spot-check any row you rely on against [the source](https://citizenmatters.in/wp-content/uploads/2020/06/SWD-Vul-lat-long-details-18.5.2020-1.pdf).
- Lost-lake rings sit at the OpenStreetMap location of the landmark built on each lake, not at the old shoreline.
- This is a reading of the ground, not an official flood warning.

## Repository layout

```
data/       BBMP flood spots (raw and cleaned), city boundary, named lost lakes, flood events from the news
scripts/    the six steps
tests/      checks on the measuring code
outputs/    results, charts, data quality report, per-point measurements
docs/       the live map and the browser measuring tool (served by GitHub Pages)
```

## Sources

- BBMP Storm Water Drain department, list of vulnerable points 2020-21 with coordinates, published by [Citizen Matters](https://citizenmatters.in/bengaluru-rain-flooding-stormwater-drains-vulnerable-areas-list/)
- Pekel, J.-F., Cottam, A., Gorelick, N., Belward, A. (2016). High-resolution mapping of global surface water and its long-term changes. *Nature* 540, 418-422. Data: EC JRC/Google.
- Terrarium elevation tiles (Mapzen, AWS Open Data), from SRTM in this region
- City limits: BBMP ward boundaries from [DataMeet Municipal Spatial Data](https://github.com/datameet/Municipal_Spatial_Data)
- Ramachandra, T.V. et al., IISc Energy and Wetlands Research Group: [Decaying lakes of Bengaluru](https://wgbis.ces.iisc.ac.in/energy/water/paper/Decaying_lakes_of_Bengaluru/) and [Koramangala floods: causes (ENVIS TR 131, 2017)](https://wgbis.ces.iisc.ac.in/energy/water/paper/ETR131/section2.html)
- Lost lakes and what stands on them: [The News Minute](https://www.thenewsminute.com/article/lost-lakes-bengaluru-majestic-bus-stand-stadiums-they-all-have-one-thing-common-44005) (from the Karnataka environment department's records), [Asianet Newsable](https://newsable.asianetnews.com/south/why-bengaluru-drowns-in-every-rainy-season), Unnikrishnan and Nagendra, [The Lost Lakes of Bangalore](https://www.environmentandsociety.org/arcadia/lost-lakes-bangalore) (2018). Landmark locations: OpenStreetMap.
- Lakes as chains along the valleys: [Mongabay India](https://india.mongabay.com/2025/04/the-city-of-lakes-battles-a-deepening-water-crisis/) (2025)
- Flood events on the map: linked news reports in [data/flood_events.csv](data/flood_events.csv)
- Basemap: Esri Light and Dark Gray Canvas (Esri, HERE, Garmin, OpenStreetMap contributors)

Related work: [urban-flood-ml](https://github.com/agambear25/urban-flood-ml) maps flood-prone areas across four Indian cities with satellite radar and machine learning.

## License

Code: MIT. Data belongs to its sources above; check their terms before reuse.

By Neha Naveen. Built with AI assistance (Claude).
