/* Paino ja ruoka (käyttäjän päätös 29.11.2026): tavoite laihtua haasteen aikana, Nutsiin mennessä.
   Kaikki henkilötiedot (pituus, paino, tavoite) ovat vain laitteella meta.body:ssa ja käyttäjän omassa pilvivarmuuskopiossa,
   eivät koskaan repossa. Koodi on yleinen.
   Tavoitekäyrä on vaiheistettu (29.11.2026: alku painotettu, Pohja 1,25 = noin 0,7 kg/vk): pudotus painottuu peruskauteen, kovilla jaksoilla vaje pienenee ja kisan alla ylläpito. */
/* 1.12.2026: painopiste aikaisemmaksi (käyttäjä valitsi b): helmi–huhtikuu nopeammin, kesä noin 0,3 kg/vk, jotta vaje ei osu kovimpiin Nuts-viikkoihin. */
const PHASE_LOSS={Pohja:1.25,Rakennus:1,Maratonjakso:0.9,Palautuminen:0.3,Kisaspesifi:0.45,Kevennys:0.1};
const MAX_RATE=0.8;          // kg/vk: tätä nopeampi lasku varoittaa (myös 1 % painosta)
let bodyEdit=false;
function body(){ meta.body=meta.body||{}; meta.body.w=meta.body.w||{}; return meta.body; }
function bodyReady(){ const B=meta.body||{}; return !!(B.h&&B.goal&&B.start&&B.start.kg); }
function weighIns(upTo=Infinity){ const W=(meta.body||{}).w||{}; return Object.keys(W).map(k=>[idxOfISO(k),W[k]]).filter(([i,kg])=>i<=upTo&&kg>0).sort((a,b)=>a[0]-b[0]); }
/* Trendi: viikkopunnituksissa viimeisin punnitus, tiheämmissä viimeisten 4 päivän keskiarvo (vähemmän viivettä kuin 14 pv). */
function trendKg(i){ const ws=weighIns(i); if(!ws.length) return (meta.body&&meta.body.start)?meta.body.start.kg:null; const last=ws[ws.length-1][0];
  const r=ws.filter(([j])=>j>last-4); return r.reduce((s,[,kg])=>s+kg,0)/r.length; } // viikkopunnituksissa viimeisin; tiheämmissä 4 pv keskiarvo
function lossWeight(d){ if(tripOn(d)) return 0; return PHASE_LOSS[PHASE(Math.min(36,Math.max(1,weekOf(d))))]??0; }
/* Suunniteltu paino päivänä i: aloituksesta tavoitteeseen Nutsin päivään, vaiheiden painoilla. */
/* Matkatavoite (käyttäjän toive 1.12.2026: sovellus kiristää). Käyrä tähtää matkan lähtöpäivään enintään PUSH_RATE kg/vk,
   matkalla tasainen, sen jälkeen jatkuu vaiheistettuna kohti päätavoitetta. Turvarajat: EAT_FLOOR ja pitkien päivien ylläpito. */
const PUSH_RATE=1.25, EAT_FLOOR=1400; // 1.12.2026: käyttäjä halusi käyrän 69,0 kg:aan lähdössä (75 → 69 viidessä viikossa); lattia ja ylläpitopäivät pysyvät
function tripAnchor(){ const B=meta.body; if(!bodyReady()||!B.tripGoal) return null; const t=TRIPS[0]; if(!t) return null; const s0=idxOfISO(B.start.date), d=idxOfISO(t.from), e=idxOfISO(t.to);
  if(d<=s0) return null; const kg=Math.max(B.tripGoal, B.start.kg-PUSH_RATE*(d-s0)/7); return {d,e,kg,capped:kg>B.tripGoal+0.05}; }
function curveSeg(from,kFrom,i){ const g=meta.body.goal; if(i<=from) return kFrom; let tot=0, acc=0; for(let d=from+1; d<=NUTS; d++){ const w=lossWeight(d); tot+=w; if(d<=i) acc+=w; }
  return tot? kFrom-(kFrom-g)*Math.min(1,acc/tot) : g; }
