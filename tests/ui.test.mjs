// Käyttöliittymätestit oikealla selaimella (Playwright, puhelimen kokoinen näkymä).
// Aja: python3 build.py && node --test tests/
// Paikallisesti voi käyttää asennettua Chromea: CHROME=/usr/bin/google-chrome node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
// require löytää myös globaalisti asennetun Playwrightin (NODE_PATH); CI asentaa sen package.jsonin kautta
const { chromium } = createRequire(import.meta.url)("playwright");

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png" };

let server, base, browser;
test.before(async () => {
  server = http.createServer((req, res) => {
    const p = path.join(ROOT, decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/^\/$/, "/index.html"));
    if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": TYPES[path.extname(p)] || "application/octet-stream" }); fs.createReadStream(p).pipe(res);
  });
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME, args: ["--no-sandbox"] } : {});
});
test.after(async () => { await browser?.close(); server?.close(); });

/** Avaa sovelluksen annettuna päivänä annetulla tallennetulla datalla. Palauttaa sivun ja virhelistan. */
async function open({ date = "2026-12-07T08:00:00", hash = "tanaan", logs = {}, meta = { hr: { age: 35 } }, scheme = "light", version } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme: scheme, serviceWorkers: "block" });
  await ctx.addInitScript(([l, m]) => { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.clear(); localStorage.setItem("pallas.logs.v1", l); localStorage.setItem("pallas.meta.v1", m); } }, [JSON.stringify(logs), JSON.stringify(meta)]);
  // Ulkoiset palvelut (sää, fontit, Strava) eivät kuulu testiin
  await ctx.route(/^https:\/\//, r => r.fulfill({ status: 200, contentType: "application/json", body: "[]", headers: { "Access-Control-Allow-Origin": "*" } }));
  if (version) await ctx.route(/version\.json/, r => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(version) }));
  const page = await ctx.newPage(); const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.clock.setFixedTime(new Date(date));
  await page.goto(`${base}/index.html#${hash}`); await page.waitForTimeout(400);
  return { page, errors, ctx };
}
const meta = page => page.evaluate(() => JSON.parse(localStorage.getItem("pallas.meta.v1")));
const logs = page => page.evaluate(() => JSON.parse(localStorage.getItem("pallas.logs.v1") || "{}"));

test("kaikki näkymät aukeavat ilman virheitä, vaalea ja tumma", async () => {
  for (const scheme of ["light", "dark"]) {
    const { page, errors, ctx } = await open({ scheme });
    for (const r of ["tanaan", "kalenteri", "historia", "analyysi", "opas", "merkit", "asetukset", "ohje"]) {
      await page.evaluate(h => { location.hash = h; }, r); await page.waitForTimeout(150);
      assert.equal(await page.evaluate(() => document.body.dataset.route), r);
    }
    assert.deepEqual(errors, [], `${scheme}: ${errors.join(" | ")}`); await ctx.close();
  }
});

test("haaste alkaa ma 7.12.: aiemmat päivät piilossa ja aiemmat kirjaukset tyhjennetty (tehtävät säilyvät)", async () => {
  const old = { hr: { age: 35 }, habMig: 5, hab: { "2026-11-19": { hera: 1, veri1: 1 }, "2026-11-20": { dvit: 1 } },
    habits: [{ id: "hera", ic: "🌅", name: "Verenkierron herättely 5 min", when: "aamu", sched: [{ from: "2026-11-19", days: "all" }] },
             { id: "veri1", ic: "🩸", name: "Verikoe", task: true, when: "päivä", sched: [{ from: "2026-11-19", to: "2026-12-31" }] }] };
  const { page, errors, ctx } = await open({ date: "2026-11-22T10:00:00", meta: old, logs: { "2026-11-19": { status: "done", km: 4 }, "2026-11-23": { status: "note", flags: [] } } });
  assert.match(await page.textContent("#today"), /Ohjelma alkaa huomenna/);
  const days = await page.$$eval(".strip .sd .dn", els => els.map(e => e.textContent.trim()).filter(Boolean));
  assert.ok(!["17", "18", "19", "20", "21", "22"].some(d => days.includes(d)), days.join(","));
  const m = await meta(page), l = await logs(page);
  assert.deepEqual(m.hab, { "2026-11-19": { veri1: 1 } }); assert.equal(l["2026-11-19"], undefined); assert.equal(l["2026-11-23"], undefined, "viikon 0 kirjaukset tyhjennetty");
  assert.equal(m.habits.find(h => h.id === "hera").sched[0].from, "2026-12-07"); assert.ok(m.habits.some(h => h.id === "kasvot"));
  await page.evaluate(() => { location.hash = "kalenteri"; }); await page.waitForTimeout(200);
  assert.match(await page.textContent("#calBody"), /Vk 1\s*7\.12\.–13\.12\./); assert.match(await page.textContent("#calBody"), /Vk 2\s*14\.12\./); assert.doesNotMatch(await page.textContent("#calBody"), /Vk 0\b/);
  await ctx.close();
  const b = await open();
  assert.match(await b.page.textContent("#today"), /ensimmäinen treeni/i); assert.match(await b.page.textContent("#habits"), /Kasvot illalla/);
  assert.ok(await b.page.isHidden("#summary"));
  assert.deepEqual([...errors, ...b.errors], []); await b.ctx.close();
});

