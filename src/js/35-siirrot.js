/* ===== Muuta: yksi reitti siirtoihin, lajinvaihtoon ja kiireisiin päiviin (päätös 1.12.2026) =====
   Päivän ⇄ Muuta -nappi avaa aina saman arkin: 1) siirrä toiselle päivälle, 2) teen jotain muuta (laji + kesto),
   3) en ehdi (viikon mukautus esikatselulla). Viikkonäkymän "Muuta viikkoa" avaa saman arkin viikkotilassa.
   Menon tai lajin syrjäyttämä treeni saa uuden päivän samasta arkista. Kaikki siirrot pisteytetään samalla
   logiikalla (slotScore), ja jokaisen muutoksen voi perua. */
const STRENGTH_CODES=new Set(["K","SA","T","TL","SL","RF"]);
function movePrio(r){ const c=r[0]; if(c==="R") return 0; if(c==="P"||c==="X") return 1; if(c==="YM"||c==="PT"||(RUN.has(c)&&hasIntensity(r[1]))) return 2;
  if(RUN.has(c)) return 3; if(STRENGTH_CODES.has(c)) return 4; if(LIGHT.has(c)) return 6; return 5; }
/* Lepopäivä, jolle treenin voi siirtää: lepo ilman menoa tai matkaa (ohjeteksti kuten "Kävely käy" ei estä). */
const isFreeRest=r=>r[0]==="L"&&!/ei treeniä|reissu|matka|lento|juhla|kisa/i.test(r[1]||"");
const isRunR=r=>RUN.has(r[0])||["P","X","R"].includes(r[0]);
const tl=c=>(SPLABEL[c]||TYPES[c].l).toLowerCase();
function movableDay(j){ if(j<todayIdx()||j<FIRST||j>=BASE.length) return false; const l=logs[isoOfIdx(j)]; return !(l&&(l.status==="done"||l.status==="skip")); }
/* Pisteytä päivä j treenille r työkopiossa W (idx → rivi). Palauttaa null, jos päivä ei käy.
   opt.swap: vaihto (syrjäytetty menee lähtöpäivälle), opt.allowSwap: saa syrjäyttää vähemmän tärkeän,
   opt.blocked: estetyt päivät, opt.impactDay: lajipäivä, jonka jälkeen ei mieluiten juosta. */
function slotScore(W,j,r,from,opt={}){
  const t=W[j]; if(!t||!movableDay(j)||opt.blocked&&opt.blocked.has(j)||isMeno(j)) return null; if(t[0]==="R") return null;
  let score, what;
  if(isFreeRest(t)){ score=3; what="lepopäivä"; }
  else if(LIGHT.has(t[0])&&!/reissu|matka/i.test(t[1]||"")&&!LIGHT.has(r[0])){ score=2.5; what=opt.swap?`${tl(t[0])} siirtyy ${fmt(from)}`:`${tl(t[0])} jää pois`; }
  else if(opt.allowSwap&&t[0]!=="L"&&!LIGHT.has(t[0])&&(opt.swap?movePrio(t)>=movePrio(r):movePrio(t)>movePrio(r))&&!(t[0]===r[0]&&t[1]===r[1])){
    if(opt.swap){ const nf=[W[from-1],W[from+1]].filter(Boolean); if(isHardRaw(t)&&nf.some(x=>x!==W[j]&&isHardRaw(x))) return null; }
    score=(opt.swap?2:1.5)-(STRENGTH_CODES.has(t[0])?0.2:0)-(movePrio(t)<=2?1:0); what=opt.swap?`${tl(t[0])} siirtyy ${fmt(from)}`:`${tl(t[0])} jää pois`; }
  else return null;
  const why=[], hard=isHardRaw(r), nb=[W[j-1],W[j+1]].filter(Boolean);
  if(hard&&nb.some(x=>isHardRaw(x))) return null;                                   // ei kahta kovaa peräkkäin
  if(W[j+1]&&["P","X","R"].includes(W[j+1][0])&&isRunR(r)){ score-=hard?1.5:0.7; why.push("päivä ennen pitkää"); }
  if(isRunR(r)){ const n=nb.filter(isRunR).length; if(n){ score-=0.5*n; why.push(n>1?"juoksua molemmin puolin":"juoksu viereisenä päivänä"); } }
  if(opt.impactDay!=null&&isRunR(r)){ if(j===opt.impactDay+1){ score-=2; why.push("päivä lajin jälkeen"); } else if(j===opt.impactDay-1){ score-=0.5; why.push("päivä ennen lajia"); } }
  if(r[0]==="P"&&[5,6].includes(dow(j))){ score+=0.7; why.push("viikonloppu"); }
  if(!LIGHT.has(r[0])&&isFreeRest(t)){ const [a,z]=weekRange(weekOf(j)); let free=0; for(let k=a;k<=z;k++) if(W[k]&&isFreeRest(W[k])&&!(opt.blocked&&opt.blocked.has(k))) free++; if(free<=1){ score-=1; why.push("viikon viimeinen lepopäivä"); } }
  score-=0.05*Math.abs(j-from);
  return {j,score,what,why}; }
