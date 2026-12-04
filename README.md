# Bengaluru's lost lakes: do the floods land on them?

Bengaluru was once called the city of lakes, and every monsoon someone points out that the flooded neighbourhoods were built on lake beds. This project tests that claim with data: BBMP's own list of flood-prone spots, checked against 40 years of satellite water records and terrain.

**[Open the live map](https://nehanaveen13.github.io/bengaluru-lost-lakes/)**

![Flood spots sit in dips](outputs/charts/height_vs_surroundings.png)

## What the data says

1. **The flood spots are not closer to old lakes than a random spot in the city.** 31% of BBMP's flood spots had water within 500 m at some point since 1984; for random spots it is 34%. The median distance to the nearest water is about 720 m for both.
2. **What the flood spots share is low ground.** 59% of them sit at least 1 m below the land within 500 m, against 40% of random spots (p < 0.001). The median flood spot is 2 m lower than its surroundings; the median random spot is level.
3. **BBMP's list needs cleaning before anyone can use it.** 18 of its 209 points are missing coordinates, fall outside the city, or sit in the wrong zone (one Mahadevapura point is in west Bengaluru). Five more are exact duplicates.

| | BBMP flood spots | Random spots | Difference |
|---|---|---|---|
| Water within 500 m at any time since 1984 | 31% | 34% | 0.9x (p = 0.35) |
| Water within 150 m at any time since 1984 | 4% | 7% | 0.5x (p = 0.08) |
| Water within 150 m that has since disappeared | 2% | 3% | 0.6x (p = 0.61) |
| Sits at least 1 m below its surroundings | 59% | 40% | 1.5x (p < 0.001) |
| Median height vs. surroundings (500 m) | -2.0 m | 0.0 m | p < 0.001 |

186 usable flood spots against 989 random spots spread over the same part of the city. Full numbers: [outputs/results.md](outputs/results.md).

![Flood spots are not closer to old water](outputs/charts/old_water_nearby.png)

## So is the lake story wrong?

Not necessarily. It is older, or smaller, than this test can see:

- **Most of the loss happened before 1984.** IISc counts 209 lakes in Bengaluru that had fallen to 93 by 2011, and built-up land rising from about 8% of the city in 1973 to 74% in 2013. Landsat's water record only starts in 1984, so a lake filled in the 1970s looks like ordinary land here.
- **The drains are too narrow to see.** The rajakaluves that carry water between lakes are often only a few metres wide. A 30 m satellite pixel misses them, and IISc's flood studies point at narrowed and encroached drains as much as at lost lakes.
- **BBMP's list is about drains, not lakes.** Most entries are road junctions and drain bottlenecks ("RSD to be desilted", "railway under bridge needs another vent"). They mark where water gets stuck, which a dip in the road explains well.

**Named lost lakes.** The map also pins 11 lakes recorded as built over, at the landmark now standing on each: Dharmambudhi (Majestic bus stand), Sampangi (Kanteerava stadium), Siddikatte (KR Market), Koramangala (National Games Village) and others. 8 of the 11 have a BBMP flood spot within 1 km. That sounds telling, but 65% of random spots in the central city also have one within 1 km, and 11 lakes are too few to tell the two apart ([outputs/lost_lakes_nearest_spots.csv](outputs/lost_lakes_nearest_spots.csv)).

What would settle it: digitising the 1970s Survey of India maps of the lakes and the rajakaluve network, then rerunning the same comparison.

## Why it matters for a warning product

If you were building flood alerts for Bengaluru residents, this suggests:

- **Start with terrain, not lake maps.** A local-dip score from a free elevation model already separates flood spots from random places. Lake proximity from satellites does not.
- **Fix the input list first.** Nearly one in ten official points cannot be placed correctly. An alert tied to a wrong coordinate warns the wrong street.
- **Rainfall is the trigger, terrain is the filter.** A forecast of heavy rain plus "you live in a dip near a choked drain" is a specific, explainable message. "You live near a lake" is not, on this evidence.

## How it works

| Step | Script | What it does |
|---|---|---|
| 1 | `scripts/01_clean_points.py` | Checks BBMP's 209 points for missing, out-of-city, wrong-zone and duplicate coordinates. Writes the clean list and [a data quality report](outputs/data_quality_report.md). |
| 2 | `scripts/02_sample_water_history.py` | For each clean flood spot and 1,000 random spots inside the same area, reads 40 years of water history and terrain around the spot. No account needed. |
| 3 | `scripts/03_analyze.py` | Compares flood spots with random spots, runs the significance tests, draws the charts. |
| 4 | `scripts/04_lost_lakes.py` | Places 11 named lost lakes on the map and measures the distance to the nearest flood spots. |
| 5 | `scripts/05_city_boundary.py` | Merges BBMP's 243 ward outlines into the city limits drawn on the map. |

```bash
pip install -r requirements.txt
python scripts/01_clean_points.py
python scripts/02_sample_water_history.py   # downloads public map tiles, takes a few minutes
python scripts/03_analyze.py
python scripts/04_lost_lakes.py
python scripts/05_city_boundary.py   # needs shapely
```

Optional: `scripts/optional_earth_engine_check.py` reruns step 2 on Google Earth Engine at the data's native 30 m resolution (needs a free Earth Engine account).

**Measures used**

- *Water nearby*: any pixel within 150 m or 500 m that Landsat saw as water at any time from 1984 to 2021 (JRC Global Surface Water, "transitions" layer).
- *Water that has disappeared*: a pixel classed as lost permanent or lost seasonal water.
- *Height vs. surroundings*: the spot's elevation minus the average elevation within 500 m. Negative means a dip.
- *Fair baseline*: random spots are drawn inside the area the flood spots cover, with a fixed seed. Spots sitting on water that still exists are dropped from both groups.

## Limits

- The water record starts in 1984 and works at 30 m. Older and smaller water bodies are invisible to it.
- Weed-covered lakes such as Bellandur can read as "water lost", because the satellite sees vegetation, not water.
- The elevation data is SRTM (2000), which partly includes buildings and flyovers. It is good enough for "is this a dip", not for flood depth.
- BBMP's coordinates are only as precise as the list. Zone labels for a few sections were inferred because the PDF's headings are out of order.
- The BBMP list was transcribed from the PDF published by Citizen Matters. Spot-check any row you rely on against [the source](https://citizenmatters.in/wp-content/uploads/2020/06/SWD-Vul-lat-long-details-18.5.2020-1.pdf).
- This is a planning aid, not an official flood warning.

## Repository layout

```
data/       BBMP flood spots (raw and cleaned), random baseline, named lost lakes, flood events from the news
scripts/    the three steps, plus the optional Earth Engine check
outputs/    results, charts, data quality report, per-spot measurements
docs/       the live map (served by GitHub Pages)
```

## Sources

- BBMP Storm Water Drain department, list of vulnerable points 2020-21 with coordinates, published by [Citizen Matters](https://citizenmatters.in/bengaluru-rain-flooding-stormwater-drains-vulnerable-areas-list/)
- Pekel, J.-F., Cottam, A., Gorelick, N., Belward, A. (2016). High-resolution mapping of global surface water and its long-term changes. *Nature* 540, 418-422. Data: EC JRC/Google.
- Terrarium elevation tiles (Mapzen, AWS Open Data), from SRTM in this region
- Ramachandra, T.V. et al., IISc Energy and Wetlands Research Group: [Decaying lakes of Bengaluru](https://wgbis.ces.iisc.ac.in/energy/water/paper/Decaying_lakes_of_Bengaluru/) and [Koramangala floods: causes (ENVIS TR 131, 2017)](https://wgbis.ces.iisc.ac.in/energy/water/paper/ETR131/section2.html)
- Lost lakes and what stands on them: [The News Minute](https://www.thenewsminute.com/article/lost-lakes-bengaluru-majestic-bus-stand-stadiums-they-all-have-one-thing-common-44005) (from the Karnataka environment department's records), [Asianet Newsable](https://newsable.asianetnews.com/south/why-bengaluru-drowns-in-every-rainy-season), Unnikrishnan and Nagendra, [The Lost Lakes of Bangalore](https://www.environmentandsociety.org/arcadia/lost-lakes-bangalore) (2018). Pins sit on today's landmarks, so locations are approximate.
- City limits: BBMP ward boundaries from [DataMeet Municipal Spatial Data](https://github.com/datameet/Municipal_Spatial_Data)
- Flood events on the map: linked news reports in [data/flood_events.csv](data/flood_events.csv)
- Basemap: Esri Light and Dark Gray Canvas (Esri, HERE, Garmin, OpenStreetMap contributors)

Related work: [urban-flood-ml](https://github.com/agambear25/urban-flood-ml) maps flood-prone areas across four Indian cities with satellite radar and machine learning.

## License

Code: MIT. Data belongs to its sources above; check their terms before reuse.

By Neha Naveen