test("tarkistuspiste 1 (30 min yhtäjaksoista) on ti 15.12.", async () => {
  const { page, ctx } = await open({ hash: "kalenteri" });
  const plan = await page.evaluate(() => JSON.parse(document.getElementById("plan").textContent));
  assert.equal(plan[28][0], "X"); assert.match(plan[28][2], /Tarkistuspiste 1/);
  assert.equal(await page.evaluate(() => CPS.find(c => c.id === "c30").by), 28);
  await ctx.close();
});

test("sairastila: Vointi → Sairas käynnistää, Peru ja Olen terve samana päivänä perivät", async () => {
  const { page, errors, ctx } = await open();
  const markSick = async () => {
    await page.click("[data-mode=vointi]"); await page.click("[data-flag=sick]"); await page.click("#edSave"); await page.waitForTimeout(200);
  };
  await markSick();
  assert.ok(!(await page.isHidden("#sickCard"))); assert.equal((await meta(page)).sick.from, "2026-12-07");
  await page.click("#toast .tbtn"); await page.waitForTimeout(150);
  assert.equal((await meta(page)).sick, null); assert.equal((await logs(page))["2026-12-07"], undefined);
  await markSick(); await page.click("[data-sickoff]"); await page.waitForTimeout(150);
  assert.equal((await meta(page)).sick, null); assert.ok(await page.isHidden("#sickCard"));
  assert.deepEqual(errors, []); await ctx.close();
});

test("sairastila jatkuu itsestään seuraaville päiville ja paluu alkaa terveeksi merkitsemisestä", async () => {
  const { page, ctx } = await open({ meta: { hr: { age: 35 }, sick: { from: "2026-12-08", kind: "fever", auto: [] } }, date: "2026-12-10T08:00:00" });
  const l = await logs(page);
  for (const d of ["2026-12-08", "2026-12-09", "2026-12-10"]) assert.ok(l[d]?.flags.includes("fever"), d);
  await page.click("[data-sickoff]"); await page.waitForTimeout(150);
  const m = await meta(page); assert.equal(m.sick.to, "2026-12-09"); assert.equal(m.sick.rec, 7);
  assert.ok(!(await logs(page))["2026-12-10"]?.flags?.includes("sick"));
  await ctx.close();
});

test("teemat: marraskuussa vuodenaika = Kaamos, valinta tallentuu", async () => {
  const { page, ctx } = await open({ hash: "asetukset" });
  assert.equal(await page.evaluate(() => document.documentElement.dataset.pal), "kaamos");
  await page.click("[data-pal-pick=ruska]"); await page.click("[data-mode-pick=dark]");
  assert.equal(await page.evaluate(() => document.documentElement.dataset.pal), "ruska");
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "dark");
  const m = await meta(page); assert.equal(m.pal, "ruska"); assert.equal(m.mode, "dark");
  await ctx.close();
});

test("tavat: aamutavat näkyvät ja kuittaus tallentuu", async () => {
  const { page, ctx } = await open();
  const btn = page.locator('#habits [data-hab="hera"]').first();
  await btn.click(); await page.waitForTimeout(100);
  assert.equal((await meta(page)).hab["2026-12-07"].hera, 1);
  await ctx.close();
});

test("kuukausikatsaus näkyy kuun alussa ja piiloutuu; ei katsausta alle viikon ohjelmakuukaudesta", async () => {
  const m0 = await open({ date: "2026-12-02T09:00:00", logs: { "2026-11-30": { status: "done", km: 3, min: 32 } } });
  assert.ok(await m0.page.isHidden("#monthCard")); await m0.ctx.close();
  const { page, ctx } = await open({ date: "2027-01-02T09:00:00", logs: { "2026-12-08": { status: "done", km: 3, min: 32 } } });
  assert.match(await page.textContent("#monthCard"), /Joulukuu takana/);
  await page.click("[data-monseen]"); assert.ok(await page.isHidden("#monthCard"));
  await ctx.close();
});

test("päivitysilmoitus: uusi versio näyttää palkin, sama versio ei", async () => {
  const cur = JSON.parse(fs.readFileSync(path.join(ROOT, "version.json"), "utf8"));
  const a = await open({ version: cur }); await a.page.waitForTimeout(3300);
  assert.ok(await a.page.isHidden("#updBar")); await a.ctx.close();
  const b = await open({ version: { hash: "uusi1234", built: "2026-12-01T10:00:00Z" } }); await b.page.waitForTimeout(3300);
  assert.ok(!(await b.page.isHidden("#updBar"))); await b.ctx.close();
});

test("Nuts-tavoite 9 h näkyy kisasuunnitelmassa ja ultrajakso sisältää kynnys- ja mäkitreenit", async () => {
  const { page, errors, ctx } = await open({ hash: "opas" });
  assert.match(await page.textContent("#raceN"), /Tavoite:\s*alle 9 h 00 min \(keskivauhti alle 8:11\/km\), naisten top 30/);
  const plan = await page.evaluate(() => JSON.parse(document.getElementById("plan").textContent));
  const block = plan.slice(161, 248).map(r => r[1]).join(" ");
  assert.ok((block.match(/kynnysvauhtia/g) || []).length >= 4);
  assert.match(plan[206][1], /KISASIMULAATIO.*klo 15/); assert.equal(plan[208][0], "L");
  assert.ok((block.match(/ylämäkeen juosten/g) || []).length >= 3);
  assert.match(plan[221][1], /alle 3:25/);
  assert.deepEqual(errors, []); await ctx.close();
});

