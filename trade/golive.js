// Go-live checklist: how close each demo strategy is to the bar for trying real money, from the same
// trade_state summary the dashboard uses. Everything is computed here from the closed trades.
(function () {
  const { sb, esc, money, cls, requireAdmin, signOut, intro, countUp } = window.Trade;
  const root = document.getElementById("root");

  const MIN_TRADES = 50;          // enough trades to tell skill from luck
  const MIN_PF = 1.3;             // profit factor (gross win R / gross loss R)
  const MAX_DD = 15;              // % account drawdown allowed
  const RISK_FROM = "2026.11.07"; // current settings (0.5% risk, 3% daily stop) since this server date
  const RISK_PCT = 0.5;

  const parseTime = (s) => { const [d, t] = s.split(" "); return new Date(d.replace(/\./g, "-") + "T" + (t || "00:00:00")); };
  const dayMs = 86400000;
  const thDate = (d) => d.toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" });

  function stats(trades) {
    const r = trades.map((t) => t.r);
    const gw = r.filter((x) => x > 0).reduce((a, x) => a + x, 0);
    const gl = -r.filter((x) => x < 0).reduce((a, x) => a + x, 0);
    let cum = 0, peak = 0, dd = 0;
    for (const x of r) { cum += x; peak = Math.max(peak, cum); dd = Math.max(dd, peak - cum); }
    const first = trades.length ? parseTime(trades[0].open) : null;
    const weeks = first ? Math.max(1, (Date.now() - first.getTime()) / (7 * dayMs)) : 1;
    return { n: r.length, totalR: cum, pf: gl > 0 ? gw / gl : (gw > 0 ? Infinity : 0), ddR: dd, perWeek: r.length / weeks };
  }

  // account drawdown (closed trades) since the current risk settings
  function accountDD(trades, start) {
    let bal = start, peak = 0, dd = 0;
    for (const t of trades) {
      bal += t.profit;
      if (t.close < RISK_FROM) continue;
      peak = Math.max(peak, bal);
      dd = Math.max(dd, (peak - bal) / peak * 100);
    }
    return dd;
  }

  const bar = (v, max) => `<div class="bar"><i style="width:${Math.min(100, (v / max) * 100).toFixed(0)}%"></i></div>`;
  const tick = (ok, text) => `<span class="pill ${ok ? "ok" : "warn"}">${text}</span>`;
  const pfText = (pf) => (pf === Infinity ? "∞" : pf.toFixed(2));

  function render(sum, updatedAt) {
    const trades = (sum.trades || []).slice().sort((a, b) => (a.close < b.close ? -1 : 1));
    const start = sum.start_balance || 100000;
    const by = {};
    for (const t of trades) (by[t.strategy] = by[t.strategy] || []).push(t);

    const rows = sum.strategies.filter((s) => s.enabled).map((s) => {
      const st = stats(by[s.name] || []);
      const pfOk = st.pf >= MIN_PF, nOk = st.n >= MIN_TRADES, ddOk = st.ddR * RISK_PCT <= MAX_DD;
      const left = Math.max(0, MIN_TRADES - st.n);
      const eta = nOk ? new Date() : (st.perWeek > 0 ? new Date(Date.now() + (left / st.perWeek) * 7 * dayMs) : null);
      return { s, st, pfOk, nOk, ddOk, left, eta, ready: pfOk && nOk && ddOk && st.totalR > 0 };
    }).sort((a, b) => (b.ready - a.ready) || ((a.pfOk && a.st.totalR > 0 ? 0 : 1) - (b.pfOk && b.st.totalR > 0 ? 0 : 1)) || ((a.eta ? a.eta.getTime() : 1e15) - (b.eta ? b.eta.getTime() : 1e15)));

    const ready = rows.filter((x) => x.ready);
    const leaders = rows.filter((x) => !x.ready && x.pfOk && x.st.totalR > 0 && x.eta);
    const next = ready.length ? null : leaders[0];
    const daysLeft = next ? Math.max(0, Math.ceil((next.eta.getTime() - Date.now()) / dayMs)) : 0;
    const dd = accountDD(trades, start);
    const sinceRisk = trades.filter((t) => t.close >= RISK_FROM);
    const netSince = sinceRisk.reduce((a, t) => a + t.profit, 0);
    const stale = (Date.now() - new Date(updatedAt).getTime()) / 60000 > 15;

    const table = rows.map(({ s, st, pfOk, nOk, ddOk, left, eta, ready }) => `
      <tr>
        <td><b>${esc(s.name)}</b><div class="muted" style="font-size:11px">${esc(s.symbol)} · ${esc(s.period)}</div></td>
        <td>${ready ? tick(true, "ผ่าน") : (pfOk && st.totalR > 0 ? tick(false, "กำลังเก็บไม้") : '<span class="pill off">ยังไม่ผ่าน</span>')}</td>
        <td class="num" style="min-width:120px">${st.n}/${MIN_TRADES}${bar(st.n, MIN_TRADES)}</td>
        <td class="num ${pfOk ? "pos" : "neg"}">${st.n ? pfText(st.pf) : "—"}</td>
        <td class="num ${cls(st.totalR)}">${st.n ? (st.totalR >= 0 ? "+" : "") + st.totalR.toFixed(1) + "R" : "—"}</td>
        <td class="num ${ddOk ? "" : "neg"}">${st.n ? st.ddR.toFixed(1) + "R" : "—"}</td>
        <td class="num">${st.perWeek.toFixed(1)}</td>
        <td>${nOk ? "ครบแล้ว" : (eta ? `อีก ${left} ไม้ · ~${thDate(eta)}` : "ยังไม่มีไม้")}</td>
      </tr>`).join("");

    root.innerHTML = `
      <header class="top">
        <div><h1>Dopdep · เกณฑ์ใช้เงินจริง</h1>
          <div class="meta">
            <span>เกณฑ์: ≥${MIN_TRADES} ไม้ · PF ≥${MIN_PF} · DD ≤${MAX_DD}% · กำไรรวมเป็นบวก</span>
            <span>ข้อมูล ${stale ? '<span class="pill warn">เก่า</span>' : '<span class="pill ok">สด</span>'}</span>
          </div></div>
        <nav><a href="./">แดชบอร์ด</a><a href="admin.html">แอดมิน</a><a href="#" id="out">ออกจากระบบ</a></nav>
      </header>

      <section class="grid kpis">
        <div class="card kpi"><h2>ผ่านเกณฑ์แล้ว</h2><div class="v ${ready.length ? "pos" : ""}" data-key="ready" data-count="${ready.length}">${ready.length}</div><div class="s">${ready.map((x) => esc(x.s.name)).join(", ") || "ยังไม่มี"}</div></div>
        <div class="card kpi"><h2>นับถอยหลัง</h2><div class="v" data-key="days" data-count="${daysLeft}">${daysLeft}</div><div class="s">${ready.length ? "พร้อมแล้ว" : next ? `วัน · ${esc(next.s.name)} คาดครบ ~${thDate(next.eta)}` : "ยังไม่มีตัวที่ PF ผ่าน"}</div></div>
        <div class="card kpi"><h2>DD พอร์ต (ตั้งแต่ 7 พ.ย.)</h2><div class="v ${dd <= MAX_DD ? "pos" : "neg"}">${dd.toFixed(1)}%</div><div class="s">เกณฑ์ ≤${MAX_DD}%</div></div>
        <div class="card kpi"><h2>กำไรตั้งแต่ 7 พ.ย.</h2><div class="v ${cls(netSince)}" data-key="since" data-fmt="money" data-count="${netSince}">${money(netSince)}</div><div class="s">${sinceRisk.length} ไม้ · ความเสี่ยง ${RISK_PCT}%/ไม้</div></div>
      </section>

      <section class="grid">
        <div class="card"><h2>แต่ละกลยุทธ์</h2><div class="tablewrap"><table>
          <thead><tr><th>กลยุทธ์</th><th>สถานะ</th><th class="num">ไม้</th><th class="num">PF</th><th class="num">Total R</th><th class="num">DD สูงสุด</th><th class="num">ไม้/สัปดาห์</th><th>คาดว่าครบ</th></tr></thead>
          <tbody>${table}</tbody></table></div>
          <p class="muted" style="font-size:12px;margin:10px 0 0">DD สูงสุดนับเป็น R (1R = ${RISK_PCT}% ของพอร์ตตอนนี้) · วันที่คาดคิดจากความถี่ไม้ที่ผ่านมา ถ้าตลาดเงียบจะช้ากว่านี้</p></div>
      </section>

      <section class="grid">
        <div class="card"><h2>ก่อนใช้เงินจริงต้องมี</h2>
          <div class="srow"><div class="info"><div class="name">กลยุทธ์ผ่านเกณฑ์อย่างน้อย 1 ตัว</div><div class="lbl">ใช้เฉพาะตัวที่ผ่าน ไม่ใช่ทั้งชุด</div></div>${tick(ready.length > 0, ready.length ? "ผ่าน" : "รอ")}</div>
          <div class="srow"><div class="info"><div class="name">DD พอร์ตตั้งแต่ปรับระบบ ≤ ${MAX_DD}%</div><div class="lbl">ตอนนี้ ${dd.toFixed(1)}%</div></div>${tick(dd <= MAX_DD, dd <= MAX_DD ? "ผ่าน" : "ไม่ผ่าน")}</div>
          <div class="srow"><div class="info"><div class="name">บัญชี Cent (ทุน $20)</div><div class="lbl">บัญชีปกติ 0.01 lot ทองเสียราว $21 ต่อ SL = หมดทุนในไม้เดียว · ผู้ใช้เปิดบัญชีเอง</div></div><span class="pill off">ยังไม่มี</span></div>
          <div class="srow"><div class="info"><div class="name">VPS หรือเปิดคอมทั้งคืน</div><div class="lbl">Windows VPS สิงคโปร์ 4 GB ~$15/เดือน · ผู้ใช้เช่าเอง</div></div><span class="pill off">ยังไม่มี</span></div>
        </div>
      </section>
      <p class="muted" style="font-size:12px">บัญชี Demo · เป็นการประเมินความพร้อมของระบบ ไม่ใช่คำแนะนำการลงทุน</p>`;
    root.querySelector("#out").addEventListener("click", (e) => { e.preventDefault(); signOut(); });
    intro(root);
    countUp(root);
  }

  async function load() {
    const { data, error } = await sb.from("trade_state").select("summary, updated_at").eq("id", "demo").single();
    if (error) { root.innerHTML = `<div class="card err">โหลดข้อมูลไม่สำเร็จ: ${esc(error.message)}</div>`; return; }
    if (!data.summary || !data.summary.strategies) { root.innerHTML = `<div class="card muted">ยังไม่มีข้อมูลจากคอม</div>`; return; }
    render(data.summary, data.updated_at);
  }

  (async () => {
    await requireAdmin(root);
    await load();
    setInterval(load, 60000);
  })();
})();