function workCopy(a,z){ const W={}; for(let k=a-1;k<=z+1;k++) if(k>=0&&k<BASE.length) W[k]=rawAt(k).slice(); return W; }
/* Siirrä: oman päivän treeni toiselle päivälle (vaihto). */
function moveOptions(i){ const r=rawAt(i), a=Math.max(todayIdx(),FIRST), z=Math.min(BASE.length-1,i+6), W=workCopy(a,z); W[i]=["L","",""];
  const out=[]; for(let j=a;j<=z;j++){ if(j===i) continue; const s=slotScore(W,j,r,i,{swap:true,allowSwap:true}); if(s) out.push(s); }
  return out.sort((x,y)=>y.score-x.score).slice(0,5); }
/* Laji tai meno vei päivän: syrjäytetty treeni saman viikon muille päiville. */
function displacedOptions(i,r,ctx={}){ const [a0,z]=weekRange(weekOf(i)), a=Math.max(a0,todayIdx(),FIRST), W=workCopy(a,z);
  const out=[]; for(let j=a;j<=z;j++){ if(j===i) continue; const s=slotScore(W,j,r,i,{allowSwap:true,impactDay:ctx.impact?i:null}); if(s) out.push(s); }
  return out.sort((x,y)=>y.score-x.score).slice(0,4); }
function snap(days){ const p={}; for(const j of days){ const d=isoOfIdx(j); p[d]=edits[d]; } return p; }
function restoreEdits(prev){ for(const k in prev){ if(prev[k]) edits[k]=prev[k]; else delete edits[k]; } persist(); render(); toast("Palautettu."); }
function applyMove(i,j){ const prev=snap([i,j]), di=isoOfIdx(i), dj=isoOfIdx(j), A=rawAt(i), B=rawAt(j);
  edits[dj]={code:A[0],text:A[1],note:A[2]||"",moved:{from:di}};
  edits[di]= isFreeRest(B) ? {code:"L",text:`Siirretty: ${fmt(j)}.`,note:"",movedTo:dj} : {code:B[0],text:B[1],note:B[2]||"",moved:{from:dj}};
  persist(); closeMove(); render(); toast(`${TYPES[A[0]].l} siirretty: ${fmt(j)}.`,{l:"Peru",fn:()=>restoreEdits(prev)}); }