test("hiustenpesu vk 5→: maanantai ketokonatsoli, perjantai methi + mieto, vanha paikkamerkki korvautuu", async () => {
  const old = { hr: { age: 35 }, habMig: 4, habits: [{ id: "pesu", ic: "🧴", name: "Hiustenpesu", when: "päivä", week: 2, sched: [
    { from: "2026-11-19", to: "2026-12-13", days: { 0: { n: "x" } } }, { from: "2026-12-14", label: "Ylläpito (vk 5→)", days: { 0: { n: "Pesupäivä" }, 4: { n: "Pesupäivä" } }, todo: true }] }] };
  const { page, errors, ctx } = await open({ date: "2026-12-18T08:00:00", meta: old });
  const m = await meta(page); const sc = m.habits.find(h => h.id === "pesu").sched[1];
  assert.equal(m.habMig, 20); assert.ok(!sc.todo); assert.match(sc.days[4].n, /methi.*mieto/); assert.match(sc.days[0].n, /ketokonatsoli/);
  assert.match(await page.textContent("#habits"), /methi/);
  assert.deepEqual(errors, []); await ctx.close();
});

test("Muu liikunta -meno: laji korvaa juoksun, juoksu siirtyy ehdotettuun päivään ilman lihaskuntoa", async () => {
  const { page, errors, ctx } = await open();
  await page.evaluate(() => openEvent(30));
  await page.fill("#evName", "Firman beachvolley"); await page.click("[data-evk=sport]"); await page.click("[data-evsp=PA]"); await page.fill("#evMin", "90");
  assert.match(await page.textContent("#evInfo"), /Juoksu siirtyy.*Lihaskunto hoituu lajilla/);
  await page.click("#evSave"); await page.waitForTimeout(200);
  assert.match(await page.textContent("#mvTitle"), /Minne juoksu/);
  const to = +(await page.getAttribute("#mvBody [data-mvdisp]", "data-mvdisp")); assert.notEqual(to, 31, "ei lajin jälkeiselle päivälle ensimmäisenä");
  await page.click("#mvBody [data-mvdisp]"); await page.waitForTimeout(200);
  const r = await page.evaluate((to) => [rawAt(to), rawAt(30)], to);
  assert.equal(r[1][0], "PA"); assert.match(r[1][1], /90 min.*akillesjänne/);
  assert.equal(r[0][0], "J"); assert.doesNotMatch(r[0][1], /lihaskunto A/); assert.match(r[0][1], /Lihaskunto hoitui/);
  assert.deepEqual(errors, []); await ctx.close();
});

test("lajivalikoissa Reformer ja HIIT / Tribe; Reformer hoitaa lihaskunnon", async () => {
  const { page, errors, ctx } = await open();
  await page.evaluate(() => openEvent(30)); await page.click("[data-evk=sport]");
  const labels = await page.$$eval("#evSports button", bs => bs.map(b => b.textContent.replace(/\s+/g, " ").trim()));
  assert.ok(labels.some(l => /Reformer/.test(l)) && labels.some(l => /HIIT \/\s*Tribe/.test(l)), labels.join(" | "));
  await page.fill("#evName", "Reformer"); await page.click("[data-evsp=RF]");
  assert.match(await page.textContent("#evInfo"), /Lihaskunto hoituu lajilla/);
  assert.deepEqual(errors, []); await ctx.close();
});

test("keston säännöt: lihaskunto ≥30 min, iskukuorma ≥45 min, peruskaudella kestävyyslaji korvaa kevyen lenkin", async () => {
  const { page, errors, ctx } = await open();
  // 1) lyhyt beachvolley ei hoida lihaskuntoa eikä kuormita seuraavaa päivää
  await page.evaluate(() => openEvent(30));
  await page.fill("#evName", "Volley"); await page.click("[data-evk=sport]"); await page.click("[data-evsp=PA]"); await page.fill("#evMin", "25");
  let info = await page.textContent("#evInfo");
  assert.match(info, /Juoksu \+ lihaskunto siirtyy.*ei hoidu alle 30 min/); assert.doesNotMatch(info, /ei mieluiten juoksua/);
  // 2) pitkä HIIT kuormittaa seuraavaa päivää, lyhyt ei
  await page.click("[data-evsp=T]"); await page.fill("#evMin", "60");
  assert.match(await page.textContent("#evInfo"), /ei mieluiten juoksua/);
  await page.fill("#evMin", "30"); assert.doesNotMatch(await page.textContent("#evInfo"), /ei mieluiten juoksua/);
  await page.click("#evCancel");
  // 3) uinti korvaa kevyen 30 min lenkin (kerroin 1,15 → 35 min)
  await page.evaluate(() => openEvent(29));
  await page.fill("#evName", "Uinti"); await page.click("[data-evk=sport]"); await page.click("[data-evsp=UI]"); await page.fill("#evMin", "20");
  assert.match(await page.textContent("#evInfo"), /siirtyy.*Vähintään 35 min uinti korvaisi lenkin/);
  await page.fill("#evMin", "40");
  assert.match(await page.textContent("#evInfo"), /Kevyt lenkki hoituu lajilla/);
  await page.click("#evSave"); await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => document.getElementById("peSuggest").hidden), true);
  assert.equal(await page.evaluate(() => rawAt(29)[0]), "UI");
  // avaintreeniä (testi) laji ei korvaa
  await page.evaluate(() => openEvent(28));
  await page.fill("#evName", "Uinti"); await page.click("[data-evk=sport]"); await page.click("[data-evsp=UI]"); await page.fill("#evMin", "90");
  assert.doesNotMatch(await page.textContent("#evInfo"), /hoituu lajilla/);
  assert.deepEqual(errors, []); await ctx.close();
});

