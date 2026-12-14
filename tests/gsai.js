const fs=require('fs');let props={};const sent=[];
global.LockService={getScriptLock:()=>({waitLock(){},releaseLock(){}})};
global.ContentService={createTextOutput:s=>({setMimeType(){return s}}),MimeType:{JSON:1}};
global.PropertiesService={getScriptProperties:()=>({getProperty:k=>props[k],setProperty:(k,v)=>props[k]=v,deleteProperty:k=>delete props[k]})};
global.UrlFetchApp={fetch:(url,o)=>{sent.push({url,key:o.headers['x-goog-api-key'],body:JSON.parse(o.payload)});
  if(o.headers['x-goog-api-key']==='BAD')return{getResponseCode:()=>400,getContentText:()=>'{"error":{"message":"API key not valid. Please pass a valid API key."}}'};
  if(url.includes('gemini-flash-latest'))return{getResponseCode:()=>404,getContentText:()=>'not found'};
  const ping=JSON.parse(o.payload).contents[0].parts[0].text==='ping';
  const list=o.payload.includes('"entries"');
  const out=ping?{ok:true}:list?{entries:[{type:'expense',amount:200,bucket:'personal',sub:'Food',title:'Coffee',confident:true},{type:'expense',amount:300,bucket:'personal',sub:'Travel',title:'Cab',confident:true}]}:{type:'expense',amount:500,bucket:'mommed',sub:null,title:'Test reports for Mom',note:null,confident:true};
  return{getResponseCode:()=>200,getContentText:()=>JSON.stringify({candidates:[{content:{parts:[{text:JSON.stringify(out)}]}}]})}}};
eval(fs.readFileSync('../google-sheet/Code.gs','utf8')+';globalThis.doPost=doPost;');
const P=b=>JSON.parse(doPost({postData:{contents:JSON.stringify(b)}}));
console.log('bad key:',P({setGeminiKey:'BAD'}),'stored:',!!props.GEMINI_KEY);
console.log('good key:',P({setGeminiKey:'GOOD'}),'stored:',props.GEMINI_KEY,'model saved:',props.GEMINI_MODEL);
const r=P({ai:'give 500 to mom for test reports',ctx:{today:'2026-12-12',incomeSources:['Northwind'],buckets:[{id:'mommed',label:"Mom's Medical",subs:[]},{id:'misc',label:'Misc',subs:[]}],corrections:[{t:'apex',b:'mommed',s:null}]}});
console.log('ai:',r);
console.log('prompt has buckets:',sent.at(-1).body.systemInstruction.parts[0].text.includes("mommed = \"Mom's Medical\""),'| corrections:',sent.at(-1).body.systemInstruction.parts[0].text.includes('"apex" -> mommed'));
// 1.18: a note with several entries is read as a list, and long dictations reach Gemini whole (up to 1,500 characters)
const long='coffee 200 plus cab 300, '+'and then we walked around the market for a while '.repeat(40);
const L=P({aiList:long,ctx:{today:'2026-12-12',incomeSources:['Northwind'],buckets:[{id:'personal',label:'Personal',subs:['Food','Travel']}]}});
const lp=sent.at(-1).body;
console.log('aiList:',L.ok,L.entries&&L.entries.length,'| list prompt:',lp.systemInstruction.parts[0].text.includes('separate payments'),'| sent',lp.contents[0].parts[0].text.length,'chars');
if(!(L.ok&&L.entries.length===2&&lp.systemInstruction.parts[0].text.includes('separate payments')&&lp.contents[0].parts[0].text.length===1500)){console.log('FAIL aiList');process.exitCode=1;}
console.log('disconnect:',P({setGeminiKey:''}),'stored:',!!props.GEMINI_KEY, '| ai now:',P({ai:'x'}));
