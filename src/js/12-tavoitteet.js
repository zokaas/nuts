/* Treenin tavoitteet (päätös 7.12.2026, käyttäjä: "Jokaiseen treeniin tavoitteet").
   Jokaiselle treenille 2–3 mitattavaa tavoitetta, jotka johdetaan päivän tekstistä: mitä tehdään, millä teholla ja milloin onnistui. */
function goalHR(code,text){ const Z=typeof zones==="function"?zones():null; const zi=typeof zoneFor==="function"?zoneFor(code,text):null;
  if(!Z||zi==null||!Z[zi]) return ""; return ` (syke alle ${Z[zi].b})`; }
function goalMin(text){ const q=parseQty(text||""); return q&&q.unit==="min"?Math.round(q.v):q&&q.unit==="h"?Math.round(q.v*60):null; }
function sessionGoals(code,text,prog){ text=text||""; const g=[]; const hr=goalHR(code,text); const m=goalMin(text);
  const wr=text.match(/(\d+)\s*min juoksu\s*\+\s*(\d+)\s*min kävely,?\s*toista\s*(\d+)\s*×/i);
  const cont=text.match(/(\d+)\s*min yhtäjaksoista/i);
  const run=()=>{ if(wr) g.push(`Juokse ${wr[3]} × ${wr[1]} min ilman pysähtymistä, kävelytauot ${wr[2]} min`);
      else if(cont) g.push(`${cont[1]} min juoksua ilman kävelytaukoja`);
      else if(m) g.push(`${m} min liikettä, kevyt juoksu koko ajan`);
      if(hasIntensity(text)&&code!=="X") g.push("Vedot tasaisesti: viimeinen yhtä nopea kuin ensimmäinen");
      else g.push(`Puhetahti koko ajan${hr}: hidasta tai kävele, jos puhe katkeaa`); };
  switch(code){
    case "J": case "JL": run(); if(!prog) g.push("Lopeta olo hyvänä: jaksaisit vielä 10 min"); break;
    case "P": if(wr) g.push(`Juokse ${wr[3]} × ${wr[1]} min ilman pysähtymistä${hr}`); else g.push(`${m?`${m} min `:""}jaloilla rauhallisesti${hr}, ylämäet kävellen`); g.push("Viimeiset 10 min yhtä rauhallisesti kuin alku");
      g.push(m&&m>=75?"Juo matkalla ja tankkaa 30–60 g hiilihydraattia tunnissa":"Palautusateria tunnin sisällä"); break;
    case "X": g.push(cont?`${cont[1]} min yhtäjaksoisesti tasaisella vauhdilla`:"Testimatka tasaisella vauhdilla");
      g.push("Kirjaa km ja keskisyke: seuraava testi verrataan tähän"); g.push("Ei loppukiriä: tasainen vauhti alusta loppuun"); break;
    case "T": case "TL": g.push("Koko tunti mukana omalla tasolla"); g.push("Hypyt matalina ja pehmeästi, ei kipua jalkoihin"); break;
    case "KA": case "SK": g.push(`${m?`${m} min `:""}kävelyä yhtäjaksoisesti`); g.push("Askeleet kohti 10 000:ta"); break;
    case "SA": g.push(`${m?`${m} min `:""}kävely ennen lihaskuntoa`); break;
    case "YM": g.push(`${m?`${m} min `:""}ylämäkeä kävellen${hr}`); g.push("Ei juoksua: pitkät, reippaat askeleet"); break;
    case "PT": g.push("Aikaa jaloilla: tasainen tahti koko matkan"); g.push("Ylämäet reippaasti, syö ja juo tunnin välein"); break;
    case "S": case "SH": case "SL": case "PY": case "HI": g.push(`${m?`${m} min `:""}kevyellä vastuksella${hr}`); g.push("Jalat palautuvat: ei kovia osuuksia"); break;
    case "K": g.push("Kaikki kierrokset hyvällä tekniikalla"); break;
    case "UI": g.push(`${m?`${m} min `:""}uintia rauhallisesti`); break;
    case "RF": case "JO": case "LH": g.push("Liikkuvuus ja hengitys: ei kipua"); break;
    case "V": case "MU": case "PA": g.push(`${m?`${m} min`:"Vähintään 30 min"} liikettä`); break;
  }
  if(prog&&typeof STRENGTH!=="undefined"&&STRENGTH[prog]){ const P=STRENGTH[prog]; g.push(`Lihaskunto ${prog}: kaikki ${P.ex?P.ex.length:""} liikettä, joka sarjassa 1–2 toistoa varalla`.replace("kaikki  liikettä","kaikki liikkeet")); }
  return g.slice(0,4); }
function goalHTML(code,text,prog){ if(code==="L"||code==="R") return ""; const g=sessionGoals(code,text,prog); if(!g.length) return "";
  return `<div class="goal"><b>🎯 Tavoite</b><ul>${g.map(x=>`<li>${esc(x)}</li>`).join("")}</ul></div>`; }