test("kokonaiskuorma: muut lajit nostavat varoituksen, vaikka juoksu-km eivät nouse", async () => {
  const logs = {};
  const iso = i => new Date(Date.UTC(2026, 10, 17) + i * 864e5).toISOString().slice(0, 10);
  for (let i = 20; i < 41; i += 3) logs[iso(i)] = { status: "done", type: "J", km: 4, min: 40 };
  for (let i = 42; i <= 48; i++) logs[iso(i)] = { status: "done", type: i % 2 ? "PA" : "T", min: 75 };
  const { page, errors, ctx } = await open({ date: "2027-01-04T08:00:00", logs });
  const ws = await page.evaluate(() => loadWarnings(todayIdx()));
  assert.equal(ws.length, 1); assert.match(ws[0].title, /Kokonaiskuorma/); assert.match(ws[0].detail, /muuta lajia/);
  const none = await page.evaluate(() => { for (const k in logs) if (logs[k].type !== "J") delete logs[k]; return loadWarnings(todayIdx()); });
  assert.equal(none.length, 0);
  assert.deepEqual(errors, []); await ctx.close();
});

test("viikkonäkymässä 4 h liikuntatavoite: kirjatut minuutit ja ohjelman arvio", async () => {
  const { page, errors, ctx } = await open({ logs: { "2026-12-07": { status: "done", type: "J", min: 40 }, "2026-12-07~x": { status: "done", type: "KA", min: 50 } } });
  const t = await page.textContent("#week .kmbar.mv");
  assert.match(t, /Liikunta\s*1 h 30 min\s*\/ 4 h/); assert.match(t, /ohjelmassa ~4 h \d+ min/); assert.doesNotMatch(t, /puuttuu/);
  assert.deepEqual(errors, []); await ctx.close();
});

test("verikokeen kontrollimuistutus helmikuussa, poistuu kun arvot kirjattu", async () => {
  const { page, errors, ctx } = await open({ date: "2027-02-02T08:00:00", meta: { hr: { age: 35 }, blood: { veri1: { date: "2026-11-18", ferr: 40 } } } });
  assert.equal(await page.evaluate(() => bloodRecheckDue()), "2027-02-01");
  assert.ok(await page.evaluate(() => bloodRecheckWarnings(todayIdx()).length === 1));
  assert.equal(await page.evaluate(() => { meta.blood.veri2 = { date: "2027-02-03", ferr: 45 }; return bloodRecheckDue(); }), null);
  assert.deepEqual(errors, []); await ctx.close();
});

test("askeltavoite 10 000: uusi tapa, kuittautuu Intervals-askelista ja näyttää määrän", async () => {
  const { page, errors, ctx } = await open({ logs: { "2026-12-07": { status: "note", type: "J", flags: [], note: "", steps: 12400 } } });
  assert.ok(await page.evaluate(() => habits().some(h => h.id === "askel")));
  assert.ok(await page.evaluate(() => habDone("askel", todayIdx())));
  assert.match(await page.textContent("#habits"), /10\s000 askelta/); assert.match(await page.textContent("#habits"), /Portaat aina/); assert.doesNotMatch(await page.textContent("#habits"), /Kuitutabletit/);
  await page.evaluate(() => { logs["2026-12-07"].steps = 5300; render(); });
  assert.match(await page.textContent("#habits"), /5\s300 \/ 10\s000 askelta/);
  assert.deepEqual(errors, []); await ctx.close();
});

test("paino ja ruoka: lähtötiedot, vaiheistettu käyrä, punnitus kuittaa tavan, liian nopea lasku varoittaa", async () => {
  const { page, errors, ctx } = await open({ date: "2026-12-07T07:30:00" });
  assert.match(await page.textContent("#bodyCard"), /Aseta lähtötiedot/);
  await page.fill("#bdH", "170"); await page.fill("#bdK", "80"); await page.fill("#bdG", "66"); await page.fill("#bdA", "34"); await page.click("[data-bdsave]");
  const t = await page.textContent("#bodyCard");
  assert.match(t, /80 kg\s*→\s*66 kg/); assert.match(t, /Käyrällä/); assert.match(t, /kcal/); assert.match(t, /Proteiini 130 g/); assert.match(t, /Vettä tänään noin \d/);
  const k = await page.evaluate(() => [planKg(idxOfISO("2027-03-14")), planKg(idxOfISO("2027-07-23")), planRate(idxOfISO("2026-12-07")), planRate(idxOfISO("2027-03-29"))]);
  assert.ok(k[0] > 71 && k[0] < 73, k); assert.equal(k[1], 66); assert.ok(k[2] > k[3], "peruskaudella pudotus nopeampi kuin maratonjaksolla");
  const sum = await page.evaluate(() => [planRate(idxOfISO("2027-06-14")), planRate(idxOfISO("2027-03-08"))]); assert.ok(sum[0] < sum[1] * 0.6, "kesällä selvästi hitaampi kuin keväällä: " + sum);
  assert.ok(await page.evaluate(() => habDone("punnitus", todayIdx())), "aloituspunnitus kuittaa maanantain punnituksen");
  const e = await page.evaluate(() => [energyFor(idxOfISO("2026-12-08")), energyFor(idxOfISO("2026-12-12"))]);
  assert.ok(e[0].def > 0 && e[0].eat < e[0].keep, "lepopäivänä vaje");
  const longDay = await page.evaluate(() => { const i = BASE.findIndex((r, j) => j > todayIdx() && r[0] === "P"); return energyFor(i); });
  assert.equal(longDay.def, 0); assert.equal(longDay.kind, "pitka");
  const w = await page.evaluate(() => { meta.body.w["2026-12-07"] = 78.5; meta.body.w["2026-12-21"] = 75.5; return weightWarnings(idxOfISO("2026-12-21")); });
  assert.ok(w.some(x => /liian nopeasti/.test(x.title)), JSON.stringify(w));
  assert.deepEqual(errors, []); await ctx.close();
});