function planKg(i){ const B=meta.body; if(!bodyReady()) return null; const s0=idxOfISO(B.start.date), k0=B.start.kg; if(i<=s0) return k0;
  const T=tripAnchor(); if(T&&T.kg<curveSeg(s0,k0,T.d)){ if(i<=T.d) return k0-(k0-T.kg)*(i-s0)/(T.d-s0); if(i<=T.e) return T.kg; return curveSeg(T.e,T.kg,i); }
  return curveSeg(s0,k0,i); }
const pushOn=i=>{ const T=tripAnchor(); return !!(T&&i<T.d); };
function planRate(i){ const B=meta.body; if(!bodyReady()) return 0; const p0=planKg(i), p1=planKg(i+7); return Math.max(0,p0-p1); }
function bmi(kg){ const h=(meta.body||{}).h; return h&&kg?kg/((h/100)**2):null; }
/* Toteutunut laskuvauhti kg/vk viimeisten noin 3 viikon punnituksista. */
/* Ensimmäinen punnitus aloitusviikolla (0–6 pv lähtöpäivästä, ei aiempia punnituksia) asettaa lähtöpainon ja -päivän (päätös 7.12.2026: punnitus ti 8.12.). */
function isFirstWeigh(B,iso){ const s0=idxOfISO(B.start.date), i=idxOfISO(iso); return i>=s0&&i<=s0+6&&!Object.keys(B.w||{}).some(d=>d!==iso&&d>=B.start.date&&d<iso); }
function actualRate(i){ const ws=weighIns(i).filter(([j])=>j>i-22); if(ws.length<2) return null; const [a,ka]=ws[0], [b,kb]=ws[ws.length-1]; if(b-a<10) return null; return (ka-kb)/((b-a)/7); }

/* Päivätyyppi ruokaa varten: pitkä tai kova = ei vajetta, treeni = pieni vaje, kevyt/lepo = täysi vaje. */
function dayType(i){ const ss=sessionsOn(BASE,logs,ADAPT,i).filter(s=>s.code!=="L"); let mins=0, hard=false, train=false;
  for(const s of ss){ const m=planMin(s.code,s.text); mins+=m; if(["P","X","R"].includes(s.code)||m>=75||(RUN.has(s.code)&&hasIntensity(s.text))) hard=true; if(!LIGHT.has(s.code)) train=true; }
  return {kind:hard?"pitka":train?"treeni":"kevyt", mins, ss}; }
const KCALMIN={run:0.13, walk:0.06, other:0.1}; // kcal / kg / min, karkea
function trainKcal(dt,kg){ let k=0; for(const s of dt.ss){ const m=planMin(s.code,s.text); k+=m*kg*(RUN.has(s.code)||["P","X","R","YM"].includes(s.code)?KCALMIN.run:LIGHT.has(s.code)?KCALMIN.walk:KCALMIN.other); } return k; }
/* Energia-arvio: Mifflin–St Jeor × 1,45 (8000–10 000 askelta päivässä, varovainen arvio) + treenit. Vaje päivätyypin ja vaiheen mukaan. */
function energyFor(i){ const B=meta.body||{}, kg=trendKg(i), age=(meta.hr&&meta.hr.age)||B.age||null; if(!B.h||!kg||!age) return null;
  const bmr=10*kg+6.25*B.h-5*age+(B.sex==="m"?5:-161), dt=dayType(i), keep=Math.round((bmr*1.45+trainKcal(dt,kg))/50)*50;
  const rate=planRate(i), atGoal=kg<=B.goal+0.3; const push=pushOn(i), full=atGoal?0:Math.min(push?1000:750,keep*(push?0.35:0.25),rate*7700/7);
  const trip=tripOn(i), def=trip||dt.kind==="pitka"?0:dt.kind==="treeni"?full*0.6:full;
  const eat=Math.max(EAT_FLOOR,Math.round((keep-def)/50)*50);
  return {keep, eat, def:Math.round(keep-eat>0?keep-eat:0), push, kind:dt.kind, protein:inSprint(i)?Math.max(SPRINT.protein,Math.round(kg*1.6/5)*5):Math.round(kg*1.6/5)*5, atGoal, trip}; }
