# Data quality report: BBMP flood-vulnerable points (2020)

Rows in source: **209**
Usable for analysis (unique, in the right place): **186**

| Flag | Rows | What it means |
|---|---|---|
| ok | 186 | passed every check |
| duplicate | 5 | same coordinates as an earlier row; mapped, counted once |
| zone_mismatch | 5 | more than 15 km from the rest of its zone |
| outside_city | 5 | coordinates outside Bengaluru |
| missing_coords | 8 | no coordinates given |

## Rows that need a fix at source

| ID | Zone | Location | Lat | Lon | Flag | Note |
|---|---|---|---|---|---|---|
| BBMP-012 | North-Hebbal | BDA Layout Konena Agrahara | 12.86083 | 77.65778 | zone_mismatch | 18.4 km from the rest of the North-Hebbal zone |
| BBMP-023 | West | Near 2nd Cross Ring Road | 12.01017 | 77.52753 | outside_city | coordinates fall outside Bengaluru; likely a digit typo |
| BBMP-109 | Mahadevapura | Sarjapur road | 12.73142 | 77.72719 | outside_city | coordinates fall outside Bengaluru; likely a digit typo |
| BBMP-115 | Mahadevapura | Munnekolalu |  |  | missing_coords |  |
| BBMP-121 | Mahadevapura | Varthur Columbia Asia hospital | 13.01411 | 77.55605 | zone_mismatch | 17.2 km from the rest of the Mahadevapura zone |
| BBMP-123 | Mahadevapura | Ramagondanahalli | 13.11293 | 77.55693 | zone_mismatch | 23.6 km from the rest of the Mahadevapura zone |
| BBMP-124 | Mahadevapura | Vinayaka layout ORR | 12.94960 | 77.48769 | zone_mismatch | 23.3 km from the rest of the Mahadevapura zone |
| BBMP-125 | Mahadevapura | BEML layout | 12.91107 | 77.51271 | zone_mismatch | 21.2 km from the rest of the Mahadevapura zone |
| BBMP-156 | Bommanahalli | Anugraha layout Bilekahalli |  |  | missing_coords |  |
| BBMP-168 | RR Nagar-Yeshwanthpur | Srinivasa Nagara to P & T layout |  |  | missing_coords |  |
| BBMP-169 | RR Nagar-Yeshwanthpur | Near Nammura Thindi hotel |  |  | missing_coords |  |
| BBMP-170 | RR Nagar-Yeshwanthpur | VV Puram Law College to Mallathahalli tank |  |  | missing_coords |  |
| BBMP-178 | RR Nagar-Yeshwanthpur | Lavakushanagara to Vrishabhavathi valley | 13.25431 | 77.51739 | outside_city | coordinates fall outside Bengaluru; likely a digit typo |
| BBMP-179 | RR Nagar-Yeshwanthpur | Ideal Homes beside Akkamahadevi choultry | 13.93300 | 77.51186 | outside_city | coordinates fall outside Bengaluru; likely a digit typo |
| BBMP-183 | RR Nagar-Yeshwanthpur | Thigalarapalya Doddabidarakallu | 13.01713 | 77.29990 | outside_city | coordinates fall outside Bengaluru; likely a digit typo |
| BBMP-197 | Dasarahalli | Shettyhalli Janatha colony near railway bridge |  |  | missing_coords |  |
| BBMP-198 | Dasarahalli | Vighneshwara layout Chikkasandra |  |  | missing_coords |  |
| BBMP-200 | Dasarahalli | Chikkasandra near Mahaveer apartment |  |  | missing_coords |  |
