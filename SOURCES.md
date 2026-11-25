# Sources

Generated from `js/sim/params.js` by `node tools/sources.mjs`. Do not edit by hand.

Every number the simulation uses is listed here with its kind:

- **sourced**: taken from, or computed directly from, the cited source
- **calibrated**: chosen by us inside the stated range so that a sourced behaviour comes out
- **constant**: physical constant or standard property

| Parameter | Value | Unit | Kind | Range | Source | Note |
|---|---|---|---|---|---|---|
| `g` | 9.80665 | m/s2 | constant |  | [NIST - standard acceleration of gravity](https://physics.nist.gov/cgi-bin/cuu/Value?gn) | standard gravity |
| `rho_air` | 1.225 | kg/m3 | constant |  | [ICAO standard atmosphere - sea-level air density 1.225 kg/m3](https://www.engineeringtoolbox.com/standard-atmosphere-d_604.html) | sea-level air density at 15 C |

## All sources

- `nist_g`: [NIST - standard acceleration of gravity](https://physics.nist.gov/cgi-bin/cuu/Value?gn)
- `icao_air`: [ICAO standard atmosphere - sea-level air density 1.225 kg/m3](https://www.engineeringtoolbox.com/standard-atmosphere-d_604.html)
