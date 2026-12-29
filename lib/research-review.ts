export type Source={url:string;title:string};
export interface ProposalData {summary:string;answer:string;updates:{section:"reloc"|"living"|"setup"|"bizMonthly"|"reserves";key:string;label:string;min:number;avg:number;reason:string;sourceUrl:string;confidence:"high"|"medium"|"low"}[]; insights:string[];localities:{name:string;why:string}[];}
function httpsUrl(v:string) {try {const u=new URL(v); return u.protocol==="https:"&&!u.username&&!u.password&&v.length<=2048?u.href:"";}catch{return "";}}
export function reviewProposal(data:ProposalData,sources:Source[],body:{heads?: {section:string;key:string}[]}){
 const verified=sources.map(s=>({url:httpsUrl(s.url),title:s.title.slice(0,250)})).filter(s=>s.url).slice(0,12);
 const existing=new Set((body.heads??[]).map(h=>h.section+"/"+h.key));
 const allowedSections=new Set((body.heads??[]).map(h=>h.section));
 const seen=new Set<string>();
 const updates=data.updates.filter(u=>{
  const id=u.section+"/"+(u.key==="new"?u.label:u.key);
  if(seen.has(id)||!allowedSections.has(u.section)||(u.key!=="new"&&!existing.has(u.section+"/"+u.key))||!Number.isFinite(u.min)||!Number.isFinite(u.avg)||u.min<0||u.avg<u.min||u.avg>1e12||!verified.some(s=>s.url===httpsUrl(u.sourceUrl)))return false;
  seen.add(id);return true;
 }).slice(0,40).map(u=>({...u,label:u.label.slice(0,200),reason:u.reason.slice(0,500),sourceUrl:httpsUrl(u.sourceUrl)}));
 return {data:{...data,summary:data.summary.slice(0,4000),answer:data.answer.slice(0,10000),insights:data.insights.slice(0,20).map(x=>x.slice(0,500)),localities:data.localities.slice(0,12).map(x=>({name:x.name.slice(0,200),why:x.why.slice(0,500)})),updates},sources:verified};
}
