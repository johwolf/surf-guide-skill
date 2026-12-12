# Tide check: model tides vs official predictions

`scripts/forecast.py` derives high and low water from Open-Meteo's modelled
`sea_level_height_msl`. This note compares those times against official
harmonic predictions for spots on coasts with a large tidal range.

- Model run fetched: 2026-12-12 22:51 CET (`--json --compact --hours 0 23`)
- Days compared: 2026-12-13 and 2026-12-14
- All times are local (France CET = UTC+1, Canaries WET = UTC+0)
- Δ = model minus official; negative means the model is early

## Hossegor (Bay of Biscay)

Official: SHOM, Boucau-Bayonne (about 25 km south of Hossegor; Hossegor and
Capbreton use Boucau as the reference port, with corrections of a few minutes).
SHOM heights are above chart datum, the model's are relative to MSL, so only
the ranges can be compared. Model point: 43.67, -1.45 (an offshore point at
43.53, -1.54 gives the same times to within 2 min).

| Date | Event | SHOM | Model | Δ time |
|---|---|---|---|---|
| 13 Dec | LW | 00:26 | 23:55 (12 Dec) | -31 min |
| 13 Dec | HW | 06:49 | 06:07 | -42 min |
| 13 Dec | LW | 12:56 | 12:24 | -32 min |
| 13 Dec | HW | 19:08 | 18:27 | -41 min |
| 14 Dec | LW | 01:04 | 00:32 | -32 min |
| 14 Dec | HW | 07:27 | 06:43 | -44 min |
| 14 Dec | LW | 13:36 | 13:04 | -32 min |
| 14 Dec | HW | 19:48 | 19:08 | -40 min |

Ranges (HW to the next LW, or LW to the next HW):

| Date | Leg | SHOM | Model | Δ |
|---|---|---|---|---|
| 13 Dec | HW 06:49 → LW 12:56 | 2.47 m | 2.63 m | +0.16 m |
| 13 Dec | LW 12:56 → HW 19:08 | 2.19 m | 2.34 m | +0.15 m |
| 14 Dec | HW 07:27 → LW 13:36 | 2.28 m | 2.44 m | +0.16 m |
| 14 Dec | LW 13:36 → HW 19:48 | 2.00 m | 2.13 m | +0.13 m |

**Result:** the model is consistently early, by 31 to 32 min at low water and 40
to 44 min at high water (mean about -37 min). It overstates the range by
about 0.15 m (6 to 7 %). The offset is systematic, not random scatter.

Source: [SHOM, maree.shom.fr, Boucau-Bayonne](https://maree.shom.fr/harbor/BOUCAU-BAYONNE/hlt/0?date=2026-12-13&utc=standard)

## El Cotillo (Fuerteventura)

Official: Instituto Hidrográfico de la Marina (Spanish Navy) via AEMET's
beach forecast for Corralejo, about 15 km along the north coast. AEMET
publishes times only, no heights. Model point: 28.68, -14.03 (a point off
Corralejo at 28.74, -13.86 gives the same times to within 3 min, so the
model does not separate the two coasts).

| Date | Event | IHM (Corralejo) | Model (Cotillo) | Δ time |
|---|---|---|---|---|
| 13 Dec | HW | 03:21 | 03:03 | -18 min |
| 13 Dec | LW | 09:35 | 09:20 | -15 min |
| 13 Dec | HW | 15:44 | 15:23 | -21 min |
| 13 Dec | LW | 21:36 | 21:20 | -16 min |
| 14 Dec | HW | 03:59 | 03:43 | -16 min |
| 14 Dec | LW | 10:16 | 10:03 | -13 min |
| 14 Dec | HW | 16:25 | 16:04 | -21 min |
| 14 Dec | LW | 22:19 | 22:00 | -19 min |

**Result:** the model is early by 13 to 21 min (mean about -17 min). Heights
could not be checked.

Source: [AEMET beach forecast, Corralejo](https://www.aemet.es/en/eltiempo/prediccion/playas/corralejo-3501402)
(tides credited to the Instituto Hidrográfico de la Marina)

## Ericeira (Portugal)

Pending. The Instituto Hidrográfico publishes its predictions only as the
annual *Tabela de Marés* (PDF); there is no free daily lookup online, and the
UKHO EasyTide service does not cover Portugal. Reference ports would be
Peniche or Cascais.

Model values for reference (local time = UTC):

| Date | Model, Ericeira (38.97, -9.43) |
|---|---|
| 13 Dec | HW 04:15, LW 10:27, HW 16:35, LW 22:27 |
| 14 Dec | HW 04:53, LW 11:07, HW 17:12 |

## Conclusion

- Model tides run **early**, and the error depends on the coast: about
  17 min in the Canaries and about 40 min in the inner Bay of Biscay, where
  the shelf is wide and the tide is amplified.
- In Biscay this is close to the 45-minute threshold and is a systematic
  bias, not noise. The previous "± roughly half an hour" was too optimistic
  there and suggested scatter around the right time.
- The range is good to about 0.15 m, which is fine for judging "big vs small
  tide" and for placing a surf window, not for a tide-critical reef call.
- No code correction was made. A per-region offset would need more stations
  and seasons to be trustworthy; this check is two days at two sites.