test("ohjelmassa lihaskunto 2×/vk peruskaudella eikä peräkkäisinä päivinä lisättyjen kohdalla", async () => {
  const { page, errors, ctx } = await open();
  const r = await page.evaluate(() => { const out = []; for (let w = 3; w <= 16; w++) { const a = (w - 1) * 7 - 1; let n = 0; for (let i = a; i <= a + 6; i++) if (/lihaskunto|kuntopiiri|Tribe/i.test(BASE[i][1]) || ["K", "SA", "T", "TL", "SL"].includes(BASE[i][0])) n++; out.push(n); } return out; });
  assert.ok(r.every(n => n >= 2), r.join(","));
  assert.deepEqual(errors, []); await ctx.close();
});

test("Costa Rica -sprintti: 10 000 askelta ja sprinttitavat 4.1. asti, matkalla ei vajetta, E-paketti ohjelmassa", async () => {
  const { page, errors, ctx } = await open({ date: "2026-12-09T08:00:00" });
  const r = await page.evaluate(() => [stepGoal(idxOfISO("2026-12-09")), stepGoal(idxOfISO("2027-01-10")), habits().some(h => h.id === "alko"), habits().some(h => h.id === "prot"), !!STRENGTH.E]);
  assert.deepEqual(r, [10000, 10000, false, false, true]);
  assert.match(await page.textContent("#habits"), /10\s000 askelta/);
  await page.fill("#bdH", "170"); await page.fill("#bdK", "80"); await page.fill("#bdG", "66"); await page.fill("#bdA", "34"); await page.click("[data-bdsave]");
  assert.match(await page.textContent("#bodyCard"), /Costa Rica ti 5\.1\.: \d+,\d kg, \d+ pv/);
  const e = await page.evaluate(() => [energyFor(idxOfISO("2027-01-07")), energyFor(idxOfISO("2026-12-10")), planKg(idxOfISO("2027-01-05")) - planKg(idxOfISO("2027-01-24"))]);
  assert.equal(e[0].def, 0); assert.ok(e[0].trip); assert.equal(e[1].protein, 130); assert.ok(Math.abs(e[2]) < 0.01, "matkalla käyrä ei laske");
  const n = await page.evaluate(() => { const out = []; for (let w = 4; w <= 7; w++) { const a = (w - 1) * 7 - 1; let k = 0; for (let i = a; i <= a + 6; i++) if (/lihaskunto|Tribe|kuntopiiri/i.test(BASE[i][1]) || ["K", "SA", "T"].includes(BASE[i][0])) k++; out.push(k); } return out; });
  assert.ok(n.every(k => k >= 3), n.join(","));
  assert.deepEqual(errors, []); await ctx.close();
});

test("ateriarytmi: aamupala ke, la ja su sekä pitkän lenkin aamuna, muuten ensimmäinen ateria klo 11", async () => {
  const { page, errors, ctx } = await open({ date: "2026-12-01T08:00:00" });
  const r = await page.evaluate(() => ["2026-12-01", "2026-12-02", "2026-12-05", "2026-12-07"].map(d => mealPlan(idxOfISO(d), null)));
  assert.match(r[0], /klo 11/); assert.match(r[1], /Aamupala klo 9/); assert.match(r[2], /Aamupala klo 9/); assert.match(r[3], /klo 11/);
  assert.deepEqual(errors, []); await ctx.close();
});

test("Siirrä-arkki: testi vaihtaa paikkaa kevyemmän treenin kanssa, Peru palauttaa", async () => {
  const { page, errors, ctx } = await open({ date: "2026-12-15T08:00:00" });
  await page.click("[data-mvmenu]"); await page.click('[data-mvgo="one"]');
  const t = await page.textContent("#mvBody");
  assert.match(t, /juoksu siirtyy ti 15\.12\./);
  assert.ok(t.indexOf("pitkä lenkki siirtyy") > t.indexOf("juoksu siirtyy"), "pitkää lenkkiä ei ehdoteta vaihtoon ensimmäisenä");
  const to = +(await page.getAttribute("#mvBody [data-mvto]", "data-mvto"));
  await page.click("[data-mvto]");
  assert.deepEqual(await page.evaluate((to) => [rawAt(to)[0], rawAt(28)[0] !== "X"], to), ["X", true]);
  await page.click("#toast button"); await page.waitForTimeout(100);
  assert.equal(await page.evaluate(() => rawAt(28)[0]), "X");
  assert.deepEqual(errors, []); await ctx.close();
});

