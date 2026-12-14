require('../parser.js');const X=globalThis.XT; X.setRegions(['in','sg']);
const T={med:['personal','Health'],insurance:['family','Health Insurance'],gift:['gifts'],trip:['personal','Travel'],cab:['personal','Travel'],train:['personal','Travel'],flight:['personal','Travel'],stay:['personal','Travel'],visa:['personal','Travel'],wifi:['household','Internet'],mobile:['personal','Internet'],internet:['household','Internet'],electricity:['household','Electricity'],grocery:['household','Grocery'],food:['personal','Food'],foodApp:['personal','Food'],drinks:['personal','Entertainment'],maint:['personal','Personal Maintenance'],shopping:['personal','Shopping'],subs:['personal','Subscriptions'],ent:['personal','Entertainment'],health:['personal','Health'],bizSoftware:['business','Software & Tools'],bizEquip:['business','Equipment'],homeShop:['household','Shopping'],homeMisc:['household','Misc'],cowork:['business','Co-working'],education:['personal','Misc'],charity:['misc']};
const src=require('fs').readFileSync('../parser.js','utf8');
const LEX=eval('('+src.slice(src.indexOf('const LEX = {')+12, src.indexOf('\n  };', src.indexOf('const LEX = {'))+4)+')');
let n=0,f=0;const bad=[];
for(const c in T){for(const r of ['g','in','sg'])for(let t of (LEX[c][r]||'').split('|')){if(!t)continue;t=t.replace('*','');n++;
 const d=X.parseText(t+' 450',{incomeSources:['Northwind','Brightleaf']});const w=T[c];
 const ok=d.type==='expense'&&d.bucket===w[0]&&(!w[1]||d.sub===w[1]);
 if(!ok){f++;bad.push(`${c}:${t} -> ${d.type} ${d.bucket} ${d.sub||''}`)}}}
console.log(bad.join('\n'));console.log(`sweep ${n-f}/${n}`);if(f)process.exitCode=1;
