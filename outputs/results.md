# Results

Flood spots: **186**  |  Random points inside the city limits: **986**  |  Neighbourhood controls: **739**
(dropped because they sit on water that still exists: flood spots 0, random 14, controls 5)

## A. The tanks of 1914-15

Tanks read off the survey sheets inside the city limits: **155**, covering 2317 ha.
Gone (under 10% still water): 51 tanks, 481 ha.  Shrunk (10 to 50%): 41, 439 ha.  Still there: 63, 1396 ha.
By area, 53% of the 1915 tank surface is water today.

| Question | BBMP flood spots | Random points | Difference |
|---|---|---|---|
| Stands inside the outline of a 1915 tank | 5% (10) | 3% (26) | p = 0.06 |
| Stands inside a tank that is now gone or shrunk | 4% (8) | 1% (14) | p = 0.01 |
| Within 150 m of a tank that is now gone or shrunk | 9% (17) | 4% (42) | p = 0.009 |
| Within 500 m of a tank that is now gone or shrunk | 30% (55) | 19% (185) | p = 0.001 |
| Within 150 m of a tank that is gone entirely | 6% (12) | 2% (20) | p = 0.002 |
| Within 150 m of a tank that still holds water | 3% (6) | 5% (54) | p = 0.27 |
| Within 150 m of any 1915 tank | 12% (23) | 10% (94) | p = 0.23 |
| Median distance to the nearest gone or shrunk tank | 1013 m | 1140 m | p = 0.01 |

## B. The shape of the ground, and water seen by satellite since 1984

| Question | BBMP flood spots | Random points | Difference |
|---|---|---|---|
| Water seen within 500 m at any time since 1984 | 31% | 37% | p = 0.10 |
| Water seen within 150 m at any time since 1984 | 4% | 9% | p = 0.02 |
| Water within 150 m that has since disappeared | 2% | 3% | p = 0.25 |
| Median distance to the nearest water seen since 1984 | 724 m | 675 m | p = 0.05 |
| Sits at least 1 m below the land within 500 m | 60% | 39% | p < 0.001 |
| Median height vs. the land within 500 m | -1.9 m | +0.2 m | p < 0.001 |

Tests: Fisher's exact test for the yes/no rows, Mann-Whitney U for the medians.

## C. Lake or valley?

Tanks were built across valleys, so the two overlap. Each row asks what one is worth once the other is known.

| Question | Answer |
|---|---|
| Beside a lost tank, nothing else known | odds of being a flood spot x 2.3 (95% range 1.2 to 3.9) |
| Beside a lost tank, once the valley score is known | x 1.2 (0.6 to 2.3) |
| Each metre lower than the land within 1 km, once tanks are known | x 1.16 (1.12 to 1.20) |
| Ranking flood spots above random points (AUC) | distance to a lost tank 0.56, valley score 0.73, both together 0.73 |
| In the lowest fifth of the city's ground | 12% of 99 flood spots are beside a lost tank, 12% of 200 random points (p = 1.00) |
| Everywhere else | 6% of 87 flood spots, 2% of 786 random points (p = 0.07) |
| Among places beside a lost tank | flood spots sit -5.5 m, random points -5.5 m against the land within 1 km (p = 0.41) |
| Among places away from one | flood spots -5.0 m, random points +0.5 m (p < 0.001) |
| Neighbourhood controls | 56% of flood spots are closer to a lost tank than the typical point 300 to 1,500 m away (50% by chance; p = 0.13) |

## Stress tests: does "flood spots sit in dips" survive?

| Test | Result |
|---|---|
| Neighbourhood controls | 68% of flood spots sit lower than the typical point 300 to 1,500 m away (50% expected by chance; p < 0.001). 41% of those nearby points are 1 m dips, against 60% of flood spots. |
| Smoothed terrain (150 m average vs 1,000 m average) | 77% of flood spots vs 43% of random points sit 1 m or more below (p < 0.001); medians -5.0 m vs +0.2 m. |
| Other radii for "surroundings" | 250 m: 45% vs 34% (p = 0.010); 1,000 m: 75% vs 42% (p < 0.001). |
| Other cut-offs for a "dip" | 0.5 m or more below: 65% vs 44% (p < 0.001); 2 m or more below: 50% vs 30% (p < 0.001). |
| Only spots at least 250 m apart (166 of 186) | 57% vs 39% (p < 0.001). |
| Bootstrap (10,000 resamples) | The gap is 21 percentage points, 95% interval 13 to 28. |

BBMP's own rating: 54% of the 56 "severe" spots are 1 m dips (median -1.4 m) against 62% of the 130 "moderate" ones (median -2.6 m).

## Baseline for a model: one number at a time

How well a single measure ranks flood spots above random city points (AUC: 0.5 is a coin flip),
and what share of flood spots sit in the lowest slice of the city's ground by that measure.

| Measure | AUC | In lowest 10% | In lowest 20% | In lowest 30% |
|---|---|---|---|---|
| Valley score (150 m average vs 1 km average) | 0.73 | 32% | 53% | 68% |
| Height vs land within 1 km | 0.72 | 34% | 50% | 62% |
| Height vs land within 500 m | 0.66 | 25% | 44% | 51% |
| Height vs land within 250 m | 0.59 | 25% | 35% | 44% |
| Closeness to water seen since 1984 | 0.45 | | | |
| Closeness to a lost 1915 tank | 0.56 | | | |

## How to read this

- A negative height means the spot is lower than its surroundings, so water runs to it.
- The 1915 tanks are what the survey sheets show: beds with a drawn embankment, and printed water.
  Tanks already drained when the surveyors came, and beds drawn without an embankment, are missing.
- Landsat starts in 1984 and a 30 m pixel cannot see a narrow drain, so the satellite water rows
  miss lakes built over before 1984 and most rajakaluves.
- The elevation data is a 30 m surface model from 2000. It partly includes buildings, so a road
  can read lower than the roofs beside it. The smoothed-terrain test is there to check for that.