const PLATE={
  kevyt:["Kevyt päivä tai lepo","Puolet lautasesta kasviksia, neljännes proteiinia, neljännes täysjyvää tai perunaa. Tänään vaje on suurin: jätä herkut pois, älä ateriat."],
  treeni:["Treenipäivä","Kolmannes kasviksia, kolmannes proteiinia, kolmannes hiilihydraattia. Syö tunnin sisällä treenistä: proteiinia ja hiilihydraattia, esim. rahka ja banaani tai voileipä ja maito."],
  pitka:["Pitkä tai kova treeni","Ei vajetta tänään. Aamupala 2–3 h ennen. Yli 75 min lenkillä 30–60 g hiilihydraattia tunnissa, ja heti perään palautusateria. Tankkaus on myös vatsan harjoittelua Nutsia varten."]};
/* Ateriarytmi (päätös 1.12.2026): aamupala ke, la, su (dow 2, 5, 6); muina päivinä ensimmäinen ateria klo 11. Pitkän lenkin aamuna aina aamupala. */
const BREAKFAST_DOW=[2,5,6];
function mealPlan(i,E){ const dt=dayType(i), bf=BREAKFAST_DOW.includes(dow(i)), long=dt.ss.some(s=>["P","R"].includes(s.code)||planMin(s.code,s.text)>=75), prot=E?E.protein:120;
  if(bf||long) return `🕘 Aamupala klo 9 (noin ${Math.round(prot/4/5)*5} g proteiinia), lounas klo 12–13, välipala klo 15–16, päivällinen klo 18–19.${!bf&&long?" Pitkän lenkin aamu: syö 2–3 h ennen lenkkiä.":""}`;
  return `🕚 Ei aamupalaa tänään: ensimmäinen ateria klo 11 (noin ${Math.round(prot/3/5)*5} g proteiinia), välipala klo 15, päivällinen klo 18–19, iltapala tarvittaessa. Kahvi aamulla käy.`; }
const IRON_TIP="Rautaa: punainen liha 2–3 kertaa viikossa, kala, kananmuna, palkokasvit ja täysjyvä. C-vitamiini (marjat, paprika) samalla aterialla auttaa imeytymistä, kahvi ja tee vasta tunnin päästä.";

