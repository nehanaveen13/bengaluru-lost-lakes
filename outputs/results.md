# Results

Flood spots: **186**  |  Random points inside the city limits: **986**  |  Neighbourhood controls: **739**
(dropped because they sit on water that still exists: flood spots 0, random 14, controls 5)

## Flood spots vs. random points in the city

| Question | BBMP flood spots | Random points | Difference |
|---|---|---|---|
| Water seen within 500 m at any time since 1984 | 31% | 37% | p = 0.10 |
| Water seen within 150 m at any time since 1984 | 4% | 9% | p = 0.02 |
| Water within 150 m that has since disappeared | 2% | 3% | p = 0.25 |
| Median distance to the nearest water seen since 1984 | 724 m | 675 m | p = 0.05 |
| Sits at least 1 m below the land within 500 m | 60% | 39% | p < 0.001 |
| Median height vs. the land within 500 m | -1.9 m | +0.2 m | p < 0.001 |

Tests: Fisher's exact test for the yes/no rows, Mann-Whitney U for the medians.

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

## How to read this

- A negative height means the spot is lower than its surroundings, so water runs to it.
- Landsat starts in 1984 and a 30 m pixel cannot see a narrow drain. Lakes built over
  before 1984, and most rajakaluves, are invisible to the water test.
- The elevation data is a 30 m surface model from 2000. It partly includes buildings, so a road
  can read lower than the roofs beside it. The smoothed-terrain test is there to check for that.
