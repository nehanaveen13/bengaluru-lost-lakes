# Results

Flood spots analysed: **186**  |  Random baseline spots: **989**
(dropped because they sit on water that still exists: flood spots 0, random 11)

| Question | BBMP flood spots | Random spots | Difference |
|---|---|---|---|
| Water seen within 150 m at any time since 1984 | 4% | 7% | 0.5x (p = 0.081) |
| Water seen within 500 m at any time since 1984 | 31% | 34% | 0.9x (p = 0.353) |
| Water within 150 m that has since disappeared | 2% | 3% | 0.6x (p = 0.606) |
| Median distance to the nearest old or current water | 724 m | 719 m | p = 0.375 |
| Sits at least 1 m below its surroundings (500 m) | 59% | 40% | 1.5x (p < 0.001) |
| Median height vs. surroundings within 500 m | -2.0 m | +0.0 m | p < 0.001 |

Tests: Fisher's exact test for the yes/no rows, Mann-Whitney U for distance and height.

## How to read this

- A lift above 1x would mean flood spots sit on or next to old water more often than chance;
  around 1x or below means they do not.
- A negative height means the spot is a dip compared with its neighbourhood, so water runs to it.
- Landsat only starts in 1984, and a 30 m pixel cannot see a narrow drain. Lakes built over
  before 1984, and most rajakaluves, are invisible to this test.