function bodyCardHTML(ti){ const B=meta.body||{};
  if(!bodyReady()||bodyEdit) return `<div class="weekhead"><h2>Paino ja ruoka</h2></div>
    <p class="tip">Aseta lähtötiedot kerran. Ne tallentuvat vain tälle laitteelle ja omaan pilvivarmuuskopioosi.</p>
    <div class="bform"><div class="field"><label for="bdH">Pituus <small>cm</small></label><input id="bdH" inputmode="decimal" value="${B.h??""}"></div>
    <div class="field"><label for="bdK">Paino nyt <small>kg, aamulla ennen syömistä</small></label><input id="bdK" inputmode="decimal" value="${B.start?B.start.kg:""}"></div>
    <div class="field"><label for="bdG">Tavoitepaino <small>kg, Nutsiin mennessä</small></label><input id="bdG" inputmode="decimal" value="${B.goal??""}"></div>
    <div class="field"><label for="bdT">Tavoite matkalle <small>kg, valinnainen (${(TRIPS[0]||{}).name||"matka"} ${TRIPS[0]?fmt(idxOfISO(TRIPS[0].from)):""})</small></label><input id="bdT" inputmode="decimal" value="${B.tripGoal??""}"></div>
    <div class="field"><label for="bdA">Ikä <small>energia-arviota varten</small></label><input id="bdA" inputmode="numeric" value="${(meta.hr&&meta.hr.age)||B.age||""}"></div>
    <div class="row"><button class="btn primary small" data-bdsave>Tallenna</button>${bodyReady()?`<button class="btn ghost small" data-bdcancel>Peruuta</button>`:""}</div></div>`;
  const kg=trendKg(ti), pk=planKg(ti), diff=kg-pk, ws=weighIns(ti), last=ws.length?ws[ws.length-1]:null;
  const stt=Math.abs(diff)<=0.7?["ok","Käyrällä"]:diff>0?["warn",`${n1(diff)} kg jäljessä käyrästä`]:["ok",`${n1(-diff)} kg edellä käyrää`];
  const prog=Math.max(0,Math.min(100,(B.start.kg-kg)/(B.start.kg-B.goal)*100));
  const needW=!B.w[isoOfIdx(ti)]&&(!last||ti-last[0]>=7||dow(ti)===0);
  const E=energyFor(ti), P=PLATE[(E&&E.kind)||dayType(ti).kind];
  return `<div class="weekhead"><h2>Paino ja ruoka</h2><button class="link" data-bdedit>Muokkaa</button></div>
    <div class="kmbar bd"><div class="lbl"><span><b class="num">${n1(kg)} kg</b> → ${n1(B.goal)} kg</span><span class="pill st-${stt[0]}">${stt[1]}</span></div><div class="track"><div class="fill" style="width:${prog}%"></div></div>
    <p class="tip">Käyrä nyt ${n1(pk)} kg · BMI ${n1(bmi(kg))}${(()=>{ const t=TRIPS.find(t=>idxOfISO(t.from)>ti); if(!t) return ""; const d=idxOfISO(t.from); return ` · 🌴 ${t.name} ${fmt(d)}: ${B.tripGoal?`tavoite ${n1(B.tripGoal)} kg, käyrä ${n1(planKg(d))} kg`:`${n1(planKg(d))} kg`}, ${d-ti} pv`; })()}</p></div>
    ${needW?`<div class="row bdw"><label for="bdW">⚖️ Punnitus${dow(ti)===0?" (maanantai)":""}</label><input id="bdW" inputmode="decimal" placeholder="kg"><button class="btn small primary" data-bdweigh>Tallenna</button></div>`:""}
    <h3 class="bdh">${E&&E.trip?`Matkalla: ${E.trip.name}`:P[0]}${E?` · noin ${E.eat.toLocaleString("fi-FI")} kcal`:""}</h3>
    <p class="tip">${E?`Proteiini ${E.protein} g · `:""}vettä ${n1(waterL(ti))} l${E&&E.trip?"":` · ${mealShort(ti)}`}</p>
    <details class="fold bdmore"><summary>Ruokaohje</summary>
      <p class="tip">${E&&E.trip?"Ei vajetta matkalla: syö ylläpidon verran, paljon proteiinia, hedelmiä ja vettä. Liiku ja nauti. Paino saa pysyä paikallaan.":P[1]}</p>
      ${E&&E.trip?"":`<p class="tip">${mealPlan(ti,E)}</p>`}
      ${E?`<p class="tip">Ylläpito tänään noin ${E.keep.toLocaleString("fi-FI")} kcal${E.def?`, vaje ${E.def} kcal`:", ei vajetta"}. Tällä jaksolla noin ${n1(planRate(ti))} kg/vk. Arvio on karkea: seuraa trendiä, älä yksittäistä päivää.</p>`:`<p class="tip">Lisää ikä (Muokkaa), niin saat päivän energia-arvion.</p>`}
      <p class="tip">💧 ${waterTip(ti)}</p>
      <p class="tip">${IRON_TIP}</p>
    </details>`; }
