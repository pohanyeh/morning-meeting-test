// Missing current official documents are generated once through the existing background queue.
export const hasPair = index=>Boolean(index?.files?.docx?.id&&index?.files?.pdf?.id);
export function downloadTargets(payload,meetings,approved){
 if(payload.mode==='record')return approved.get(payload.id)?.version===payload.version?[{id:payload.id,version:payload.version}]:[];
 if(payload.mode!=='month')return [];
 return meetings.filter(m=>m.active&&m.date.startsWith(payload.month)&&approved.has(m.id)).map(m=>({id:m.id,version:approved.get(m.id).version}));
}
export async function prepareDocuments(targets,{readIndex,submit,readJob,still=()=>true,progress=()=>{},onTarget=()=>{},sleep=ms=>new Promise(r=>setTimeout(r,ms)),clock=()=>Date.now(),timeout=420000}){
 if(targets.length>24)throw Error('單次最多24場，請改為單場下載');
 const pending=[],issues=[];let done=0;
 for(const target of targets){
  if(!still())throw Error('登入或頁面已變更');
  try{onTarget(target,'checking');if(hasPair(await readIndex(target))){done++;onTarget(target,'completed');continue;}onTarget(target,'submitting');pending.push({...target,job:await submit(target)});onTarget(target,'requested');}catch(e){issues.push({...target,error:e.message});onTarget(target,'failed');done++;}
 }
 const deadline=clock()+timeout;
 while(pending.length&&clock()<deadline){
  if(!still())throw Error('登入或頁面已變更');
  for(let i=pending.length-1;i>=0;i--){const p=pending[i];try{
   if(hasPair(await readIndex(p))){pending.splice(i,1);done++;onTarget(p,'completed');continue;}
   const j=await readJob(p.job);onTarget(p,j?.status==='completed'?'running':j?.status||'requested');
   if(['failed','revoked','expired','uncertain'].includes(j?.status)){issues.push({...p,error:j.error||j.status});onTarget(p,'failed');pending.splice(i,1);done++;}
   // duplicate means another job owns the same meeting/version; wait on shared index.
  }catch(e){issues.push({...p,error:e.message});onTarget(p,'failed');pending.splice(i,1);done++;}}
  progress({done,total:targets.length,pending:pending.length,issues});
  if(pending.length)await sleep(3500);
 }
 for(const p of pending)onTarget(p,'timeout');return [...issues,...pending.map(p=>({...p,error:'背景仍在處理；稍後可再下載'}))];
}
