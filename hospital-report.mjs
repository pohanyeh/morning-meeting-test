export const COURSE=['病人安全','醫療品質','醫病溝通','醫學倫理','醫事法規','感染控制','實證醫學','病歷寫作','跨領域','政策推廣'];
export const HOSPITAL_TYPES=['Mortality & Morbidity','Case Conference','Journal Meeting','Combined Meeting','Morning Meeting','特別演講','其他'];
export const TYPE_MAP={'Video':'Morning Meeting','專題演講':'特別演講','綜合大會':'Combined Meeting','Case & Clinical pearls':'Case Conference','VS research meeting':'其他：Research Meeting','影像討論':'Case Conference','科事務會議':'其他：行政會議','RRC會議':'其他：RRC 會議','TransPRK教學':'Morning Meeting'};
export const HEADERS=['日期（星期）','時間','學術活動主題類型','課程分類','晨會主題','負責醫師','地點','人數','備註'];
export const WIDTHS=[12,10,15,8,22,8,10,5,10];
export function locationFor(m,p={},meetEnabled=false){const locs=Array.isArray(p.locations)?p.locations:['13B 討論室','眼科門診區'];const def=locs.includes(p.defaultLocation)?p.defaultLocation:'13B 討論室';const loc=p.individual===true&&locs.includes(m.location)?m.location:def;return loc+(p.includeMeet!==false&&meetEnabled?'與 Google Meet 線上會議':'');}
export function displayType(type,p={}){const n=p.names?.[type];return typeof n==='string'&&n.trim()?n.trim():type;}
export function hospitalType(type,p={}){const t=p.mapping?.[type];return typeof t==='string'&&(HOSPITAL_TYPES.slice(0,-1).includes(t)||/^其他：\S/.test(t))?t:TYPE_MAP[type]||type;}
export function expectedCount(m){if(!Array.isArray(m.expectedAttendees))return '未定';return String(new Set(m.expectedAttendees.filter(x=>typeof x==='string'&&x.trim()&&!/公用帳號|tucheng\.oph@gmail\.com/i.test(x)).map(x=>x.trim())).size);}
export function reportRow(m,p={},meetEnabled=false){const day='日一二三四五六'[new Date(m.date+'T00:00:00Z').getUTCDay()]||'—';const date=m.date+'（'+day+'）';if(m.active!==true)return [date,'—','停會','—','—','—','—','—','—'];return [date,m.time||'未定',hospitalType(m.type,p),COURSE.includes(m.courseCategory)?m.courseCategory:'—',m.topic?.trim()||'未定',m.doctorName||'—',locationFor(m,p,meetEnabled),expectedCount(m),typeof m.notes==='string'?m.notes.replace(/https?:\/\/[^\s<>"'，。；、]+/g,'').trim()||'—':'—'];}

export function reportControls(card,m,policy,canSave,save){
 const wrap=document.createElement('div');wrap.className='report-controls';card.append(wrap);
 const label=document.createElement('label');label.textContent='課程分類';const sel=document.createElement('select');sel.setAttribute('aria-label','課程分類');for(const v of ['',...COURSE])sel.add(new Option(v||'尚未指定',v));sel.value=COURSE.includes(m.courseCategory)?m.courseCategory:'';label.append(sel);wrap.append(label);
 let loc=null;if(policy.individual===true){const l=document.createElement('label');l.textContent='文件地點（選填）';loc=document.createElement('select');loc.setAttribute('aria-label','文件地點（選填）');loc.add(new Option('使用預設',''));for(const v of policy.locations||[])loc.add(new Option(v,v));loc.value=(policy.locations||[]).includes(m.location)?m.location:'';l.append(loc);wrap.append(l);}
 const button=document.createElement('button');button.type='button';button.textContent='儲存申報設定';const state=document.createElement('p');wrap.append(button,state);let busy=false;
 const refresh=()=>{const disabled=busy||!canSave();sel.disabled=button.disabled=disabled;if(loc)loc.disabled=disabled;};
 button.onclick=async()=>{if(!canSave()||busy)return;busy=true;refresh();try{const patch={};if(sel.value!==(m.courseCategory||''))patch.courseCategory=sel.value;if(loc&&loc.value!==(m.location||''))patch.location=loc.value;if(Object.keys(patch).length){await save(patch);Object.assign(m,patch);}state.textContent='已儲存申報設定';}catch(e){state.textContent='儲存失敗：'+e.message;}finally{busy=false;refresh();}};refresh();return refresh;
}