/* Lyhyt ateriarytmi korttiin: aamupalapäivä tai ensimmäinen ateria klo 11. */
function mealShort(i){ return /Aamupala klo 9/.test(mealPlan(i,null))?"aamupala klo 9":"1. ateria klo 11"; }
/* Vesi: noin 33 ml/kg + 0,6 l jokaista treenituntia kohti. */
function waterL(i){ const kg=trendKg(i)||70, mins=dayType(i).mins; return Math.round((kg*0.033+mins/60*0.6)*10)/10; }
function waterTip(i){ const mins=dayType(i).mins; return `Vettä tänään noin ${n1(waterL(i))} l${mins?` (sisältää noin ${n1(Math.round(mins/60*0.6*10)/10)} l treenin takia)`:""}. Lasi vettä ennen jokaista ateriaa auttaa myös kylläisyyteen. Virtsan väri vaalean keltainen = riittää.`; }
function renderBodyCard(ti){ const el=$("bodyCard"); if(!el) return; el.hidden=ti<FIRST-1||ti>NUTS+14; if(el.hidden) return; el.innerHTML=bodyCardHTML(ti); }

function weightWarnings(ti){ if(!bodyReady()) return []; const out=[], r=actualRate(ti), kg=trendKg(ti), B=meta.body;
  if(r!=null&&r>(pushOn(ti)?Math.max(1.2,kg*0.015):Math.max(MAX_RATE,kg*0.01))) out.push({level:"warn",title:"Paino laskee liian nopeasti",detail:`Noin ${n1(r)} kg viikossa. Syö treenipäivinä enemmän: liian suuri vaje heikentää palautumista, vastustuskykyä ja raudan riittävyyttä.`});
  if(meta.sick&&!meta.sick.to) out.push({level:"info",title:"Sairaana ei vajetta",detail:"Syö ylläpidon verran, kunnes olet terve. Paino ehtii myöhemmin."});
  const ws=weighIns(ti); if(ws.length>=3&&ti-ws[0][0]>=28){ const pk=planKg(ti); if(kg-pk>1.5&&!["Kisaspesifi","Kevennys"].includes(PHASE(weekOf(ti)))) out.push({level:"info",title:"Paino jää käyrästä",detail:`Trendi ${n1(kg)} kg, käyrä ${n1(pk)} kg. Vähennä kevyinä päivinä noin 150 kcal (esim. yksi välipala tai herkku) ja pidä 8000 askelta. Älä kiristä treenipäivinä.`}); }
  { const T=tripAnchor(); if(T&&ti<T.d&&dow(ti)===0){ const t=TRIPS[0]; out.push({level:"info",title:`${t.name}-tavoite ${n1(B.tripGoal)} kg`,detail:T.capped?`Käyrä on kiristetty enimmäisvauhtiin ${String(PUSH_RATE).replace(".",",")} kg/vk: lähdössä ${n1(T.kg)} kg. Loppu ${n1(B.tripGoal)} kg:aan voi tulla nesteen lähdöstä. Kevyinä päivinä syödään vähintään ${EAT_FLOOR} kcal, pitkien lenkkien päivinä ylläpito.`:`Käyrä tähtää ${n1(B.tripGoal)} kg:aan lähtöpäivänä.`}); } }
  if(["Kisaspesifi","Kevennys"].includes(PHASE(weekOf(ti)))&&kg>B.goal+0.3&&dow(ti)===0) out.push({level:"info",title:"Kisajakso: palautuminen ensin",detail:"Nyt vaje on pieni. Jos tavoitepaino ei täyty Nutsiin mennessä, jatka pudotusta kisan jälkeen."});
  return out; }

