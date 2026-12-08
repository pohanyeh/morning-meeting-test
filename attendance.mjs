export const MARK='TCATT1:';
export const MODES=['實體參加','線上參加','未參加'];
export const MAX_PEOPLE=10;
const invalidName=n=>!n||n.length>30||/公用帳號|tucheng\.oph@gmail\.com/i.test(n);
export function decodeAttendance(text){if(!text?.startsWith(MARK))return null;const a=JSON.parse(text.slice(MARK.length));if(!Array.isArray(a)||a.length>MAX_PEOPLE||a.some(r=>!r||typeof r.n!=='string'||typeof r.r!=='string'||typeof r.s!=='string'||typeof r.e!=='boolean'))throw Error('出席資料格式錯誤');return a;}
export function encodeAttendance(rows,complete=false){const seen=new Set();const a=rows.map(r=>({n:r.n.trim(),r:r.r.trim(),s:r.s,e:r.e===true}));if(!a.length||a.length>MAX_PEOPLE||!a.some(r=>r.e))throw Error('出席名單需含預期人員，最多10人');for(const r of a){if(invalidName(r.n)||seen.has(r.n)||!r.r||r.r.length>12||(!MODES.includes(r.s)&&(complete||r.s!=='')))throw Error('請確認出席姓名、職類及參加方式（不可重複）');seen.add(r.n);}const text=MARK+JSON.stringify(a);if(text.length>1000)throw Error('出席資料超過長度限制');return text;}
export function initialAttendance(text,expected){const saved=decodeAttendance(text);if(saved)return saved;const old=(text||'').split(/[、,，;；\n]/).map(x=>x.trim()).filter(x=>!invalidName(x));return [...new Set([...expected,...old])].filter(x=>!invalidName(x)).map(n=>({n,r:n==='周宏達'?'主任':'醫師',s:'',e:expected.includes(n)}));}
export function attendanceText(text){try{const a=decodeAttendance(text);return a?a.map(r=>`${r.r} ${r.n}：${r.s||'未確認'}${r.e?'':'（額外）'}`).join('\n'):(text||'')+'（舊版：出席方式未記錄）';}catch{return '出席資料格式錯誤';}}
