// Preview binds the exact server token. Final confirmation authorizes only the shown changes.
export function mountScheduleSync({root,button,file,authorized,request,typeLabel=t=>t}){
 const el=(tag,t,parent)=>{const e=document.createElement(tag);e.textContent=t||'';parent.append(e);return e};
 const parent=root.parentNode,box=document.createElement('div');root.after(box);root.setAttribute('role','status');let epoch=0,busy=false,source=null,mapping={},preview=null,sourceName='';
 const say=t=>root.textContent=t;const controls=()=>{button.disabled=file.disabled=github.disabled=busy;};const line=x=>x?`${x.date}｜${x.time||'未定'}｜${typeLabel(x.type)}｜${x.doctorName||'—'}${x.active?'':'（取消／停會）'}`:'—';
 let named=[];
 function namedLine(tag,prefix,x,parent){
  const node=el(tag,'',parent);
  const refresh=()=>node.textContent=prefix+line(x);refresh();named.push(refresh);return node;
 }
 const fields={period:'時段',locked:'鎖定',expectedAttendees:'預期出席',scheduleVisible:'顯示',scheduleCancelled:'取消標記'};
 const metaLabels={title:'行事曆名稱',doctors:'醫師名單',meeting_order:'晨會類型',meeting_colors:'會議顏色',doctor_colors:'醫師顏色',enabled:'醫師啟用狀態',locked_empty_dates:'鎖定空白日期'};
 function reset(){epoch++;busy=false;source=null;sourceName='';preview=null;mapping={};named=[];box.replaceChildren();say('等待檢查');controls();}
 // Preview is read-only. Flags are bound into the token; no commit until explicit final consent.
 const payload=()=>({...source,mapping:{...mapping},acceptNew:true,acceptCancel:true});
 async function check(){if(!authorized()||busy)return;reset();const e=epoch;busy=true;controls();say('讀取排程並比較…');try{const f=file.files[0];let data;if(f)data=JSON.parse(await f.text());else{const r=await fetch('./schedule.json',{cache:'no-store'});if(!r.ok)throw Error('GitHub schedule.json 讀取失敗');data=await r.json();}if(e!==epoch||!authorized())return;source={schedule:data};sourceName=f?f.name:'GitHub 排程';await compare(e);}catch(err){if(e===epoch){say('檢查失敗：'+err.message);try{await history(e);}catch{} }}finally{if(e===epoch){busy=false;controls();}}}
 async function history(e){const h=await request({action:'schedule-history'});if(e!==epoch||!authorized())return;
  const d=el('details','',box);el('summary',`同步歷史／回復（目前版本 V${h.version}）`,d);if(h.export){const b=el('button','下載 Firestore 正式排程 JSON',d);b.onclick=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(h.export,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='schedule.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};}
  for(const x of h.history){const row=el('p',`V${x.version}${x.version===h.version?'（目前版本）':''}｜${new Date(x.at).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'})}｜${x.count} 筆｜${x.actorName||x.actor||'管理員'}`,d);if(x.version!==h.version){const b=el('button','預覽回復',row);b.onclick=()=>restore(String(x.version));}}
  const earlier=el('details','',d);el('summary','指定較早版本',earlier);const inp=el('input','',earlier);inp.type='number';inp.min='1';inp.setAttribute('aria-label','歷史版本');const b=el('button','預覽回復指定版本',earlier);b.onclick=()=>restore(inp.value);
 }
 async function compare(e){const p=await request({action:'schedule-preview',...payload()});if(e!==epoch||!authorized())return;preview=p;named=[];box.replaceChildren();const modified=p.changes.filter(x=>x.kind==='修改').length,cancelled=p.changes.filter(x=>x.kind==='取消').length;const summary=`新增 ${p.new.length}｜修改 ${modified}｜取消 ${cancelled}｜設定${p.metadataChanged?'有變更':'相同'}`;say(summary);el('p','來源：'+sourceName,box);
  if(p.new.length&&p.removed.length){const group=el('section','',box);el('strong','有新增與取消，請檢查是否為同一場改期',group);el('p','若是同一場晨會，選擇沿用原晨會；若確實是新增及取消，保留目前選項即可。',group);for(const [id,x] of Object.entries(p.unmatchedIncoming)){const row=el('p','',group);namedLine('span','',x,row);const sel=el('select','',row);const label=()=>sel.setAttribute('aria-label','選擇原晨會 · '+line(x));label();named.push(label);sel.add(new Option('確實新增（新晨會）', ''));for(const [old,v] of Object.entries(p.unmatchedExisting))namedLine('option','沿用：',v,sel).value=old;sel.onchange=()=>{if(sel.value)mapping[id]=sel.value;else delete mapping[id];preview=null;commit.disabled=true;recheck();};}}
  for(const [id,old] of Object.entries(mapping)){const r=el('p','已沿用原晨會 '+old.slice(0,8)+' ',box);const b=el('button','取消配對',r);b.onclick=()=>{delete mapping[id];preview=null;commit.disabled=true;recheck();};}
  if(Object.keys(p.metadataDiff||{}).length){const md=el('details','',box);el('summary','排程設定差異',md);for(const [k,v] of Object.entries(p.metadataDiff)){const x=el('p',(metaLabels[k]||k)+'：'+JSON.stringify(v.before??'尚未設定')+' → '+JSON.stringify(v.after),md);x.style.overflowWrap='anywhere';}}
  const detail=el('details','',box);detail.open=p.changes.length>0&&p.changes.length<=10;el('summary',`差異明細（${p.changes.length} 筆）`,detail);if(!p.changes.length)el('p','目前無場次異動。',detail);
  for(const x of p.changes){const r=el('section','',detail);const a=x.before,b=x.after;let kind=x.kind;if(kind==='修改'&&a&&b){const parts=[];if(a.date!==b.date)parts.push('改期');if(a.time!==b.time)parts.push('時間調整');if(a.doctorName!==b.doctorName)parts.push('更換負責醫師');if(a.type!==b.type)parts.push('更換會議類型');kind=parts.join('、')||'補充／修改排程設定';}el('strong',kind,r);if(a)namedLine('p','原：',a,r);if(b)namedLine('p','新：',b,r);for(const k of Object.keys(fields))if(JSON.stringify(a?.[k])!==JSON.stringify(b?.[k]))el('p',`${fields[k]}：${JSON.stringify(a?.[k]??'尚未設定')} → ${JSON.stringify(b?.[k]??'尚未設定')}`,r);if(x.kind==='取消')el('p','保留既有紀錄、錄影及附件，不刪除資料。',r);}
  const commit=el('button',source.restore?'確認並發布回復版本':'確認並發布排程',box);commit.disabled=!p.canCommit||(!p.changes.length&&!p.metadataChanged);commit.onclick=async()=>{if(!authorized()||busy||preview!==p||!confirm(`確定發布新版排程？\n${summary}\n既有內容及歷史紀錄保留。`))return;busy=true;commit.disabled=true;controls();try{const r=await request({action:'schedule-commit',...payload(),token:p.token});if(e!==epoch)return;say(`同步成功：V${r.version}，${r.count} 筆`);box.replaceChildren();preview=null;await history(e);}catch(err){if(e===epoch){preview=null;say('同步未完成：'+err.message+'。請重新檢查。');}}finally{if(e===epoch){busy=false;controls();}}};
  try{await history(e);}catch(err){if(e===epoch)el('p','歷史讀取失敗：'+err.message,box);}
 }
 async function recheck(){if(!authorized()||!source||busy)return;const e=epoch;busy=true;controls();try{await compare(e);}catch(err){if(e===epoch)say('預覽失敗：'+err.message+'。請重新檢查。');}finally{if(e===epoch){busy=false;controls();}}}
 async function restore(v){if(!authorized()||busy||!v)return;reset();source={restore:v};sourceName='歷史版本 V'+v;await recheck();}
 const github=el('button','比較 GitHub 排程',parent);github.onclick=()=>{file.value='';check();};parent.insertBefore(github,file);
 button.onclick=check;file.onchange=check;return {reset,check,refreshNames:()=>named.forEach(f=>f())};
}
