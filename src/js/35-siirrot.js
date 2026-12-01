/* ===== Siirrot ja viikon mukautus (päätös 1.12.2026) =====
   1) Siirrä-arkki: yhden treenin uusi päivä pisteytettynä (avaintreenit ensin, ei kovia peräkkäin, lepopäivä säilyy).
   2) Mukauta viikko: merkitse päivät, joina et ehdi; treenit jaetaan viikon vapaille päiville tärkeysjärjestyksessä,
      ja mahtumattomat kevyet jäävät pois. Esikatselu ennen tallennusta, Peru palauttaa kaiken. */
const STRENGTH_CODES=new Set(["K","SA","T","TL","SL","RF"]);
function movePrio(r){ const c=r[0]; if(c==="R") return 0; if(c==="P"||c==="X") return 1; if(c==="YM"||c==="PT"||(RUN.has(c)&&hasIntensity(r[1]))) return 2;
  if(RUN.has(c)) return 3; if(STRENGTH_CODES.has(c)) return 4; if(LIGHT.has(c)) return 6; return 5; }
const isFreeRest=r=>r[0]==="L"&&!r[1];
const isRunR=r=>RUN.has(r[0])||["P","X","R"].includes(r[0]);
function movableDay(j){ if(j<todayIdx()||j<FIRST||j>=BASE.length) return false; const l=logs[isoOfIdx(j)]; return !(l&&(l.status==="done"||l.status==="skip")); }
/* Pisteytä päivä j treenille r työkopiossa W (idx → rivi). Palauttaa null, jos päivä ei käy. */
function slotScore(W,j,r,from,opt={}){
  const t=W[j]; if(!t||!movableDay(j)||opt.blocked&&opt.blocked.has(j)||isMeno(j)) return null; if(t[0]==="R") return null;
  let score, what;
  if(isFreeRest(t)){ score=3; what="lepopäivä"; }
  else if(LIGHT.has(t[0])&&!/reissu|matka/i.test(t[1]||"")&&!LIGHT.has(r[0])){ score=2.5; what=opt.swap?`${TYPES[t[0]].l.toLowerCase()} siirtyy ${fmt(from)}`:`${TYPES[t[0]].l.toLowerCase()} jää pois`; }
  else if(opt.allowSwap&&t[0]!=="L"&&t[0]!=="R"&&!LIGHT.has(t[0])&&(opt.swap?movePrio(t)>=movePrio(r):movePrio(t)>movePrio(r))&&!(t[0]===r[0]&&t[1]===r[1])){
    if(opt.swap){ const nf=[W[from-1],W[from+1]].filter(Boolean); if(isHardRaw(t)&&nf.some(x=>x!==W[j]&&isHardRaw(x))) return null; }
    score=(opt.swap?2:1.5)-(STRENGTH_CODES.has(t[0])?0.2:0)-(movePrio(t)<=2?1:0); what=opt.swap?`${TYPES[t[0]].l.toLowerCase()} siirtyy ${fmt(from)}`:`${TYPES[t[0]].l.toLowerCase()} siirtyy tai jää pois`; }
  else return null;
  const why=[], hard=isHardRaw(r), nb=[W[j-1],W[j+1]].filter(Boolean);
  if(hard&&nb.some(x=>isHardRaw(x))) return null;                                   // ei kahta kovaa peräkkäin
  if(W[j+1]&&["P","X","R"].includes(W[j+1][0])&&isRunR(r)){ score-=hard?1.5:0.7; why.push("päivä ennen pitkää"); }
  if(isRunR(r)){ const n=nb.filter(isRunR).length; if(n){ score-=0.5*n; why.push(n>1?"juoksua molemmin puolin":"juoksu viereisenä päivänä"); } }
  if(r[0]==="P"&&[5,6].includes(dow(j))){ score+=0.7; why.push("viikonloppu"); }
  if(!LIGHT.has(r[0])&&isFreeRest(t)){ const [a,z]=weekRange(weekOf(j)); let free=0; for(let k=a;k<=z;k++) if(W[k]&&isFreeRest(W[k])&&!(opt.blocked&&opt.blocked.has(k))) free++; if(free<=1){ score-=1; why.push("viikon viimeinen lepopäivä"); } }
  score-=0.05*Math.abs(j-from);
  return {j,score,what,why}; }
function workCopy(a,z){ const W={}; for(let k=a-1;k<=z+1;k++) if(k>=0&&k<BASE.length) W[k]=rawAt(k).slice(); return W; }
/* Yksi treeni: ehdotukset tältä päivältä eteenpäin noin viikon sisällä. */
function moveOptions(i){ const r=rawAt(i), a=Math.max(todayIdx(),FIRST), z=Math.min(BASE.length-1,i+6), W=workCopy(a,z); W[i]=["L","",""];
  const out=[]; for(let j=a;j<=z;j++){ if(j===i) continue; const s=slotScore(W,j,r,i,{swap:true,allowSwap:true}); if(s) out.push(s); }
  return out.sort((x,y)=>y.score-x.score).slice(0,5); }
