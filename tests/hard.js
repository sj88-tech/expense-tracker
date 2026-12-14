require('../parser.js');const X=globalThis.XT;X.setRegions(['in','sg']);X.setBuckets(JSON.parse(JSON.stringify(X.DEFAULT_BUCKETS)).map(b=>b.id==='family'?Object.assign({},b,{subs:['Mom Allowance','Dad Allowance','Kabir Allowance','Health Insurance','Others']}):b.id==='gifts'?Object.assign({},b,{subs:['Tara Gifts','Others']}):b)); // made-up people: Kabir (a brother), Tara (gifts)
let f=0,n=0,asks=0;
for(const l of require('fs').readFileSync(__dirname+'/hard.txt','utf8').split('\n')){if(!l.trim()||l[0]=='#')continue;n++;
const [t,ty,b,sub]=l.split('|').map(x=>x.trim());const d=X.parseText(t,{people:['Rahul','Priya'],incomeSources:['Northwind','Brightleaf']});
if(d.choices)asks++;
const ok=d.type===ty&&d.bucket===b&&(!sub||d.sub===sub);if(!ok){f++;console.log('FAIL',t.padEnd(55),'| got',d.type,d.bucket,d.sub||'',d.choices?'(asks)':'','| want',ty,b,sub||'')}}
console.log(`hard ${n-f}/${n}, asks ${asks}`);if(f)process.exitCode=1;
