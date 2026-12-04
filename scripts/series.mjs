// The EIA INTL series this dataset uses. Series ids look like INTL.<product>-<activity>-<geography>-<unit>.A
export const SERIES_RE = /^INTL\.(\d+)-(\d+)-([A-Z0-9_]+)-([A-Z0-9]+)\.A$/;

// product -> fuel (EIA's "Total energy ... from X" products, plus the all-fuels total)
export const FUELS = { 44: "total", 4411: "coal", 4413: "gas", 4415: "oil", 4417: "nuclear", 4418: "renewables" };
// activity 1 = production, 2 = consumption
export const ACTIVITY = { 1: "production", 2: "consumption" };

// product-activity-unit types kept from the bulk file
export const WANTED = new Set([
  ...Object.keys(FUELS).flatMap((p) => ["1", "2"].map((a) => `${p}-${a}-QBTU`)),
  "47-33-MBTUPP", // energy consumption per capita
  "4702-33-THP", // population, thousands
]);

// Expected start of each series name, to catch EIA re-using an id for something else.
export const NAME_PREFIX = {
  "44-1": "Total energy production, ", "44-2": "Total energy consumption, ",
  "4411-1": "Total energy production from coal, ", "4411-2": "Total energy consumption from coal, ",
  "4413-1": "Total energy production from natural gas, ", "4413-2": "Total energy consumption from natural gas, ",
  "4415-1": "Total energy production from petroleum and other liquids, ", "4415-2": "Total energy consumption from petroleum and other liquids, ",
  "4417-1": "Total energy production from nuclear, ", "4417-2": "Total energy consumption from nuclear, ",
  "4418-1": "Total energy production from renewables and other, ", "4418-2": "Total energy consumption from renewables and other, ",
  "47-33": "Energy consumption per capita, ", "4702-33": "Population, ",
};