/* En ehdi: estetyt päivät → treenit muualle tärkeysjärjestyksessä, vähemmän tärkeät syrjäytyvät tai jäävät pois. */
function planWeek(w,blocked){ const [a0,z]=weekRange(w), a=Math.max(a0,todayIdx(),FIRST), W=workCopy(a,z), B=new Set(blocked), moves=[], dropped=[], stuck=[];
  const todo=[...B].sort((x,y)=>x-y).map(i=>({i,r:W[i]})).filter(x=>x.r[0]!=="L");
  for(const i of B) W[i]=["L","ei treeniä.","_"];
  todo.sort((x,y)=>movePrio(x.r)-movePrio(y.r)||x.i-y.i);
  let guard=0;
  while(todo.length&&guard++<40){ const {i,r,disp}=todo.shift(); if(r[0]==="R"){ stuck.push({i,r}); continue; }
    let best=null; for(let j=a;j<=z;j++){ if(B.has(j)||j===i) continue; const s=slotScore(W,j,r,i,{blocked:B,allowSwap:true}); if(s&&(!best||s.score>best.score)) best=s; }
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
  persist(); closeMove(); render(); toast(`Viikko muutettu: ${P.moves.length} siirtoa${P.dropped.length?`, ${P.dropped.length} jää pois`:""}.`,{l:"Peru",fn:()=>restoreEdits(prev)}); }
/* Teen jotain muuta: laji korvaa päivän. */
function sportInfo(i,sp,min){ const r=rawAt(i), need=coverNeed(i,r,sp);
  const lk=/lihaskunto/i.test(r[1]||"")&&STRENGTHY.has(sp)?(min>=STR_MIN?" Lihaskunto hoituu lajilla.":` Lihaskunto ei hoidu alle ${STR_MIN} min lajilla.`):"";
  const imp=impactful(sp,min)?" Seuraavalle päivälle ei mieluiten juoksua.":"";
  if(r[0]==="L") return `Lisätään päivän treeniksi.${imp}`;
  if(need&&min>=need) return `Kevyt lenkki hoituu lajilla (peruskausi, vähintään ${need} min): ei siirtoa.${imp}`;
  if(RUN.has(r[0])||["P","X"].includes(r[0])) return `${TYPES[adjustMoved(r,sp,min)[0]].l} siirtyy toiselle päivälle: valitset päivän seuraavaksi.${need?` Vähintään ${need} min ${tl(sp)} korvaisi lenkin.`:""}${lk}${imp}`;
  return `${TYPES[r[0]].l} korvautuu lajilla.${lk}${imp}`; }
function applySport(i,sp,min,done){ const was=rawAt(i), d=isoOfIdx(i), label=SPLABEL[sp]||TYPES[sp].l, prev=snap([i]), prevLog=logs[d];
  edits[d]={code:sp,text:sportText(sp,label,min),note:label,ev:{name:label,kind:"sport",sp,min}};
  if(done){ logs[d]={...(prevLog||{}),status:"done",type:sp,min,flags:(prevLog&&prevLog.flags)||[],note:(prevLog&&prevLog.note)||"",quick:true,updatedAt:new Date().toISOString()}; }
  const undoAll=()=>{ if(done){ if(prevLog) logs[d]=prevLog; else delete logs[d]; } restoreEdits(prev); };
  if(i<todayIdx()){ persist(); closeMove(); render(); toast(`${label} ${min} min kirjattu: ${fmt(i)}.`,{l:"Peru",fn:undoAll}); return; }
  const need=coverNeed(i,was,sp);
  if(need&&min>=need){ edits[d].covers="J"; persist(); closeMove(); render(); toast(`Kevyt lenkki hoidettu lajilla: ${label} (${fmt(i)}).`,{l:"Peru",fn:undoAll}); return; }
  persist();
  if(RUN.has(was[0])||["P","X"].includes(was[0])){ render(); mv={mode:"displaced",i,r:adjustMoved(was,sp,min),ctx:{impact:impactful(sp,min)},prev,label}; renderMove(); return; }
  closeMove(); render(); toast(`${label} ${min} min: ${fmt(i)}${done?" ✓":""}.`,{l:"Peru",fn:undoAll}); }
function applyDisplaced(j){ const {i,r,prev}=mv, all={...snap([j]),...prev}; edits[isoOfIdx(j)]={code:r[0],text:r[1],note:"",moved:{from:isoOfIdx(i)}};
  persist(); closeMove(); render(); toast(`${TYPES[r[0]].l} siirretty: ${fmt(j)}.`,{l:"Peru",fn:()=>restoreEdits(all)}); }

/* ---- Arkki ---- */
let mv=null;
function showMv(){ $("mvBg").classList.add("open"); document.body.classList.add("locked"); }
function openMuuta(i){ mv=i<todayIdx()?{mode:"sport",i,sp:"PA",min:60,done:true}:{mode:"menu",i}; renderMove(); showMv(); } // mennyt päivä: kortissa jo ✓ Tehty ja ✕ Väliin, tämä on "Tein muuta"
function openWeekMenu(w){ mv={mode:"weekmenu",w}; renderMove(); showMv(); }
/* Meno tai laji vei treenipäivän: sama arkki ehdottaa uuden päivän syrjäytetylle treenille. */
function openDisplaced(i,r,ctx={},label="",prev={}){ mv={mode:"displaced",i,r,ctx,prev,label}; renderMove(); showMv(); }
function closeMove(){ $("mvBg").classList.remove("open"); document.body.classList.remove("locked"); mv=null; }
const bigOpt=(attr,ic,title,sub)=>`<button class="mvbig" ${attr}><span class="mvic" aria-hidden="true">${ic}</span><span class="mvtx"><b>${title}</b><small>${sub}</small></span></button>`;
const dayChip=(j,attr,on)=>{ const r=rawAt(j); return `<button class="mvday${on?" on":""}" ${attr} aria-pressed="${!!on}"><b>${fmt(j)}</b><small>${r[0]==="L"?(r[1]?"meno":"lepo"):esc(SHORT[r[0]]||TYPES[r[0]].l)}</small></button>`; };
const optList=(opts,attr)=>`<div class="mvopts">${opts.map((o,k)=>`<button class="btn${k===0?" primary":""} mvopt" ${attr}="${o.j}"><b>${fmt(o.j)}</b><span>${esc(o.what)}${o.why.length?` · ${esc(o.why.join(", "))}`:""}</span></button>`).join("")}</div>`;
function renderMove(){ if(!mv) return; const body=$("mvBody"); $("mvApply").hidden=true; $("mvBack").hidden=!mv.back;
  if(mv.mode==="menu"){ const i=mv.i, r=rawAt(i);
    $("mvEyebrow").textContent=fmt(i); $("mvTitle").textContent=r[0]==="L"?"Muuta lepopäivää":`Muuta: ${TYPES[r[0]].l}`;
    body.innerHTML=`<div class="mvmenu">
      ${r[0]!=="L"&&r[0]!=="R"?bigOpt(`data-mvgo="one"`,"📅","Siirrä toiselle päivälle","Näet sopivat päivät, paras ensin"):""}
      ${r[0]!=="R"?bigOpt(`data-mvgo="sport"`,"🔄",r[0]==="L"?"Lisää laji tälle päivälle":"Teen jotain muuta","Esim. beachvolley, uinti tai Tribe. Sovellus hoitaa siirrot"):""}
      ${r[0]!=="L"?bigOpt(`data-mvgo="week"`,"🚫","En ehdi","Treenit jaetaan viikon muille päiville. Voit valita useamman päivän"):""}
    </div><p class="tip"><button class="link" data-mvedit="${isoOfIdx(i)}">Muokkaa treenin sisältöä</button></p>`; return; }
  if(mv.mode==="one"){ const i=mv.i, r=rawAt(i), opts=moveOptions(i);
    $("mvEyebrow").textContent=fmt(i); $("mvTitle").textContent=`Siirrä: ${TYPES[r[0]].l}`;
    body.innerHTML=`${opts.length?`<p class="tip">Paras ensin. Kovia treenejä ei laiteta peräkkäin, ja viikkoon jää lepopäivä.</p>${optList(opts,"data-mvto")}`:`<p class="tip">Lähipäivinä ei ole sopivaa päivää tälle treenille.</p>`}
      ${i+1<BASE.length&&movableDay(i)?`<p class="tip"><button class="link" data-mvtomorrow="${isoOfIdx(i)}">Tee huomenna toisen treenin lisäksi</button></p>`:""}`; return; }
  if(mv.mode==="displaced"){ const {i,r,label}=mv, opts=displacedOptions(i,r,mv.ctx);
    $("mvEyebrow").textContent=`${fmt(i)}${label?` · ${label}`:""}`; $("mvTitle").textContent=`Minne ${TYPES[r[0]].l.toLowerCase()}?`;
    body.innerHTML=`${opts.length?optList(opts,"data-mvdisp"):`<p class="tip">Tällä viikolla ei ole sopivaa päivää.</p>`}
      <p class="tip"><button class="link" data-mvdrop>Jätä pois tältä viikolta</button></p>`; return; }
  if(mv.mode==="sport"){ const i=mv.i, sp=mv.sp, min=mv.min;
    $("mvEyebrow").textContent=fmt(i); $("mvTitle").textContent=rawAt(i)[0]==="L"?"Lisää laji":"Teen jotain muuta";
    body.innerHTML=`<div class="sports" role="group" aria-label="Laji">${SPORTS.filter(x=>x[0]!=="J").map(([c,e])=>`<button type="button" data-mvsp="${c}" aria-pressed="${c===sp}"><span>${e}</span>${esc(SPLABEL[c]||TYPES[c].l)}</button>`).join("")}</div>
      <div class="field"><label for="mvMin">Kesto (min)</label><input type="number" id="mvMin" inputmode="numeric" min="10" max="600" step="5" value="${min}"></div>
      ${i<=todayIdx()?`<label class="mvdone"><input type="checkbox" id="mvDone" ${mv.done||i<todayIdx()?"checked":""}> Tein jo tämän: merkitse tehdyksi</label>`:""}
      <p class="tip" id="mvSpInfo">${esc(i<todayIdx()?(rawAt(i)[0]==="L"?"Lisätään päivälle tehtynä.":`${TYPES[rawAt(i)[0]].l} korvautuu lajilla. Menneitä treenejä ei siirretä.`):sportInfo(i,sp,min))}</p>`;
    $("mvApply").hidden=false; $("mvApply").disabled=false; $("mvApply").textContent="Tallenna"; return; }
  if(mv.mode==="weekmenu"){ const w=mv.w;
    $("mvEyebrow").textContent=`Viikko ${wkNo(w)}`; $("mvTitle").textContent="Muuta viikkoa";
    body.innerHTML=`<div class="mvmenu">
      ${bigOpt(`data-mvgo="week"`,"🚫","En ehdi joinain päivinä","Valitse päivät, treenit jaetaan muille päiville")}
      ${bigOpt(`data-mvgo="pickday"`,"🔄","Teen jotain muuta jonain päivänä","Laji ja kesto, sovellus hoitaa siirrot")}
      ${bigOpt(`data-mvmeno`,"📌","Meno, juhlat tai matka","Muistutus kalenteriin tai usean päivän matka")}
    </div>`; return; }
  if(mv.mode==="pickday"){ const w=mv.w, [a0,z]=weekRange(w), a=Math.max(a0,todayIdx(),FIRST);
    $("mvEyebrow").textContent=`Viikko ${wkNo(w)}`; $("mvTitle").textContent="Minä päivänä?";
    const ds=[]; for(let j=a;j<=z;j++) if(movableDay(j)&&rawAt(j)[0]!=="R") ds.push(j);
    body.innerHTML=`<div class="mvdays">${ds.map(j=>dayChip(j,`data-mvpick="${j}"`,false)).join("")}</div>`; return; }
  /* week: en ehdi */
  const w=mv.w, [a0,z]=weekRange(w), a=Math.max(a0,todayIdx(),FIRST), P=planWeek(w,[...mv.blocked]);
  $("mvEyebrow").textContent=`Viikko ${wkNo(w)}`; $("mvTitle").textContent="En ehdi"; $("mvApply").hidden=false; $("mvApply").disabled=!mv.blocked.size; $("mvApply").textContent="Tee muutokset";
  const days=[]; for(let j=a;j<=z;j++) days.push(j);
  const row=(j,r)=>`${fmt(j)} ${TYPES[r[0]].l.toLowerCase()}`;
  body.innerHTML=`<p class="tip">Napauta päivät, joina et ehdi treenata. Pitkä lenkki ja testi siirtyvät ensin, kävelyt jäävät tarvittaessa pois.</p>
    <div class="mvdays" role="group" aria-label="Päivät, joina et ehdi">${days.map(j=>dayChip(j,`data-mvday="${j}"`,mv.blocked.has(j))).join("")}</div>
    <div class="field"><label for="mvReason">Syy <small>näkyy kalenterissa</small></label><input id="mvReason" value="${esc(mv.reason)}" placeholder="esim. Kiire töissä"></div>
    ${mv.blocked.size?`<div class="mvprev"><b>Näin viikko muuttuu</b><ul>
      ${P.moves.map(m=>`<li>→ ${esc(row(m.from,m.r))} siirtyy <b>${fmt(m.to)}</b>${m.why.length?` <small>(${esc(m.why.join(", "))})</small>`:""}</li>`).join("")}
      ${P.dropped.map(d=>`<li>✕ ${esc(row(d.i,d.r))} jää pois <small>(${esc(d.why)})</small></li>`).join("")}
      ${P.stuck.map(d=>`<li>⚠️ ${esc(row(d.i,d.r))}: kisaa ei siirretä</li>`).join("")}
      ${!P.moves.length&&!P.dropped.length?"<li>Valituilla päivillä ei ole treenejä.</li>":""}</ul></div>`:""}`; }
document.addEventListener("click",e=>{
  const o=e.target.closest("[data-mvmenu]"); if(o){ openMuuta(+o.dataset.mvmenu); return; }
  const wm=e.target.closest("[data-mvweekmenu]"); if(wm){ openWeekMenu(+wm.dataset.mvweekmenu); return; }
  if(!mv) return;
  const g=e.target.closest("[data-mvgo]"); if(g){ const m=g.dataset.mvgo, back={...mv};
    if(m==="week") mv={mode:"week",w:mv.w??weekOf(mv.i),blocked:new Set(mv.i!=null?[mv.i]:[]),reason:"",back};
    else if(m==="pickday") mv={mode:"pickday",w:mv.w,back};
    else mv={mode:m,i:mv.i,sp:"PA",min:60,back};
    renderMove(); return; }
  const pk=e.target.closest("[data-mvpick]"); if(pk){ mv={mode:"sport",i:+pk.dataset.mvpick,sp:"PA",min:60,back:{...mv}}; renderMove(); return; }
  if(e.target.closest("[data-mvmeno]")){ const w=mv.w; closeMove(); openEvent(Math.max(todayIdx(),FIRST,weekRange(w)[0])); return; }
  const ed=e.target.closest("[data-mvedit]"); if(ed){ const k=ed.dataset.mvedit; closeMove(); openEditor(k); const pe=$("planEdit"); if(pe&&!pe.hidden){ pe.open=true; pe.scrollIntoView({block:"nearest"}); } return; }
  const t=e.target.closest("[data-mvto]"); if(t){ applyMove(mv.i,+t.dataset.mvto); return; }
  const ds=e.target.closest("[data-mvdisp]"); if(ds){ applyDisplaced(+ds.dataset.mvdisp); return; }
  if(e.target.closest("[data-mvdrop]")){ const prev=mv.prev, r=mv.r; closeMove(); render(); toast(`${TYPES[r[0]].l} jätetty pois tältä viikolta.`,{l:"Peru",fn:()=>restoreEdits(prev)}); return; }
  const tm=e.target.closest("[data-mvtomorrow]"); if(tm){ const k=tm.dataset.mvtomorrow; closeMove(); moveTomorrow(k); return; }
  const sp=e.target.closest("[data-mvsp]"); if(sp){ mv.done=!!($("mvDone")&&$("mvDone").checked); mv.sp=sp.dataset.mvsp; mv.min=Math.max(10,Math.min(600,parseInt(($("mvMin")||{}).value)||mv.min)); renderMove(); return; }
  const d=e.target.closest("[data-mvday]"); if(d){ const j=+d.dataset.mvday; mv.reason=($("mvReason")||{}).value||mv.reason; mv.blocked.has(j)?mv.blocked.delete(j):mv.blocked.add(j); renderMove(); return; }
});
document.addEventListener("input",e=>{ if(e.target.id==="mvMin"&&mv&&mv.mode==="sport"){ mv.min=Math.max(10,Math.min(600,parseInt(e.target.value)||60)); $("mvSpInfo").textContent=sportInfo(mv.i,mv.sp,mv.min); } });
$("mvX").onclick=closeMove; $("mvCancel").onclick=closeMove;
$("mvBack").onclick=()=>{ if(mv&&mv.back){ mv=mv.back; renderMove(); } };
$("mvBg").addEventListener("click",e=>{ if(e.target===$("mvBg")) closeMove(); });
$("mvApply").onclick=()=>{ if(!mv) return;
  if(mv.mode==="sport"){ if(rawAt(mv.i)[0]==="R"){ toast("Kisapäivää ei voi korvata."); return; } applySport(mv.i,mv.sp,Math.max(10,Math.min(600,parseInt($("mvMin").value)||60)),!!($("mvDone")&&$("mvDone").checked)); return; }
  if(mv.mode==="week"&&mv.blocked.size){ const P=planWeek(mv.w,[...mv.blocked]); applyWeekPlan(P,($("mvReason")||{}).value||""); } };

/* Kertaluonteinen siivous (2.12.2026): vanhalla "Huomiselle"-napilla vapaan lepopäivän päälle pinottu treeni muutetaan paikanvaihdoksi,
   jolloin päivällä on yksi kortti eikä "Lepo + Lisäksi: siirretty eiliseltä". Kirjaukset siirtyvät mukana. */
function migrateStacked(){ if((meta.mvMig||0)>=1) return; let n=0;
  for(const k of Object.keys(logs)){ const l=logs[k]; if(!/^\d{4}-\d{2}-\d{2}$/.test(k)||!l||l.status!=="moved") continue;
    const s=idxOfISO(k), t=s+1, dt=isoOfIdx(t); if(t>=BASE.length) continue; const own=logs[dt];
    if(!isFreeRest(rawAt(t))||(own&&own.status&&own.status!=="note")) continue;
    const r=rawAt(s), ml=logs[dt+"~m"];
    edits[dt]={code:r[0],text:r[1],note:"",moved:{from:k}}; edits[k]={code:"L",text:`Siirretty: ${fmt(t)}.`,note:"",movedTo:dt};
    delete logs[k]; if(ml){ logs[dt]={...(own||{}),...ml,type:r[0]}; delete logs[dt+"~m"]; } n++; }
  meta.mvMig=1; persist(); if(n){ BASE=buildBase(); ADAPT=buildAdapt(BASE,logs,adjOff,todayIdx(),FIRST); } }
