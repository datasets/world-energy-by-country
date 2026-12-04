# Provenance

Retrieved 2026-12-04 by `scripts/fetch.mjs`. No key or login is needed. Every request sends `User-Agent: datahub-commons-refresh/1.0 (+https://github.com/datasets; hello@datahub.io)`; no personal details. Terms were read before download (see Licence).

## What was fetched

The US Energy Information Administration's (EIA) **International Energy Statistics** bulk file, `INTL.zip`, from EIA's open-data bulk page (https://www.eia.gov/opendata/bulk/). This is EIA's own publication of the data; no republisher is used. The file is 24,714,575 bytes, stamped `Last-Modified: Thu, 19 Nov 2026 20:39:50 GMT`, sha256 `2a79be689b8d93787745b129630b1a5a97365ecb4528381d02da490264628857`. It holds one file, `INTL.txt` (130 MB, JSON lines): 105,082 lines, of which about 104,000 are series (one line per series, with the whole annual time series) and the rest are category and geoset records.

| File here | Source | Notes |
|---|---|---|
| `intl-selected-series.jsonl.gz` | https://www.eia.gov/opendata/bulk/INTL.zip | The 3,710 series this dataset uses, copied unchanged (one JSON line each, gzipped, 1.2 MB). The full file is not kept: it is 25 MB and would add that to git on every refresh |
| `eia-copyrights-reuse.html` | https://www.eia.gov/about/copyrights_reuse.php | EIA's "Copyrights and Reuse" page, for the licence. Checked for embedded API keys or tokens: none found, nothing redacted |
| `sources.json` | | URL, retrieval date, size, sha256 and `Last-Modified` of each download |

## Which series

Series ids look like `INTL.<product>-<activity>-<geography>-<unit>.A` (annual). All quantities are in **quadrillion Btu** (EIA unit `QBTU`), EIA's all-fuels unit; 1 quad = 1.055 exajoules.

| Product id | Fuel in this dataset | EIA series name starts with |
|---|---|---|
| 44 | total | Total energy production / consumption |
| 4411 | coal | Total energy production / consumption from coal |
| 4413 | gas | ... from natural gas |
| 4415 | oil | ... from petroleum and other liquids |
| 4417 | nuclear | ... from nuclear |
| 4418 | renewables | ... from renewables and other |

Activity 1 is production, activity 2 consumption. Also used: `47-33-MBTUPP` (energy consumption per capita, million Btu per person) and `4702-33-THP` (population, thousands). The build checks each series' name against the expected text, so a re-used id stops the build.

The EIA "total energy ... from nuclear, renewables, and other" (product 4419) is not used; nuclear (4417) and renewables (4418) are kept apart. "Renewables and other" is EIA's group: hydro, biomass and waste, geothermal, wind, solar, tide and wave, plus other sources and, for consumption, net electricity imports. Fuel production adds up to the total production exactly (worst gap 0.0000 quad in every country and region); fuel consumption adds up to the total within 1.5 quad at world level (0.2%), because of EIA's treatment of stock changes and rounding.

## Which entities

EIA publishes 265 geographies in these series. Kept as **countries** (`energy-by-country.csv`, `population.csv`, `countries.csv`): every single-country geography, 226 in all, of which 219 are current countries and territories and 7 are former states EIA still reports for the years before they split (Former U.S.S.R. to 1991, East and West Germany to 1990, Former Czechoslovakia to 1992, Former Yugoslavia to 1991, Former Serbia and Montenegro 1992-2005, Netherlands Antilles). Kept as **regions** (`world-and-regions.csv`): World, the seven continental regions EIA defines (Africa, Asia & Oceania, Central & South America, Eurasia, Europe, Middle East, North America), the European Union, OECD, Non-OECD and OPEC. Dropped: EIA's other groupings (OECD and OPEC sub-groups, Persian Gulf, the "IEO" and "WPnn" report regions, which repeat single countries or groups) and EIA's four sub-areas of the United States (Hawaiian Trade Zone, U.S. Pacific Islands, U.S. Territories, Wake Island). The sum of the countries matches EIA's World in every year, fuel and measure (516 values; largest gap 0.14 quad, 0.11%).

## Values left out

- `--` (9,725 values), `NA` (1,328) and `ie` ("included elsewhere", 282) are not numbers and are left out: a row is missing, not zero.
- **Oil and total production before 1984, and the Soviet Union's.** EIA's Btu series for petroleum production (product 4415) is 0, not a gap, for 1980 to 1983 in every country except the United States, and 0 for the Former U.S.S.R. in every year. The all-fuels production total (product 44) is built on it, so it is not zero but incomplete in those years (Saudi Arabia 1980: 0.35 quad, gas only; world 1980: 171.6 quad, of which oil is the United States' 20.5). EIA's own barrels-per-day series (`INTL.53-1-...-TBPD`, from 1973) has real values for those years (Saudi Arabia 9.9 million barrels a day in 1980; the Soviet Union 11.7 million), so these are placeholders, not "no oil". Left in, they would show world oil production at 20 quad in 1980 and Saudi production at zero. The build leaves out oil and total production values for those entity-years (1,704 values), and for the aggregates that contain them: all regions to 1983, and the World, Eurasia and Non-OECD to 1991 (they hold the Soviet Union). World total production therefore starts in 1992. Consumption has no such gap.
- **Per-capita zeros.** EIA writes 0 for energy per person where it has no population, and for Guadeloupe and Reunion in 2011. Those 809 zeros are dropped where the entity consumes energy. Everywhere else, per capita matches consumption divided by population within 1% (8,394 checked; worst 0.2%).
- Population (`4702-33`) is kept only to the energy data's last year (2024); EIA's series runs a year further.

## What the build does

`scripts/build.mjs` reshapes the archived series into `data/energy-by-country.csv` and `data/world-and-regions.csv` (long format: one row per entity, year, fuel and measure), `data/population.csv` and the lookup `data/countries.csv`. Values are rounded to six decimals (quad Btu) or three (per capita). Codes: EIA uses ISO 3166-1 alpha-3 for countries, except Kosovo (`XKS`, written `XKX` here) and the former states (`SUN`, `DDR`, `CSK`, `YUG`, `SCG` are ISO 3166-3 codes; Netherlands Antilles `NLDA` is written `ANT`; West Germany has no ISO code, so `iso3` is empty).

Checks (the build stops if any fails): each series' id, name and annual frequency; every value a number or one of the three known non-numbers; no duplicate series or years; the five fuels add up to the total (production 0.05 quad, consumption 2.5 quad tolerance); the sum of countries is within 0.5% of EIA's World for every year, fuel and measure; US and China consumption in a plausible range; no gap between an entity's first and last year; per capita agrees with consumption divided by population; the latest year is not before 2024 (`MIN_LAST_YEAR`). On 2026-12-04 all checks passed.

## Upkeep

Living, annual. `.github/workflows/update.yml` re-fetches `INTL.zip` on the 20th of each month and rebuilds. If `data/` is unchanged it stops. If it changed, it pushes the rebuilt data and archive to a branch `refresh/<date>` and opens an issue, because the README and `datapackage.json` quote dated 2024 figures and need a reviewer (and a fact check of any changed headline) before the new data goes live.

## Licence

EIA's Copyrights and Reuse page (https://www.eia.gov/about/copyrights_reuse.php, archived above, retrieved 2026-12-04) says: "U.S. government publications are in the public domain and are not subject to copyright protection. You may use and/or distribute any of our data, files, databases, reports, graphs, charts, and other information products that are on our website or that you receive through our email distribution service. However, if you use or reproduce any of our information products, you should use an acknowledgment, which includes the publication date, such as: "Source: U.S. Energy Information Administration (Oct 2008)."" It also notes that some materials on the site are contributed or licensed by private parties and may be protected; the INTL series carry `"copyright":"None"` and `"source":"EIA, U.S. Energy Information Administration"` in every record we use. Licence label: `US-PD` (public domain, work of the US federal government). Acknowledgment: "Source: U.S. Energy Information Administration, International Energy Statistics (Nov 2026)."