function applyMove(i,j){ const di=isoOfIdx(i), dj=isoOfIdx(j), prev={[di]:edits[di],[dj]:edits[dj]}, A=rawAt(i), B=rawAt(j);
  edits[dj]={code:A[0],text:A[1],note:A[2]||"",moved:{from:di}};
  edits[di]= isFreeRest(B) ? {code:"L",text:`Siirretty: ${fmt(j)}.`,note:""} : {code:B[0],text:B[1],note:B[2]||"",moved:{from:dj}};
  persist(); closeMove(); render(); toast(`${TYPES[A[0]].l} siirretty: ${fmt(j)}.`,{l:"Peru",fn:()=>restoreEdits(prev)}); }
function restoreEdits(prev){ for(const k in prev){ if(prev[k]) edits[k]=prev[k]; else delete edits[k]; } persist(); render(); toast("Palautettu."); }
/* Viikon mukautus: estetyt päivät → treenit muualle tärkeysjärjestyksessä. */
function planWeek(w,blocked){ const [a0,z]=weekRange(w), a=Math.max(a0,todayIdx(),FIRST), W=workCopy(a,z), B=new Set(blocked), moves=[], dropped=[], stuck=[];
  const todo=[...B].sort((x,y)=>x-y).map(i=>({i,r:W[i]})).filter(x=>x.r[0]!=="L");
  for(const i of B) W[i]=["L","ei treeniä.","_"];
  todo.sort((x,y)=>movePrio(x.r)-movePrio(y.r)||x.i-y.i);
  let guard=0;
  while(todo.length&&guard++<40){ const {i,r,disp}=todo.shift(); if(r[0]==="R"){ stuck.push({i,r}); continue; }
    let best=null; for(let j=a;j<=z;j++){ if(B.has(j)||j===i&&!disp) continue; if(disp&&j===i) continue; const s=slotScore(W,j,r,i,{blocked:B,allowSwap:true}); if(s&&(!best||s.score>best.score)) best=s; }
    if(best&&(best.score>0.5||movePrio(r)<=2)){ const t=W[best.j];
      if(LIGHT.has(t[0])) dropped.push({i:best.j,r:t,why:"tilalle siirtyi treeni"});
      else if(!isFreeRest(t)){ todo.push({i:best.j,r:t,disp:true}); todo.sort((x,y)=>movePrio(x.r)-movePrio(y.r)); }
      W[best.j]=r.slice(); moves.push({from:i,to:best.j,r,why:best.why}); }
    else dropped.push({i,r,why:disp?"tilalle tuli tärkeämpi treeni":LIGHT.has(r[0])?"kevyt, ei mahdu":"ei sopivaa päivää",disp}); }
  return {a,z,W,moves,dropped,stuck,blocked:[...B]}; }
function applyWeekPlan(P,reason){ const prev={}; const set=(j,v)=>{ const d=isoOfIdx(j); if(!(d in prev)) prev[d]=edits[d]; edits[d]=v; };
  const label=(reason||"Ei ehdi").trim();
  for(const i of P.blocked) set(i,{code:"L",text:`${label}: ei treeniä.`,note:label});
  for(const m of P.moves) set(m.to,{code:m.r[0],text:m.r[1],note:"",moved:{from:isoOfIdx(m.from)}});
  for(const d of P.dropped) if(!P.blocked.includes(d.i)&&!P.moves.some(m=>m.to===d.i)) set(d.i,{code:"L",text:"",note:""});
  /* Sama treeni voi siirtyä kahdesti (syrjäytetty): vain viimeinen sijainti jää voimaan, aiempi kohde sai jo uuden treenin. */
  persist(); closeMove(); render(); toast(`Viikko mukautettu: ${P.moves.length} siirtoa${P.dropped.length?`, ${P.dropped.length} jää pois`:""}.`,{l:"Peru",fn:()=>restoreEdits(prev)}); }