/* Analyysi → Vointi: punnitukset ja käyrä. */
function weightHTML(ti){ if(!bodyReady()) return `<p class="tip">Aseta lähtötiedot Tänään-näkymän Paino ja ruoka -kortissa.</p>`;
  const B=meta.body, ws=weighIns(), s0=idxOfISO(B.start.date), end=NUTS, W=320, H=120, pad=18;
  const all=ws.map(x=>x[1]).concat([B.start.kg,B.goal]), lo=Math.floor(Math.min(...all)-1), hi=Math.ceil(Math.max(...all)+1);
  const x=i=>pad+(i-s0)/(end-s0)*(W-2*pad), y=kg=>pad+(hi-kg)/(hi-lo)*(H-2*pad);
  let path=""; for(let d=s0; d<=end; d+=7) path+=`${path?"L":"M"}${x(d).toFixed(1)},${y(planKg(d)).toFixed(1)}`; path+=`L${x(end).toFixed(1)},${y(B.goal).toFixed(1)}`;
  const dots=ws.filter(([i])=>i>=s0).map(([i,kg])=>`<circle cx="${x(i).toFixed(1)}" cy="${y(kg).toFixed(1)}" r="3" fill="var(--accent)"><title>${fmt(i)} ${n1(kg)} kg</title></circle>`).join("");
  const r=actualRate(ti);
  return `<svg viewBox="0 0 ${W} ${H}" class="wchart" role="img" aria-label="Painon käyrä ja punnitukset"><path d="${path}" fill="none" stroke="var(--muted)" stroke-width="1.5" stroke-dasharray="4 3"/>${dots}
    <line x1="${x(Math.min(end,Math.max(s0,ti)))}" x2="${x(Math.min(end,Math.max(s0,ti)))}" y1="${pad}" y2="${H-pad}" stroke="var(--line)"/><text x="${pad}" y="${H-4}" font-size="10" fill="var(--muted)">${fmt(s0)}</text><text x="${W-pad}" y="${H-4}" font-size="10" text-anchor="end" fill="var(--muted)">Nuts ${n1(B.goal)} kg</text></svg>
    <p class="tip">Katkoviiva on suunnitelma: peruskaudella pudotus on nopein, kovilla jaksoilla hitaampi. ${r!=null?`Toteutunut vauhti noin ${n1(r)} kg/vk.`:""}</p>
    <ul class="blist">${ws.slice(-6).reverse().map(([i,kg])=>`<li><span>${fmt(i)}</span><span class="bv num">${n1(kg)} kg</span></li>`).join("")}</ul>`; }

document.addEventListener("click",e=>{
  if(e.target.closest("[data-bdedit]")){ bodyEdit=true; renderBodyCard(todayIdx()); return; }
  if(e.target.closest("[data-bdcancel]")){ bodyEdit=false; renderBodyCard(todayIdx()); return; }
  const num=id=>{ const v=parseFloat(($(id).value||"").replace(",",".")); return v>0?v:null; };
  if(e.target.closest("[data-bdsave]")){ const h=num("bdH"), k=num("bdK"), g=num("bdG"), a=num("bdA"), tg=num("bdT");
    if(!h||h<120||h>220||!k||k<35||k>200||!g||g<35||g>=k){ toast("Tarkista pituus, paino ja tavoite (tavoite pienempi kuin paino)."); return; }
    const B=body(), ti=todayIdx(), iso=isoOfIdx(Math.max(FIRST,ti)); B.h=h; B.goal=g; if(tg&&tg>g&&tg<k) B.tripGoal=tg; else delete B.tripGoal; if(a){ B.age=Math.round(a); meta.hr=meta.hr||{}; if(!meta.hr.age) meta.hr.age=B.age; }
    if(!B.start||B.start.kg!==k){ B.start={date:iso,kg:k}; B.w[iso]=k; }
    bodyEdit=false; persist(); render(); toast("Lähtötiedot tallennettu."); return; }
  if(e.target.closest("[data-bdweigh]")){ const k=num("bdW"); if(!k||k<35||k>200){ toast("Anna paino kiloina, esim. 74,6."); return; }
    const B=body(), iso=isoOfIdx(todayIdx()); B.w[iso]=Math.round(k*10)/10; if(B.start&&isFirstWeigh(B,iso)){ B.start.date=iso; B.start.kg=B.w[iso]; } /* aloitusviikon ensimmäinen punnitus on lähtöpaino */ persist(); render(); toast(`Punnitus ${n1(k)} kg tallennettu.`); return; }
});
