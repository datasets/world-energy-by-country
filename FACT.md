# Fact check: world-energy-by-country

Claims (README lede, "What stands out", Caveats; the description and the three view descriptions and labels in datapackage.json). All from EIA's INTL.zip (retrieved 2026-12-04, series archived in `archive/`):

- Entities: 226 (219 current, 7 former); 220 have 2024 data.
- World consumption 280.98 quad in 1980 and 606.04 in 2024 (x2.16: "more than twice", "about 280", "about 600", "606").
- Falls in world consumption: 1981 (-1.3%), 1982 (0.0), 1991 (0.0), 1992 (-0.2), 2009 (-1.2%), 2020 (-4.2%): "the only clear fall was 2020".
- Fossil share (coal + oil + gas of the total) 94.2% in 1980, 88.5% in 2024. 2024 consumption: oil 201.3 ("about 200"), coal 179.7 ("about 180"), gas 155.5 ("about 155"), nuclear 28.4 (4.7%), renewables 42.7 (7.0%). 1980: coal 78.8, gas 53.9, nuclear 7.6, renewables 8.6.
- China 2024: 170.6 quad total (28.1% of world), coal 105.3 (58.6% of world coal); 1980: 18.7. US 94.6, India 37.5 (1980: 3.4).
- Regions 2024 (1980): Asia & Oceania 287.6 (49.1), 47.5% of world; North America 115.0 (87.7); Europe 67.5 (72.2).
- Per capita 2024 (million Btu): US 278, China 120, India 26, world 74; highest Qatar 766.
- Row counts: 120,847 / 6,876 / 8,621 / 226; years 1980-2024; oil and total production left out: 1,704 values; world total production starts 1992.
- Licence quote is verbatim from `archive/eia-copyrights-reuse.html`.

Recompute from the CSVs (Node 18+, no dependencies): `node scripts/facts.mjs`. Rebuild from the archive: `node scripts/build.mjs`.
