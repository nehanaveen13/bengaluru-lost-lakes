# Bengaluru's lost lakes

Every monsoon we hear the same thing: Bengaluru floods because it built over its lakes. I wanted to see how true that is. So I dug out the Survey of India's 1915 maps of the city, pulled every lake off them, laid them over today's map, and checked what happened to each one. Then I compared them with the places BBMP says flood.

**Tank or lake?** Same thing. Nearly every lake in Bengaluru is man-made. Somebody dammed a valley with an earth bank to hold the monsoon rain. The old word for that is a tank (kere in Kannada), and that's the word on the 1915 maps. The live map says "lake". In this README I say "tank" when I'm talking about the old maps.

**[Open the live map](https://nehanaveen13.github.io/bengaluru-lost-lakes/)**, or start with **[the tour of nine lost lakes](https://nehanaveen13.github.io/bengaluru-lost-lakes/#tour)**. At each stop you get the 1915 map on one side and today's satellite photo on the other.

[![The tour at its first stop: the 1915 sheet shows Dharmambudhi tank holding water, and across the divider the same outline lies over today's Majestic bus station](docs/tour.jpg)](https://nehanaveen13.github.io/bengaluru-lost-lakes/#tour)

[![The map: tanks from the 1915 survey sheets drawn over Bengaluru, lost ones in ochre and surviving ones in blue](docs/preview.jpg)](https://nehanaveen13.github.io/bengaluru-lost-lakes/)

## What I found

1. **There were 155 tanks inside today's city limits, and 92 of them are gone or shrunk.** 51 are gone (less than a tenth of the old tank is water today), 41 have shrunk to less than half, and 63 are still there. By area, 47% of what was water in 1915 is dry land now. Majestic bus stand used to be Dharmambudhi tank, Kanteerava stadium was Sampangi, and the KGA golf course was Challaghatta.
2. **Yes, flood spots are more common next to lost tanks, but not by much.** 17 of BBMP's 186 flood spots (9%) are within 150 m of a lost tank. For random points in the city it's 4% (p = 0.009). Tanks that still have water don't show this at all (3% vs 5%).
3. **The valley matters more than the tank.** Every tank was made by damming a valley, and flood spots love valleys. 60% of them sit at least 1 m below the land around them, against 39% of random points. Once I account for how low a place is, a lost tank next door raises its odds of being a flood spot only 1.2 times (95% range 0.6 to 2.3), which could mean no effect at all. Each extra metre of depth raises the odds 1.16 times, tank or no tank.
4. **BBMP's flood list needs cleaning before anyone builds on it.** 18 of its 209 points have no coordinates, fall outside the city, or sit in the wrong zone (one Mahadevapura point is in west Bengaluru). Five more are exact duplicates.

| | BBMP flood spots | Random points in the city | Difference |
|---|---|---|---|
| Standing on the bed of a lost tank | 4% (8) | 1% (14) | p = 0.01 |
| Within 150 m of a lost tank | 9% (17) | 4% (42) | p = 0.009 |
| Within 500 m of a lost tank | 30% | 19% | p = 0.001 |
| Within 150 m of a tank that still holds water | 3% | 5% | p = 0.27 |
| Sits at least 1 m below the land within 500 m | 60% | 39% | p < 0.001 |
| Typical height vs. the land within 500 m | -1.9 m | +0.2 m | p < 0.001 |

That's the 186 flood spots I could place on a map, against 986 random points inside BBMP limits. A "lost" tank is one that's gone or shrunk. All the numbers are in [outputs/results.md](outputs/results.md).

![Distance from each flood spot to the nearest lost tank](outputs/charts/distance_to_lost_tank.png)

![Flood spots sit lower than their surroundings](outputs/charts/height_vs_surroundings.png)

## Lake or valley?

These two are tangled up, because a tank is a dam across a valley. So the question I asked is what each one tells you once you already know the other.

| Question | Answer |
|---|---|
| Beside a lost tank, nothing else known | Odds of being a flood spot x 2.3 (95% range 1.2 to 3.9) |
| Beside a lost tank, once the height against the land within 1 km is known | x 1.2 (0.6 to 2.3) |
| Each metre lower, once tanks are known | x 1.16 (1.12 to 1.20) |
| In the lowest fifth of the city's ground | 12% of flood spots and 12% of random points are beside a lost tank |
| Ranking flood spots above random points (AUC, 0.5 is a coin flip) | Distance to a lost tank 0.56. Valley score 0.73. Both together 0.73 |

How I read it: a lost tank is a good sign that you're on low ground, and low ground floods whether or not there was ever a tank on it. The lake story is true, but it only covers about one flood spot in eleven.

## How I got the tanks off the 1915 maps

**The sheets.** Six Survey of India one-inch sheets (57 G/8, G/12, G/16, H/5, H/9 and H/13), printed in 1914 and 1915, scanned by the [Old Survey of India Maps](https://zenodo.org/records/18140156) archive on Zenodo (CC BY 4.0). The archive is one 3.9 GB zip. The code reads only those six scans out of it by byte range, about 28 MB.

**Recognising a tank.** On these sheets a tank's bed is left as bare paper, or printed blue where it held water at survey time. It is closed in by a black outline and has a heavier embankment line on its downstream side. Fields around it carry a yellow tint. [docs/tools/oldlakes.js](docs/tools/oldlakes.js) sorts every pixel into paper, water blue, ink, tree green and street red, finds pale or blue shapes, and keeps those with an outline and an embankment.

**Checking by eye.** The rules proposed 410 shapes in and around the city. Each one was then looked at against the sheet, and 204 were thrown out: bare hilltops, compounds, strips beside railways, stretches of stream. That left 206 outlines. The rejected shapes are listed in the code by position, so the check is repeatable.

**One traced by hand.** The sheet prints "Shule Tank" beside what is now the football stadium, but by 1915 only a pond of a third of a hectare was left, too small for the rules. Its printed water was traced by hand on the same scan and kept in its own file, [data/lakes_1915_hand.geojson](data/lakes_1915_hand.geojson), so it stays clear which outlines a person drew. With it, 155 tanks stand inside the city limits.

**Placing them on today's map.** Each sheet's printed frame gives its corners in latitude and longitude. Old sheets sit on the Everest datum, so each sheet's blue water was slid over the satellite water record until most of it landed on water. The six sheets, fitted separately, asked for 50 to 140 m west and 100 to 140 m north. The textbook shift for this datum at Bengaluru is about 130 m west and 155 m north. The median fit (120 m west, 130 m north) is applied to all six. Outlines are good to about 50 m.

**What became of each one.** The share of a 1915 outline that is water today, where "water" means inside an OpenStreetMap water body or current water in the satellite record. Under 10% is "gone", 10 to 50% is "shrunk", the rest "still there".

**Does it look right?** Nine of eleven lost lakes named in news reports are on the map and read as gone: Dharmambudhi, Sampangi, Shoolay, Akkitimmanahalli, Challaghatta, Koramangala, Domlur, Kadugondanahalli and Nagashettihalli. The other two, Siddikatte (KR Market) and Karanji (Gandhi Bazaar), are already streets on the 1915 sheet, so there was no lake left to read. One placement differs from the usual telling: the sheet prints "Kormangal Tank" over what is now L.R. Nagar and the dairy institute grounds, and the National Games Village, which news reports put on that lake's bed, stands a few hundred metres east of its old embankment. Ulsoor, Hebbal, Bellandur, Madiwala and Varthur read as still there. One of the eight flood spots found standing on a lost bed is BBMP's "ST Bed Koramangala", a layout named after the tank bed it was built on.

You don't need Python or GIS to redo any of this. [docs/tools/oldlakes.html](https://nehanaveen13.github.io/bengaluru-lost-lakes/tools/oldlakes.html) rebuilds the whole layer in a browser in about three minutes (run on the published site, it gave back the committed file character for character, apart from the OpenStreetMap timestamp). On the live map, the **1915 map** button lays the six sheets under the city, and **Compare** splits the view between the sheet and today's satellite image, so you can check any outline against the print.

## Does the valley finding hold up?

I tried to break it six ways. It held each time.

| Test | Why | Result |
|---|---|---|
| Neighbourhood controls | Maybe BBMP only looked in hilly parts of town. Compare each spot with 4 random points 300 to 1,500 m away. | 68% of flood spots are lower than the typical point nearby. Chance would give 50% (p < 0.001). |
| Smoothed terrain | The elevation data partly includes buildings, so a road can read lower than the roofs beside it. Average the ground over 150 m first, then compare with the land within 1 km. | 77% vs 43% sit 1 m or more below (p < 0.001). Typical values: -5.0 m vs +0.2 m. |
| Other radii | Why 500 m? | 250 m: 45% vs 34% (p = 0.010). 1,000 m: 75% vs 42% (p < 0.001). The wider the view, the clearer the valley. |
| Other cut-offs | Why 1 m? | 0.5 m: 65% vs 44%. 2 m: 50% vs 30% (both p < 0.001). |
| De-clustered spots | BBMP lists some drains several times, which could double-count one dip. Keep only spots at least 250 m apart (166 of 186). | 57% vs 39% (p < 0.001). |
| Bootstrap | How wide is the uncertainty on the 21-point gap? | 95% interval: 13 to 28 points. |

The lost-tank result doesn't hold up as well. Against neighbourhood controls, 56% of flood spots are closer to a lost tank than the typical point nearby, which chance alone could produce (p = 0.13).

One thing the terrain does not explain: BBMP's own "severe" rating. Severe spots are no lower than moderate ones (54% vs 62% are 1 m dips), so the rating is tracking something else, likely drain condition.

## Why it matters for a warning product

If you were building flood alerts for Bengaluru residents, this suggests:

- **Start with the terrain.** A valley score made from free elevation data already separates flood spots from ordinary places. A lost-lake map doesn't improve that ranking, but it does help explain to someone why their street sits where it does.
- **Keep the old map for the message and use ground height for the score.** People remember "your road is on the bed of a tank from the 1915 map". But "your road is 5 m below the land around it" is what predicts flooding.
- **Clean the input list first.** Nearly one in ten official points can't be placed correctly, and an alert tied to a wrong coordinate warns the wrong street.
- **Combine rain with terrain.** "Heavy rain is forecast and you live in a dip" is specific and easy to explain. The "Check your own street" tool on the map is a first sketch of that. Tap anywhere and it tells you how low the ground is and which 1915 tank is nearest.

## My street this week

This is the part that gives people a reason to come back. On the **Explore** page you can save a few places (home, office, school). Every time you open the site, it fetches the 7-day rain forecast and sets it against how low each of your places sits.

| | Ordinary ground | Low: a dip of 1 to 3 m, or level ground that is on BBMP's flood list or an old lake bed | Very low: a dip of 3 m or more, or a smaller dip that is also on the list or a lake bed |
|---|---|---|---|
| **A wet day** (15 mm or more) | Nothing to watch | Low | Medium |
| **A heavy day** (50 mm or more, or 20 mm in a single hour) | Low | Medium | High |

No rain means nothing to watch, however low the ground.

These are rules of thumb that I chose. They are written out in [docs/tools/watch.js](docs/tools/watch.js) and checked by `tests/test_watch.js`. It is not a flood forecast. There's no record of which streets flooded on which days, so there's nothing to fit a real probability to ([PLAN.md](PLAN.md) covers what that would take).

- Your places are saved in your own browser and nowhere else. The site has no server and no accounts.
- The forecast comes from [Open-Meteo](https://open-meteo.com/) (CC BY 4.0). Its grid is roughly 10 km, so two places in the same part of town get the same rain.
- Bengaluru is mostly dry from December to March, so there's a "pretend monsoon week" button that shows how the page behaves when it rains.
- On a phone you can add the site to your home screen and open it like an app.

## What comes next

**[PLAN.md](PLAN.md)** is the data science plan for turning this into a flood-proneness score for every 100 m square of the city: the grid, the labels problem, features, validation that does not leak, targets set in advance, and how a score becomes an alert.

## How it works

| Step | Where | What it does |
|---|---|---|
| 1 | `scripts/01_clean_points.py` | Checks BBMP's 209 points for missing, out-of-city, wrong-zone and duplicate coordinates. Writes the clean list and [a data quality report](outputs/data_quality_report.md). |
| 2 | `scripts/02_city_boundary.py` | Merges BBMP's 243 ward outlines into one city boundary. |
| 3 | `scripts/03_sample_points.py` or [measure.html](https://nehanaveen13.github.io/bengaluru-lost-lakes/tools/measure.html) | Measures satellite water history and terrain around every flood spot, 1,000 random points inside the city limits, and 4 neighbourhood controls per spot. |
| 3b | [oldlakes.html](https://nehanaveen13.github.io/bengaluru-lost-lakes/tools/oldlakes.html) | Reads the 1915 tanks off the survey sheets and writes `data/lakes_1915.geojson`. Browser only. The one hand-traced outline is in `data/lakes_1915_hand.geojson`. |
| 4 | `scripts/04_old_lakes.py` | Labels each tank gone, shrunk or still there, and measures every point's distance to the nearest tank of each kind. |
| 5 | `scripts/05_analyze.py` | Runs the comparisons, the lake-or-valley model and the stress tests, draws the charts. |
| 6 | `scripts/06_build_map_data.py` | Packs everything the map needs into one file. |

```bash
pip install -r requirements.txt
python scripts/01_clean_points.py
python scripts/02_city_boundary.py
python scripts/03_sample_points.py     # downloads public map tiles
python scripts/04_old_lakes.py
python scripts/05_analyze.py
python scripts/06_build_map_data.py
python tests/test_measure.py           # 6 tests on made-up terrain with known answers
node tests/test_oldlakes.js            # the tank finder, on a made-up map sheet
node tests/test_watch.js               # the watch-level rules
```

Steps 3 and 3b in this repository were run in a browser. For step 3 the same code exists in Python, and a test checks that the two versions agree to the last digit. Step 3b reads scanned images, so it exists only as browser code.

**Measures used**

- *Lost tank*: a tank on the 1914-15 sheets of which under half is water today. *Beside* means within 150 m of its old outline.
- *Height vs. surroundings*: the point's elevation minus the average elevation within 500 m. Negative means a dip. Also computed for 250 m and 1 km.
- *Valley score*: the average elevation within 150 m minus the average within 1 km. This is the "how low" number in the lake-or-valley model.
- *Low ground on the map*: the average elevation within about 60 m minus the average within 1 km, worked out in the browser for every pixel at the zoom you are looking at, down to about 19 m per pixel.
- *Water seen by satellite*: any pixel Landsat saw as water at any time from 1984 to 2021 (JRC Global Surface Water, "transitions" layer).
- *Fair baseline*: random points are drawn inside BBMP's limits with a fixed seed. Points sitting on water that still exists are dropped from every group.

## Limits

- **The tank layer comes from reading a printed map. Nobody surveyed anything.** Tanks already drained when the surveyors came are not on the sheets. Siddikatte and Karanji had already been built over by 1915. Dry beds that ran into other bare ground on the sheet were dropped. Ponds under half a hectare are ignored unless the sheet names them, and the one it does name was traced by hand.
- **The by-eye check was one quick pass** over thumbnail-sized crops, done with AI assistance. Expect a few wrong calls in both directions. A second pass by someone who knows the city's lakes would improve it.
- **"Gone" depends on today's maps.** A tank counts as water today if OpenStreetMap or the satellite record says so. A dry bed that is still open ground reads as gone even though nothing was built on it.
- The elevation data is SRTM, a 30 m surface model from 2000 that partly includes buildings and flyovers. It is good enough for "is this a dip", not for flood depth. The smoothed-terrain test exists to check that the result is not an artefact of this.
- BBMP's list marks where drains fail, as reported to BBMP. A valley with a working drain is not on it, and neither is a flood nobody reported.
- The BBMP list was transcribed from the PDF published by Citizen Matters. Zone labels for a few sections were inferred because the PDF's headings are out of order. Spot-check any row you rely on against [the source](https://citizenmatters.in/wp-content/uploads/2020/06/SWD-Vul-lat-long-details-18.5.2020-1.pdf).
- With 17 flood spots beside a lost tank, the lake-or-valley comparison rests on small numbers. The ranges in the table are wide for that reason.
- **Tree cover is a snapshot, not a record of loss.** The map's tree layer, and the "built over / under trees" line in each place reading, come from ESA WorldCover 2021 (10 m pixels). They show where the trees are, not what has been cut. I did look for a loss record. The global one (Hansen/UMD, via Global Forest Watch) shows only about 4 hectares lost inside BBMP limits since 2001, because it tracks dense, forest-like patches and can't see street and garden trees. A layer built from it would be almost blank and would wrongly suggest the city lost no trees, so it isn't on the map. Weed-covered lakes can read as vegetation in WorldCover. Built-over share is shown for information and is not part of the watch level, because I haven't tested whether it separates flood spots from ordinary places.
- None of this is an official flood warning. It's a personal project that reads old maps and the lie of the land.

## Repository layout

```
data/       BBMP flood spots (raw and cleaned), the 1915 tank outlines, city boundary, named lost lakes, flood events
scripts/    the numbered steps
tests/      checks on the measuring code and the tank finder
outputs/    results, charts, data quality report, per-point and per-tank tables
docs/       the live map (index.html, site.css, site.js), the watch-level rules and the two browser tools, served by GitHub Pages
```

## Sources

- Survey of India, one-inch topographic sheets 57 G/8, G/12, G/16, H/5, H/13 (1914) and 57 H/9 (1915). Scans: John Brown (curator), [57 Quad, 63/50 k scale, Topo Maps by Survey of India](https://zenodo.org/records/18140156), Old Survey of India Maps community, Zenodo, CC BY 4.0.
- Present-day water bodies: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, ODbL, fetched through the Overpass API. The `water_now_osm` column in the tank file is derived from them.
- Pekel, J.-F., Cottam, A., Gorelick, N., Belward, A. (2016). High-resolution mapping of global surface water and its long-term changes. *Nature* 540, 418-422. Data: EC JRC/Google.
- BBMP Storm Water Drain department, list of vulnerable points 2020-21 with coordinates, published by [Citizen Matters](https://citizenmatters.in/bengaluru-rain-flooding-stormwater-drains-vulnerable-areas-list/)
- Terrarium elevation tiles (Mapzen, AWS Open Data), from SRTM in this region
- Rain forecast: [Open-Meteo](https://open-meteo.com/) weather API, CC BY 4.0, free for non-commercial use
- Tree cover and built-up land: Zanaga, D. et al. (2022). ESA WorldCover 10 m 2021 v200. [doi.org/10.5281/zenodo.7254221](https://doi.org/10.5281/zenodo.7254221). CC BY 4.0. Read through the [Microsoft Planetary Computer](https://planetarycomputer.microsoft.com/dataset/esa-worldcover) data service.
- City limits: BBMP ward boundaries from [DataMeet Municipal Spatial Data](https://github.com/datameet/Municipal_Spatial_Data)
- Names of lost lakes and what stands on them: [The News Minute](https://www.thenewsminute.com/article/lost-lakes-bengaluru-majestic-bus-stand-stadiums-they-all-have-one-thing-common-44005) (from the Karnataka environment department's records), [Asianet Newsable](https://newsable.asianetnews.com/south/why-bengaluru-drowns-in-every-rainy-season), Unnikrishnan and Nagendra, [The Lost Lakes of Bangalore](https://www.environmentandsociety.org/arcadia/lost-lakes-bangalore) (2018). Landmark locations: OpenStreetMap.
- Ramachandra, T.V. et al., IISc Energy and Wetlands Research Group: [Decaying lakes of Bengaluru](https://wgbis.ces.iisc.ac.in/energy/water/paper/Decaying_lakes_of_Bengaluru/) and [Koramangala floods: causes (ENVIS TR 131, 2017)](https://wgbis.ces.iisc.ac.in/energy/water/paper/ETR131/section2.html)
- Flood events on the map: linked news reports in [data/flood_events.csv](data/flood_events.csv)
- Basemap: Esri Light and Dark Gray Canvas (Esri, HERE, Garmin, OpenStreetMap contributors)

Related work: MOD Foundation's [Bengaluru Watershed](https://mod-foundation.github.io/ecology_map/) map traces lost tanks from older historical maps. [urban-flood-ml](https://github.com/agambear25/urban-flood-ml) maps flood-prone areas across four Indian cities with satellite radar and machine learning.

## License

Code: MIT. The tank outlines in `data/lakes_1915.geojson` and `data/lakes_1915_hand.geojson` are derived from CC BY 4.0 scans and may be reused with credit to the Old Survey of India Maps archive and this project. Other data belongs to its sources above; check their terms before reuse.

By Neha Naveen. Built with AI assistance (Claude).