test("Mukauta viikko: estetyt päivät, avaintreenit pysyvät, kevyt jää pois, ei kovia peräkkäin", async () => {
  const { page, errors, ctx } = await open({ date: "2026-12-21T08:00:00" });
  await page.click("[data-mvweekmenu]"); await page.click('[data-mvgo="week"]');
  await page.click('[data-mvday="36"]'); await page.click('[data-mvday="37"]'); await page.fill("#mvReason", "Kiire");
  assert.match(await page.textContent("#mvBody"), /Näin viikko muuttuu/);
  await page.click("#mvApply");
  const r = await page.evaluate(() => [34, 35, 36, 37, 38, 39, 40].map(i => rawAt(i)));
  assert.equal(r[2][0], "L"); assert.match(r[2][1], /Kiire: ei treeniä/); assert.equal(r[3][0], "L");
  assert.equal(r[5][0], "P");
  assert.ok(r.filter(x => x[0] === "JL").length >= 2, "juoksu + lihaskunto siirtyi viikolle: " + JSON.stringify(r.map(x => x[0])));
  const hard = r.map(x => ["P", "X"].includes(x[0])); for (let k = 1; k < hard.length; k++) assert.ok(!(hard[k] && hard[k - 1]));
  assert.ok(await page.evaluate(() => isMeno(36)), "estetty päivä toimii kuin meno");
  assert.deepEqual(errors, []); await ctx.close();
});

test("Muuta → Teen jotain muuta: laji korvaa testin, testi saa uuden päivän samasta arkista, Peru palauttaa kaiken", async () => {
  const { page, errors, ctx } = await open({ date: "2026-12-15T08:00:00" });
  await page.click("[data-mvmenu]");
  assert.match(await page.textContent("#mvBody"), /Siirrä toiselle päivälle.*Teen jotain muuta.*En ehdi/s);
  await page.click('[data-mvgo="sport"]'); await page.click('[data-mvsp="PA"]'); await page.fill("#mvMin", "90");
  assert.match(await page.textContent("#mvSpInfo"), /Testi siirtyy toiselle päivälle/);
  await page.click("#mvApply");
  assert.match(await page.textContent("#mvTitle"), /Minne testi/);
  const first = await page.getAttribute("#mvBody [data-mvdisp]", "data-mvdisp");
  assert.notEqual(+first, 29, "ei juoksua lajin jälkeisenä päivänä ensimmäisenä");
  await page.click("#mvBody [data-mvdisp]");
  const r = await page.evaluate((f) => [rawAt(28)[0], rawAt(+f)[0]], first);
  assert.deepEqual(r, ["PA", "X"]);
  await page.click("#toast button"); await page.waitForTimeout(100);
  assert.deepEqual(await page.evaluate((f) => [rawAt(28)[0], rawAt(+f)[0] !== "X"], first), ["X", true]);
  assert.equal(await page.locator("#today [data-swap], #week [data-swap], #week [data-addev], #today [data-mvopen]").count(), 0, "vanhat reitit poissa näkymistä");
  assert.deepEqual(errors, []); await ctx.close();
});

test("matkan painotavoite: näkyy kortissa käyrän rinnalla, liian nopea vauhti kerrotaan maanantaisin", async () => {
  const { page, errors, ctx } = await open({ date: "2026-12-07T08:00:00" });
  await page.fill("#bdH", "170"); await page.fill("#bdK", "80"); await page.fill("#bdG", "66"); await page.fill("#bdT", "74"); await page.fill("#bdA", "34"); await page.click("[data-bdsave]");
  assert.match(await page.textContent("#bodyCard"), /Costa Rica ti 5\.1\.: tavoite 74 kg, käyrä \d+,\d kg/);
  const w = await page.evaluate(() => weightWarnings(todayIdx()));
  assert.ok(w.some(x => /Costa Rica-tavoite 74 kg/.test(x.title) && /kiristetty enimmäisvauhtiin 1,25 kg\/vk/.test(x.detail)), JSON.stringify(w));
  const k = await page.evaluate(() => [planKg(idxOfISO("2027-01-05")), planKg(idxOfISO("2027-01-20")), energyFor(idxOfISO("2026-12-08")).eat, energyFor(idxOfISO("2026-12-12")).def]);
  assert.ok(Math.abs(k[0] - (80 - 1.25 * 29 / 7)) < 0.05, "käyrä kiristyy enimmäisvauhtia lähtöön asti: " + k[0]); assert.equal(k[0], k[1], "matkalla tasainen");
  assert.ok(k[2] >= 1400, "kalorilattia"); assert.equal(k[3], 0, "pitkän lenkin päivänä ei vajetta");
  assert.deepEqual(errors, []); await ctx.close();
});

test("uusi aloitus 7.12.: kaikki vanhat merkinnät tyhjennetään, tavat alkavat 7.12.", async () => {
  const old = { hr: { age: 35 }, habMig: 15, habits: [{ id: "dvit", ic: "💊", name: "D-vitamiini 10 µg", when: "aamu", sched: [{ from: "2026-11-23", days: "all" }] }], hab: { "2026-11-27": { dvit: 1 }, "2026-11-30": { dvit: 1 } }, body: { h: 170, goal: 66, start: { date: "2026-11-30", kg: 80 }, w: { "2026-11-29": 80.4, "2026-11-30": 80 } } };
  const { page, errors, ctx } = await open({ date: "2026-12-07T08:00:00", meta: old, logs: { "2026-11-26": { status: "done", type: "PA", min: 90 }, "2026-11-30": { status: "done", type: "J", min: 36 } } });
  const m = await meta(page), l = await logs(page);
  assert.deepEqual(l, {}); assert.equal(m.hab["2026-11-27"], undefined); assert.equal(m.hab["2026-11-30"], undefined);
  assert.deepEqual(m.body.w, {}); assert.equal(m.body.start.date, "2026-12-07"); assert.equal(m.habMig, 20);
  assert.equal(m.habits.find(h => h.id === "dvit").sched[0].from, "2026-12-07");
  assert.deepEqual(errors, []); await ctx.close();
});