/* ---- Arkki ---- */
let mv=null;
function openMove(i){ mv={mode:"one",i}; renderMove(); $("mvBg").classList.add("open"); document.body.classList.add("locked"); }
function openWeekAdjust(w){ mv={mode:"week",w,blocked:new Set(),reason:""}; renderMove(); $("mvBg").classList.add("open"); document.body.classList.add("locked"); }
function closeMove(){ $("mvBg").classList.remove("open"); document.body.classList.remove("locked"); mv=null; }
function renderMove(){ if(!mv) return; const body=$("mvBody");
  if(mv.mode==="one"){ const i=mv.i, r=rawAt(i), opts=moveOptions(i);
    $("mvEyebrow").textContent=fmt(i); $("mvTitle").textContent=`Siirrä: ${TYPES[r[0]].l}`; $("mvApply").hidden=true;
    body.innerHTML=`${opts.length?`<p class="tip">Paras ensin. Kovia treenejä ei laiteta peräkkäin, ja viikkoon jää lepopäivä.</p><div class="mvopts">${opts.map((o,k)=>`<button class="btn${k===0?" primary":""} mvopt" data-mvto="${o.j}"><b>${fmt(o.j)}</b><span>${esc(o.what)}${o.why.length?` · ${esc(o.why.join(", "))}`:""}</span></button>`).join("")}</div>`:`<p class="tip">Lähipäivinä ei ole vapaata päivää tälle treenille.</p>`}
      <div class="mvalt">${i+1<BASE.length&&movableDay(i)?`<button class="link" data-mvtomorrow="${isoOfIdx(i)}">Tee huomenna toisen treenin lisäksi</button>`:""}<button class="link" data-mvweek="${weekOf(i)}" data-mvblock="${i}">En ehdi useampana päivänä → mukauta viikko</button></div>`;
    return; }
  const w=mv.w, [a0,z]=weekRange(w), a=Math.max(a0,todayIdx(),FIRST), P=planWeek(w,[...mv.blocked]);
  $("mvEyebrow").textContent=`Viikko ${wkNo(w)}`; $("mvTitle").textContent="Mukauta viikko"; $("mvApply").hidden=false; $("mvApply").disabled=!mv.blocked.size;
  const days=[]; for(let j=a;j<=z;j++) days.push(j);
  const row=(j,r)=>`${fmt(j)} ${TYPES[r[0]].l.toLowerCase()}`;
  body.innerHTML=`<p class="tip">Napauta päivät, joina et ehdi treenata. Treenit siirtyvät viikon muille päiville tärkeysjärjestyksessä: pitkä lenkki ja testi ensin, kävelyt viimeisenä.</p>
    <div class="mvdays" role="group" aria-label="Päivät, joina et ehdi">${days.map(j=>{ const r=rawAt(j), on=mv.blocked.has(j); return `<button class="mvday${on?" on":""}" data-mvday="${j}" aria-pressed="${on}"><b>${DOW[dow(j)]} ${fmt(j).split(" ")[1]}</b><small>${r[0]==="L"?(r[1]?"meno":"lepo"):esc(SHORT[r[0]]||TYPES[r[0]].l)}</small></button>`; }).join("")}</div>
    <div class="field"><label for="mvReason">Syy <small>näkyy kalenterissa</small></label><input id="mvReason" value="${esc(mv.reason)}" placeholder="esim. Kiire töissä"></div>
    ${mv.blocked.size?`<div class="mvprev"><b>Esikatselu</b><ul>
      ${P.moves.map(m=>`<li>→ ${esc(row(m.from,m.r))} siirtyy <b>${fmt(m.to)}</b>${m.why.length?` <small>(${esc(m.why.join(", "))})</small>`:""}</li>`).join("")}
      ${P.dropped.map(d=>`<li>✕ ${esc(row(d.i,d.r))} jää pois <small>(${esc(d.why)})</small></li>`).join("")}
      ${P.stuck.map(d=>`<li>⚠️ ${esc(row(d.i,d.r))}: kisaa ei siirretä</li>`).join("")}
      ${!P.moves.length&&!P.dropped.length?"<li>Valituilla päivillä ei ole treenejä.</li>":""}</ul></div>`:""}`; }
document.addEventListener("click",e=>{
  const o=e.target.closest("[data-mvopen]"); if(o){ openMove(+o.dataset.mvopen); return; }
  const wa=e.target.closest("[data-mvweekopen]"); if(wa){ openWeekAdjust(+wa.dataset.mvweekopen); return; }
  if(!mv) return;
  const t=e.target.closest("[data-mvto]"); if(t){ applyMove(mv.i,+t.dataset.mvto); return; }
  const tm=e.target.closest("[data-mvtomorrow]"); if(tm){ const k=tm.dataset.mvtomorrow; closeMove(); moveTomorrow(k); return; }
  const wk=e.target.closest("[data-mvweek]"); if(wk){ const b=+wk.dataset.mvblock; mv={mode:"week",w:+wk.dataset.mvweek,blocked:new Set([b]),reason:""}; renderMove(); return; }
  const d=e.target.closest("[data-mvday]"); if(d){ const j=+d.dataset.mvday; mv.reason=($("mvReason")||{}).value||mv.reason; mv.blocked.has(j)?mv.blocked.delete(j):mv.blocked.add(j); renderMove(); return; }
});
$("mvX").onclick=closeMove; $("mvCancel").onclick=closeMove;
$("mvBg").addEventListener("click",e=>{ if(e.target===$("mvBg")) closeMove(); });
$("mvApply").onclick=()=>{ if(!mv||mv.mode!=="week"||!mv.blocked.size) return; const P=planWeek(mv.w,[...mv.blocked]); applyWeekPlan(P,($("mvReason")||{}).value||""); };
