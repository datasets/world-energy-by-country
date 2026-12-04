// Recomputes every number quoted in README.md and datapackage.json from data/*.csv (see FACT.md).
//   node scripts/facts.mjs        (no dependencies; Node 18+)
import {readFileSync} from "node:fs"; import {parseCSV} from "./csv.mjs";
const C=parseCSV(readFileSync(new URL("../data/energy-by-country.csv", import.meta.url),"utf8")).records, R=parseCSV(readFileSync(new URL("../data/world-and-regions.csv", import.meta.url),"utf8")).records, P=parseCSV(readFileSync(new URL("../data/population.csv", import.meta.url),"utf8")).records, E=parseCSV(readFileSync(new URL("../data/countries.csv", import.meta.url),"utf8")).records;
const w=(f,m,y)=>+R.find(r=>r.region==="World"&&r.fuel===f&&r.measure===m&&+r.year===y).value;
const rg=(n,f,m,y)=>+R.find(r=>r.region===n&&r.fuel===f&&r.measure===m&&+r.year===y).value;
const c=(n,f,m,y)=>+C.find(r=>r.country===n&&r.fuel===f&&r.measure===m&&+r.year===y)?.value;
const out={rows:[C.length,R.length,P.length,E.length], entities:E.length, current:E.filter(e=>e.status==="current").length, in2024:new Set(C.filter(r=>+r.year===2024).map(r=>r.country)).size};
out.world_cons={y1980:w("total","consumption",1980),y2024:w("total","consumption",2024),ratio:w("total","consumption",2024)/w("total","consumption",1980)};
const fos=y=>(w("coal","consumption",y)+w("oil","consumption",y)+w("gas","consumption",y))/w("total","consumption",y);
out.fossil_share={y1980:fos(1980),y2024:fos(2024)};
out.cons2024=Object.fromEntries(["coal","oil","gas","nuclear","renewables"].map(f=>[f,[w(f,"consumption",1980),w(f,"consumption",2024),w(f,"consumption",2024)/w("total","consumption",2024)]]));
out.china={total:c("China","total","consumption",2024),share:c("China","total","consumption",2024)/w("total","consumption",2024),coal:c("China","coal","consumption",2024),coal_share:c("China","coal","consumption",2024)/w("coal","consumption",2024), ren:c("China","renewables","consumption",2024), chn1980:c("China","total","consumption",1980), us:c("United States","total","consumption",2024), us1980:c("United States","total","consumption",1980), india:c("India","total","consumption",2024), india1980:c("India","total","consumption",1980)};
out.region=Object.fromEntries(["Asia & Oceania","North America","Europe"].map(n=>[n,[rg(n,"total","consumption",1980),rg(n,"total","consumption",2024),rg(n,"total","consumption",2024)/w("total","consumption",2024)]]));
const yrs=[...Array(44)].map((_,i)=>1981+i); out.falls=yrs.filter(y=>w("total","consumption",y)<w("total","consumption",y-1)).map(y=>[y,+(100*(w("total","consumption",y)/w("total","consumption",y-1)-1)).toFixed(1)]);
const top=(f,y)=>C.filter(r=>+r.year===y&&r.fuel===f&&r.measure==="consumption").map(r=>[r.country,+r.value]).sort((a,b)=>b[1]-a[1]).slice(0,5);
out.top_total=top("total",2024); out.top_coal=top("coal",2024);
const pc=C.filter(r=>+r.year===2024&&r.measure==="consumption_per_capita").map(r=>[r.country,+r.value]).sort((a,b)=>b[1]-a[1]);
out.pc_top=pc.slice(0,3); out.pc=Object.fromEntries(["United States","China","India","Germany"].map(n=>[n,pc.find(x=>x[0]===n)?.[1]])); out.world_pc=+R.find(r=>r.region==="World"&&r.measure==="consumption_per_capita"&&+r.year===2024)?.value;
out.world_prod={y1992:w("total","production",1992),y2024:w("total","production",2024)};
out.germany_split=[c("Germany, West","total","consumption",1980),c("Germany, East","total","consumption",1980),c("Germany","total","consumption",1991)];
console.log(JSON.stringify(out,null,1));