test("päivän vaiheet: juoksu + lihaskunto E näkyy kahtena vaiheena, nappi avaa oikean paketin; Tribe-päivänä ei lihaskuntonappia", async () => {
  const { page, errors, ctx } = await open({ date: "2026-12-11T08:00:00" });
  const t = await page.textContent("#today");
  assert.match(t, /1\s*Juoksumatto tai sisärata: kävely-juoksu 33 min/); assert.match(t, /2\s*Lihaskunto E: Yläkroppa ja keskivartalo/);
  assert.equal(await page.getAttribute("#today [data-gostrength]", "data-gostrength"), "E");
  await page.click("#today [data-gostrength]"); await page.waitForTimeout(200);
  assert.match(await page.textContent("#strength"), /E · Yläkroppa ja keskivartalo/);
  await ctx.close();
  const t2 = await open({ date: "2026-12-09T08:00:00" });
  assert.equal(await t2.page.locator("#today [data-gostrength]").count(), 0);
  assert.deepEqual(errors, []); assert.deepEqual(t2.errors, []); await t2.ctx.close();
});

test("todelliset tilanteet: vanhentunut 'eilisen' lause piiloon, Huomiselle lepopäivään vaihtaa paikkaa, jälkikäteen 'Tein muuta' kirjaa tehdyksi", async () => {
  // 1) Maanantain treeni siirretty → tiistain "Lepo eilisen ensimmäisen treenin jälkeen" ei pidä paikkaansa
  const a = await open({ date: "2026-12-09T08:00:00", logs: { "2026-12-08": { status: "skip", type: "J", flags: [], note: "" } } });
  const t = await a.page.textContent("#today");
  assert.doesNotMatch(t, /Eilen oli ensimmäinen treeni/); assert.match(t, /Hyppyosuudet maltilla/);
  await a.ctx.close();
  // 2) Huomiselle, kun huomenna on vapaa lepopäivä: ei pinota kahta korttia
  const b = await open({ date: "2026-12-07T08:00:00" });
  await b.page.evaluate(() => { edits["2026-12-08"] = { code: "L", text: "", note: "" }; edits["2026-12-07"] = { code: "J", text: "Kevyt 30 min.", note: "" }; persist(); render(); });
  await b.page.evaluate(() => moveTomorrow("2026-12-07"));
  assert.deepEqual(await b.page.evaluate(() => [rawAt(20)[0], rawAt(21)[0], (logs["2026-12-07"] || {}).status || null]), ["L", "J", null]);
  await b.ctx.close();
  // 3) Eilinen jäi kirjaamatta ja tein jotain muuta: valinta suoraan lajiin, merkitään tehdyksi
  const c = await open({ date: "2026-12-12T08:00:00" });
  await c.page.evaluate(() => openMuuta(idxOfISO("2026-12-11")));
  assert.match(await c.page.textContent("#mvTitle"), /Teen jotain muuta/); assert.ok(await c.page.isChecked("#mvDone"));
  await c.page.click('[data-mvsp="UI"]'); await c.page.fill("#mvMin", "40"); await c.page.click("#mvApply");
  assert.deepEqual(await c.page.evaluate(() => [rawAt(24)[0], logs["2026-12-11"].status, logs["2026-12-11"].min]), ["UI", "done", 40]);
  for (const x of [a, b, c]) assert.deepEqual(x.errors, []);
  await c.ctx.close();
});

test("skenaariot: pinottu siirto muuttuu paikanvaihdoksi, Tein sittenkin, Strava kuittaa eilisen treenin, tilapilleri vain tälle päivälle", async () => {
  const a = await open({ date: "2026-12-26T08:00:00", logs: { "2026-12-24": { status: "moved", type: "JL", movedTo: "2026-12-25" }, "2026-12-25~m": { status: "skip", type: "JL", flags: ["tired"], note: "" } } });
  const r = await a.page.evaluate(() => [rawAt(37)[0], rawAt(38)[0], logs["2026-12-25"] && logs["2026-12-25"].status, !!logs["2026-12-25~m"], !!logs["2026-12-24"]]);
  assert.deepEqual(r, ["L", "JL", "skip", false, false]);
  await a.page.evaluate(() => { selDay = 38; render(); });
  assert.doesNotMatch(await a.page.textContent("#today"), /Lisäksi: siirretty/);
  assert.ok(await a.page.isHidden("#pill"), "pilleri piiloon toista päivää katsottaessa");
  await a.page.click("#today [data-quick]");
  assert.equal(await a.page.evaluate(() => logs["2026-12-25"].status), "done");
  assert.deepEqual(a.errors, []); await a.ctx.close();
  const b = await open({ date: "2026-12-13T08:00:00" });
  const late = await b.page.evaluate(() => { importActivities([{ id: 777, start_date_local: "2026-12-13T07:00:00", sport_type: "Run", type: "Run", distance: 4200, moving_time: 2000 }]); return [logs["2026-12-12"] && logs["2026-12-12"].status, logs["2026-12-12"] && logs["2026-12-12"].doneOn]; });
  assert.deepEqual(late, ["done", "2026-12-13"]);
  assert.match(await b.page.evaluate(() => { selDay = 25; render(); return document.getElementById("today").textContent; }), /✓ Tehty su 13\.12\./);
  assert.deepEqual(b.errors, []); await b.ctx.close();
});

