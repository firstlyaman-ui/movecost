const test=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), ts=require('typescript');
require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,esModuleInterop:true,target:ts.ScriptTarget.ES2022}}).outputText,f);
const {CITIES,BUSINESSES}=require('../lib/data.ts');
const {compute,projection,toCSV}=require('../lib/calc.ts');
const {sanitizeOverrides,sanitizeOverrideStore,sanitizeScenarios}=require('../lib/state.ts');
const base={city:CITIES[0],business:null,cash:1000000,fromCity:null,adults:2,kids:0,home:1,lifestyle:'moderate',emi:0,income:0};
test('all city/business/home/lifestyle combinations: finite totals, nonnegative ordered ranges, exact section sums',()=>{
 let n=0;
 for(const city of CITIES)for(const business of [null,...BUSINESSES])for(const home of [0,1,2])for(const lifestyle of ['frugal','moderate','comfortable']){
 const i={...base,city,business,home,lifestyle};const r=compute(i);
 for (const s of [r.reloc,r.living,r.setup,r.bizMonthly,r.reserves].filter(Boolean)){
 assert.equal(s.min,s.lines.reduce((t,l)=>t+l.min,0));assert.equal(s.avg,s.lines.reduce((t,l)=>t+l.avg,0));
 assert.ok(s.lines.every(l=>Number.isFinite(l.min)&&Number.isFinite(l.avg)&&l.min>=0&&l.min<=l.avg),s.title);
 }assert.equal(r.totalAvg,r.oneTimeAvg+r.reserves.avg);assert.equal(r.totalMin,r.oneTimeMin+r.reserves.min);
 const p=projection(i,r);assert.equal(p.avg.length,25);assert.ok(p.avg.every(Number.isFinite));n++;
 } console.log('tested',n,'combinations');
});
test('prepaid first month credited once; no duplicate rent; no upfront money means no runway even with positive income',()=>{
 const i={...base,cash:0,income:1e8}; const r=compute(i);assert.equal(r.runwayMonths,0);
 const p=projection(i,r), rent=r.reloc.lines.find(l=>l.key==='firstRent').avg;
 assert.equal(p.avg[1],p.avg[0]-r.living.avg+i.income+Math.min(rent,r.living.lines.find(l=>l.key==='rent').avg));
 assert.equal(p.avg[2],p.avg[1]-r.living.avg+i.income);
 const j={...base,income:1e8};assert.equal(compute(j).runwayMonths,Infinity);
});
test('zero cost all heads: finite score',()=>{const r=compute(base);const ov={};for(const s of [r.reloc,r.living,r.reserves])ov[s.key]={edits:{},removed:s.lines.map(l=>l.key),added:[]}; const z=compute({...base,cash:0,overrides:ov});assert.equal(z.totalAvg,0);assert.ok(Number.isFinite(z.score));assert.equal(projection({...base,cash:0,overrides:ov},z).avg[24],0);});
test('stress scenario lowers cash, no negative or infinite input allowed from restore; custom city distance is explicit assumption',()=>{const i={...base,business:BUSINESSES[0],city:{...CITIES[0],id:'custom'}};const r=compute(i);assert.equal(r.reloc.km,1000);assert.ok(projection(i,r,24,0,{costIncrease:.15,salesFactor:.75,delayMonths:3}).avg[24]<projection(i,r).avg[24]);});
test('restore rejects negative,inverted,huge,prototype and duplicate keys; valid zero stays',()=>{const x=sanitizeOverrides(JSON.parse('{"living":{"edits":{"rent":{"min":0,"avg":0},"__proto__":{"min":1,"avg":2},"a":{"min":-1,"avg":2},"b":{"min":2,"avg":1},"q":{"min":1,"avg":1e308}},"added":[{"key":"c-1","label":"test","min":1,"avg":2},{"key":"c-1","label":"duplicate","min":2,"avg":3}],"removed":[]}}'));assert.deepEqual(Object.keys(x.living.edits),['rent']);assert.equal(x.living.added.length,1);assert.equal(Object.getPrototypeOf(x.living.edits),null);assert.deepEqual(Object.keys(sanitizeOverrideStore(JSON.parse('{"__proto__":{},"a|none":{}}'))),['a|none']);});
test('CSV neutralizes leading whitespace, control and formula prefixes; quotes escaped',()=>{for(const label of ['=1+1','  =1+1','\n=1+1','\t@x','+1','-1','"quoted",value']){const r=compute({...base,overrides:{living:{edits:{},removed:[],added:[{key:'c-test',label,min:1,avg:2}]}}});const csv=toCSV(r);assert.ok(csv.includes(label[0]==='"'?'"quoted""':"'"+label),JSON.stringify(label));}});
test('infinite scenario roundtrip',()=>{const sc={id:'1',name:'one',params:'city=Mumbai',totalAvg:1,totalMin:0,oneTimeAvg:1,burnAvg:0,emergency:0,verdict:'ok',runway:'infinite'};assert.equal(sanitizeScenarios([sc])[0].runway,Infinity);});
test('optional research fails closed; GET never invokes provider; malformed body rejects',async()=>{const {POST,GET}=require('../app/api/research/route.ts');const post=(body)=>POST(new Request('https://example.test/api/research',{method:'POST',body,headers:{'Content-Type':'application/json'}}));const get=await GET();assert.equal(get.status,405);for(const [body,status] of [['{',400],[JSON.stringify({mode:'costs',city:'Jaipur'}),503],[JSON.stringify({mode:'costs',city:'a'.repeat(65000)}),400],[JSON.stringify({mode:'costs',city:'Jaipur',heads:[{section:'living',key:'rent',label:'rent',min:2,avg:1}]}),400]]){let r=await post(body);assert.equal(r.status,status);assert.match(r.headers.get('cache-control'),/no-store/);}});
test('mock provider proposal accepts bounded exact known/new heads with cited HTTPS URLs only',()=>{const {reviewProposal}=require('../lib/research-review.ts');const source='https://example.test/quote';const u={section:'living',key:'rent',label:'Rent',min:100,avg:200,reason:'estimate',sourceUrl:source,confidence:'low'};const data={summary:'s',answer:'',insights:[],localities:[],updates:[u,{...u,key:'unknown'},{...u,key:'new',label:'bad URL',sourceUrl:'javascript:alert(1)'},{...u,key:'new',label:'not cited',sourceUrl:'https://other.test'},{...u,key:'new',label:'inverted',min:300},{...u,key:'new',label:'large',avg:1e308},{...u,key:'new',label:'valid'},{...u}]};const out=reviewProposal(data,[{url:source,title:'Example quote'},{url:'javascript:alert(1)',title:'bad'}],{heads:[{section:'living',key:'rent'}]});assert.equal(out.sources.length,1);assert.equal(out.data.updates.length,2);assert.equal(out.data.updates[1].label,'valid');});