test("kasvorutiini 3.12.: ilta ohjein (BHA ma+pe, su riisinaamio), aamurutiini", async () => {
  const old = { hr: { age: 35 }, habMig: 17, hab: { "2026-12-01": { kasvot: 1 } }, habits: [{ id: "kasvot", ic: "🧖‍♀️", name: "Kasvot illalla: mieto pesu + kosteusvoide", when: "ilta", sched: [{ from: "2026-11-30", days: "all" }] }] };
  const { page, errors, ctx } = await open({ date: "2026-12-07T08:00:00", meta: old });
  const m = await meta(page); const k = m.habits.find(h => h.id === "kasvot");
  assert.equal(m.habMig, 20); assert.equal(k.name, "Kasvot illalla"); assert.equal(k.sched[0].to, "2026-12-02");
  assert.match(k.sched[1].dn[0], /BHA/); assert.doesNotMatch(k.sched[1].dn[2], /BHA/); assert.match(k.sched[2].dn[2], /BHA/);
  assert.match(k.sched[1].dn[6], /riisinaamio/); assert.doesNotMatch(await page.textContent("#habits"), /Siirrä toiselle päivälle[\s\S]*Kasvot|Kasvot aamulla[^→]*→ Siirrä/); assert.ok(m.habits.some(h => h.id === "kasvot_am")); assert.equal(m.hab["2026-12-01"], undefined, "uusi aloitus 7.12. tyhjentää vanhat kuittaukset");
  const txt = await page.textContent("#habits"); assert.match(txt, /Kasvot aamulla/); assert.match(txt, /atselaiinihappo/); assert.match(txt, /Anua-vaahto → BHA/);
  assert.deepEqual(errors, []); await ctx.close();
});

test("7.12.: ensimmäinen treeni ja punnitus ti 8.12., tiistain punnitus asettaa lähtöpainon", async () => {
  const old = { hr: { age: 35 }, habMig: 19, habits: [{ id: "punnitus", ic: "⚖️", name: "Punnitus ennen aamupalaa", when: "aamu", sched: [{ from: "2026-12-07", days: { 0: { n: "kirjaa" } } }] }], hab: {}, body: { h: 163, start: { date: "2026-12-07", kg: 76.4 }, goal: 57, age: 35, w: {} } };
  const { page, errors, ctx } = await open({ date: "2026-12-07T08:00:00", meta: old });
  assert.match(await page.textContent("#today"), /ensimmäinen treeni huomenna/);
  assert.doesNotMatch(await page.textContent("#habits"), /Punnitus ennen aamupalaa/);
  const m = await meta(page); assert.equal(m.habMig, 20); assert.equal(m.habMove.punnitus["2026-12-07"], "2026-12-08");
  await page.evaluate(() => { selDay = 21; render(); });
  assert.match(await page.textContent("#today"), /kävely-juoksu 36 min/);
  assert.ok(await page.evaluate(() => habitOn(meta.habits.find(h => h.id === "punnitus"), 21)), "punnitus tiistaina");
  await ctx.close();
  const t = await open({ date: "2026-12-08T07:00:00", meta: { ...old, habMig: 20, habMove: { punnitus: { "2026-12-07": "2026-12-08" } } } });
  assert.match(await t.page.textContent("#habits"), /Punnitus ennen aamupalaa/);
  await t.page.fill("#bdW", "75,2"); await t.page.click("[data-bdweigh]");
  const k = await t.page.evaluate(() => [meta.body.start.date, meta.body.start.kg, isFirstWeigh(meta.body, "2026-12-15"), habDone("punnitus", 21)]);
  assert.deepEqual(k, ["2026-12-08", 75.2, false, true]);
  assert.deepEqual([...errors, ...t.errors], []); await t.ctx.close();
});

test("treenin tavoitteet: jokaisella treenillä 🎯 Tavoite tekstistä johdettuna, lepopäivänä ei", async () => {
  const { page, errors, ctx } = await open({ date: "2026-12-08T08:00:00" });
  const g = await page.textContent("#today .goal");
  assert.match(g, /Juokse 4 × 8 min ilman pysähtymistä/); assert.match(g, /Puhetahti/); assert.match(g, /Lopeta olo hyvänä/);
  const all = await page.evaluate(() => [20, 22, 23, 24, 25, 26, 28].map(i => [BASE[i][0], goalHTML(BASE[i][0], BASE[i][1], /lihaskunto/i.test(BASE[i][1]) ? progFromText(BASE[i][1], weekOf(i)) : null)]));
  assert.equal(all[0][1], "", "lepopäivänä ei tavoitetta");
  for (const [c, h] of all.slice(1)) assert.match(h, /🎯 Tavoite/, c);
  assert.match(all[3][1], /Juokse 3 × 10 min/); assert.match(all[3][1], /Lihaskunto E: kaikki \d+ liikettä/);
  assert.match(all[4][1], /Juokse 5 × 8 min/); assert.match(all[6][1], /Kirjaa km ja keskisyke/);
  assert.deepEqual(errors, []); await ctx.close();
});
