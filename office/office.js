// Dopdep Office: every program is a room, every bot is a pixel worker at a desk.
// Reads the same Supabase rows the portal already uses (trade_state 'demo' and 'automation'); read-only for now.
(function () {
  const { sb, esc, plain, money, requireAdmin, signOut } = window.Trade;
  const root = document.getElementById("root");
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches && !/[?&](motion|demo)=1/.test(location.search);
  const base = new URL("..", document.currentScript.src).href;

  // ---------------------------------------------------------------- status vocabulary
  const ST = {
    busy:    { th: "กำลังทำงาน", tone: "busy" },
    online:  { th: "พร้อม",       tone: "online" },
    idle:    { th: "พัก",         tone: "idle" },
    off:     { th: "ปิดอยู่",      tone: "off" },
    error:   { th: "มีปัญหา",     tone: "error" },
    unknown: { th: "ยังไม่ต่อข้อมูล", tone: "off" },
    link:    { th: "เปิดหน้า",     tone: "idle" },
  };
  const HAIR = ["#3a2518", "#1b1b1f", "#7a4a22", "#c9a36a", "#4e6fd8", "#3fbf7f", "#d9558a", "#e0e0e0", "#8a3fd1", "#c4452f"];
  const SHIRT = ["#2f3a56", "#5a2a33", "#2d4a3a", "#4a3a2a", "#36304f", "#2a4752", "#503a1f", "#3b3b44"];
  // commands the PC agent (tools/office_agent.py) accepts; anything else is rejected there too
  const CMD = {
    refresh: { id: "refresh", label: "อัปเดตสถานะ" },
    post_now: { id: "post_now", label: "โพสต์ Reel ตอนนี้", confirm: "โพสต์ Reel สินค้าถัดไปลงเพจจริงตอนนี้เลยไหม?" },
    reply_comments: { id: "reply_comments", label: "ตอบคอมเมนต์" },
    sync_feed: { id: "sync_feed", label: "อัปเดตรายการสินค้า" },
  };
  const ago = (t) => {
    if (!t) return "—";
    const m = Math.round((Date.now() - t) / 60000);
    return m < 1 ? "เมื่อกี้" : m < 60 ? `${m} นาทีที่แล้ว` : m < 1440 ? `${Math.round(m / 60)} ชม.ที่แล้ว` : `${Math.round(m / 1440)} วันที่แล้ว`;
  };
  const hhmm = (t) => new Date(t).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" });

  // ---------------------------------------------------------------- rooms from data
  function tradeRoom(row) {
    const s = row && row.summary;
    if (!s || !s.strategies) return { agents: [], note: "ยังไม่มีข้อมูลจากคอม" };
    const agents = s.strategies.map((x, i) => {
      let st = "online", bubble = "รอสัญญาณ";
      if (!x.enabled) { st = "off"; bubble = "ปิด"; }
      else if (!x.alive) { st = "error"; bubble = "หลุด!"; }
      else if (x.position) { st = "busy"; bubble = "ถือออเดอร์"; }
      return {
        id: "t-" + x.name, name: x.name, role: x.label || x.symbol, st, bubble, hair: HAIR[i % HAIR.length], shirt: SHIRT[i % SHIRT.length],
        lines: [
          ["สัญญาณ", x.signal || "—"], x.blocked ? ["ติดเงื่อนไข", x.blocked] : null,
          ["เทรดแล้ว", `${x.trades ?? 0} ครั้ง · ชนะ ${x.wins ?? 0}`], ["กำไร/ขาดทุน", `<span class="${x.net > 0 ? "pos" : x.net < 0 ? "neg" : ""}">${money(x.net)}</span>`],
        ].filter(Boolean),
        links: [{ href: base + "trade/", label: "แดชบอร์ด" }, { href: base + "trade/admin.html", label: "เลือกกลยุทธ์" }], cmds: [CMD.refresh],
      };
    });
    const acc = s.account || {}, start = s.start_balance || 100000, net = (acc.balance ?? start) - start;
    return { agents, stat: `Balance ${plain(acc.balance)} · <span class="${net > 0 ? "pos" : net < 0 ? "neg" : ""}">${money(net)}</span>` };
  }

  // Desks fed by the 'office' row that tools/office_agent.py pushes every 5 minutes.
  const thDate = (iso) => iso ? new Date(iso).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";
  function storyDesk(s) {
    const d = { id: "a-story", name: "ทีมคลิปรอดได้ถ้ารู้", role: "การ์ตูนสั้นความปลอดภัย ลง YouTube / FB+IG / TikTok", hair: HAIR[0], shirt: SHIRT[2],
      links: [{ href: "https://www.youtube.com/channel/UC_XNK7deDwqhHAmtKAAvSgQ/shorts", label: "ช่อง YouTube" }] };
    if (!s) return { ...d, st: "unknown", bubble: "—", lines: [["ข้อมูล", "ยังไม่มีข้อมูลจากคอม"]] };
    const soon = s.next && Date.parse(s.next.at) - Date.now() < 3 * 3600000;
    return { ...d,
      st: !s.queue ? "error" : soon ? "busy" : s.queue <= 1 ? "idle" : "online",
      bubble: !s.queue ? "คิวหมด!" : `คิว ${s.queue} คลิป`,
      lines: [["คลิปถัดไป", s.next ? `${esc(s.next.title)} · ${thDate(s.next.at)}` : "—"],
              ["คิวถึง", s.queue_until ? thDate(s.queue_until) : '<span class="neg">ไม่มีคลิปตั้งเวลาไว้</span>'],
              ["ลงล่าสุด", s.last ? `${esc(s.last.title)} · ${thDate(s.last.at)}` : "—"],
              ["ตอนในคิวที่บันทึก", `${s.episodes} ตอน`]] };
  }
  function groupDesk(g) {
    const d = { id: "a-group", name: "ฝ่ายคอมเมนต์กลุ่ม", role: "แนะนำสินค้าในกลุ่ม Facebook (ลิงก์ Sub ID fbgroup)", hair: HAIR[8], shirt: SHIRT[5],
      links: [{ href: "https://www.facebook.com/groups/desksetupmarketplace/", label: "กลุ่มโต๊ะคอม" }] };
    if (!g) return { ...d, st: "unknown", bubble: "—", lines: [["ข้อมูล", "ยังไม่มีข้อมูลจากคอม"]] };
    return { ...d,
      st: g.today ? "busy" : g.comments ? "idle" : "unknown",
      bubble: g.today ? `วันนี้ ${g.today} คอมเมนต์` : "รอโพสต์ใหม่",
      lines: [["คอมเมนต์ทั้งหมด", `${g.comments} โพสต์ ใน ${g.groups} กลุ่ม`],
              ["ล่าสุด", g.last ? `${esc(g.last.product)} · ตอบ "${esc(g.last.question)}" · ${thDate(g.last.at)}` : "—"],
              ["คลิกจากลิงก์กลุ่ม", g.clicks == null ? "ยังไม่มีรายงานคลิกในเครื่อง" : `${g.clicks} คลิก (รายงาน Shopee ล่าสุด ${thDate(g.clicks_report_at)})`]] };
  }

  function autoRoom(row, off) {
    const s = row && row.summary;
    if (!s || !s.totals) return { agents: [], note: "ยังไม่มีข้อมูลจากคอม" };
    const st = s.status || {}, t = s.totals, posts = s.posts || [];
    const last = posts.length ? posts[0].posted_at * 1000 : null;
    let pst = "idle", pb = st.next_run ? "รอบถัดไป " + hhmm(st.next_run * 1000) : "รอรอบ";
    if (st.publishing === false) { pst = "off"; pb = "หยุดโพสต์"; }
    else if (st.facebook_error || st.catalog_error || (st.token && st.token.valid === false)) { pst = "error"; pb = "มีปัญหา!"; }
    else if (last && Date.now() - last < 70 * 60000) { pst = "busy"; pb = "เพิ่งโพสต์"; }
    const yt = (list, nameTh, id, i) => {
      const rows = (s.youtube && s.youtube[list]) || [];
      const at = rows.length ? Date.parse(rows[rows.length - 1].at) : null;
      const fresh = at && Date.now() - at < 30 * 3600000;
      return {
        id, name: nameTh, role: "อัปโหลดคลิปยาวลง YouTube", st: rows.length ? (fresh ? "busy" : "idle") : "unknown",
        bubble: rows.length ? (fresh ? "อัปวันนี้" : "พัก") : "—", hair: HAIR[i], shirt: SHIRT[i],
        lines: [["อัปล่าสุด", at ? ago(at) : "—"], ["คลิปล่าสุด", rows.length ? esc(rows[rows.length - 1].title || "") : "—"], ["อัปทั้งหมด (ล่าสุด 20)", String(rows.length)]],
        links: [{ href: base + "automation/", label: "รายงาน" }], cmds: [CMD.refresh],
      };
    };
    const agents = [
      {
        id: "a-post", name: "ฝ่ายโพสต์สินค้า", role: `โพสต์ Affiliate ลงเพจ ${esc(s.page_name || "")}`, st: pst, bubble: pb, hair: HAIR[2], shirt: SHIRT[1],
        lines: [["วันนี้", `${t.posts_today ?? 0} โพสต์`], ["7 วัน", `${t.posts_7d ?? 0} โพสต์`], ["รวม", `${t.posts} · ❤ ${t.reactions} · 💬 ${t.comments}`],
                ["โพสต์ล่าสุด", last ? `${ago(last)} · ${esc((posts[0].name || "").slice(0, 60))}` : "—"],
                st.token && st.token.valid === false ? ["Token", '<span class="neg">ใช้ไม่ได้</span>'] : null,
                s.failed_attempts ? ["โพสต์พลาด", String(s.failed_attempts)] : null].filter(Boolean),
        links: [{ href: base + "automation/", label: "รายงาน" }, { href: "https://www.facebook.com/376271472246385", label: "เพจ Facebook" }],
        cmds: [CMD.post_now, CMD.reply_comments, CMD.sync_feed, CMD.refresh],
      },
      yt("sleep", "ช่อง Deep Sleep", "a-sleep", 4),
      yt("freq", "ช่อง Solfeggio", "a-freq", 6),
      storyDesk(off && off.summary && off.summary.story),
      groupDesk(off && off.summary && off.summary.groups),
    ];
    return { agents, stat: `โพสต์วันนี้ ${t.posts_today ?? 0} · 7 วัน ${t.posts_7d ?? 0}` };
  }

  const staticRooms = {
    pingpong: { agents: [{ id: "p-mgr", name: "ผู้จัดการลีก", role: "ตารางแข่ง สถิติ ทายผล", st: "link", bubble: "เปิดหน้า", hair: HAIR[1], shirt: SHIRT[0],
      lines: [["เข้าสู่ระบบ", "ใช้บัญชีของลีกเอง"]],
      links: [{ href: base + "admin.html", label: "จัดการลีก" }, { href: base + "index.html", label: "หน้าหลัก" }, { href: base + "stats.html", label: "สถิติ" }, { href: base + "predictions.html", label: "ทายผล" }] }] },
    finance: { agents: [{ id: "f-acc", name: "ฝ่ายบัญชี", role: "บันทึกการเงินส่วนตัว", st: "link", bubble: "เปิดหน้า", hair: HAIR[3], shirt: SHIRT[3],
      lines: [["เข้าสู่ระบบ", "ใช้บัญชีของเงินชัดเอง"]], links: [{ href: "https://pmonorex.github.io/ngenchad-finance/", label: "เปิดเงินชัด" }] }] },
  };

  const ROOMS = [
    { id: "trade", icon: "📈", title: "ห้องเทรด", theme: "trade" },
    { id: "automation", icon: "🤖", title: "ห้อง Automation", theme: "auto" },
    { id: "pingpong", icon: "🏓", title: "ห้องปิงปอง", theme: "pong" },
    { id: "finance", icon: "💰", title: "ห้องเงินชัด", theme: "fin" },
  ];

  // ---------------------------------------------------------------- pixel painter
  const CELL = 46, ROW = 56, COLS = 4, TOP = 22, W = COLS * CELL + 8;
  const roomH = (n) => TOP + Math.max(1, Math.ceil(n / COLS)) * ROW + 4;
  const THEME = {
    trade: { wall: "#1d2433", wall2: "#252e42", floorA: "#6b4a2e", floorB: "#5c3f27" },
    auto:  { wall: "#2a1f33", wall2: "#352842", floorA: "#4d4a57", floorB: "#43404c" },
    pong:  { wall: "#1f2d26", wall2: "#273a31", floorA: "#3b5a8a", floorB: "#34507c" },
    fin:   { wall: "#2e2a1c", wall2: "#3a3523", floorA: "#6d5b3a", floorB: "#614f31" },
  };
  const SCREEN = { busy: ["#1e8f4e", "#7dffb0"], online: ["#1f5f8f", "#8fd3ff"], idle: ["#2a3346", "#53607a"], off: ["#101216", "#101216"],
                   error: ["#8f1e26", "#ff8a90"], unknown: ["#1a1d24", "#2a2f3a"], link: ["#5a4a1f", "#ffd76a"] };

  // Canvas is RES× the layout grid; drawing uses layout units and may use 0.5 steps for fine detail.
  const RES = 2, Q = 1 / RES;
  const shade = (hex, k) => {   // k < 0 darker, k > 0 lighter
    const n = parseInt(hex.slice(1), 16), f = (c) => Math.max(0, Math.min(255, Math.round(k < 0 ? c * (1 + k) : c + (255 - c) * k)));
    return "#" + [n >> 16, (n >> 8) & 255, n & 255].map((c) => f(c).toString(16).padStart(2, "0")).join("");
  };
  const SKIN = "#f3d5c0", SKIN_D = "#d9b49a";

  function paint(ctx, room, agents, tick) {
    const th = THEME[room.theme], h = ctx.canvas.height / RES;
    ctx.setTransform(RES, 0, 0, RES, 0, 0);
    const r = (x, y, w, hh, c) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, hh); };
    // floor: planks with a lit top edge, dark seam and a few grain marks
    for (let y = TOP, row = 0; y < h; y += 6, row++) for (let x = -12; x < W + 12; x += 12) {
      const px = x + (row % 2) * 6, c = (Math.floor(px / 12) + row) % 2 ? th.floorA : th.floorB;
      r(px, y, 12, 6, c); r(px, y, 12, Q, shade(c, .12)); r(px, y + 6 - Q, 12, Q, shade(c, -.28)); r(px + 12 - Q, y, Q, 6, shade(c, -.22));
      if ((px * 7 + row * 13) % 5 === 0) r(px + 3, y + 2.5, 3, Q, shade(c, -.12));
    }
    // back wall: two-tone with panel seams, cornice and baseboard
    r(0, 0, W, TOP, th.wall); r(0, 0, W, 2.5, th.wall2); r(0, 2.5, W, Q, shade(th.wall2, .15));
    for (let x = 24; x < W; x += 24) r(x, 3, Q, TOP - 6, shade(th.wall, -.18));
    r(0, TOP - 3, W, 3, shade(th.wall, -.35)); r(0, TOP - 3, W, Q, shade(th.wall, .1));
    // wall props per room
    if (room.theme === "trade") {   // market board with candles
      r(68, 2.5, 56, 13, "#3a3f48"); r(69, 3.5, 54, 11, "#0b0e14");
      for (let x = 70; x < 122; x += 4) r(x, 9, Q, Q, "#1c2330");
      [8, 6, 9, 5, 7, 4, 6, 3, 5, 2].forEach((v, i) => { const up = i % 3 !== 1, c = up ? "#34d27c" : "#ff5c68";
        r(72.25 + i * 5, 3.5 + v - 1, Q, 13 - v - 1.5, shade(c, -.2)); r(71 + i * 5, 3.5 + v, 3, 10 - v - 1.5, c); r(71 + i * 5, 3.5 + v, 3, Q, shade(c, .3)); });
    }
    if (room.theme === "auto") {    // generic video + social posters
      r(76, 3, 21, 12, "#e8e8ea"); r(77, 4, 19, 10, "#d81e29"); r(77, 4, 19, Q, "#ff5c66");
      for (let k = 0; k < 4; k++) r(84 + k, 6 + k * .5, 1, 6 - k, "#fff");
      r(100, 3, 24, 12, "#e8e8ea"); r(101, 4, 22, 10, "#1877f2"); r(101, 4, 22, Q, "#5aa0ff");
      r(110, 6, 3, 8, "#fff"); r(109, 8, 6, 1.5, "#fff"); r(112.5, 6, 2, 1, "#fff");
    }
    if (room.theme === "pong") {    // table-tennis banner
      r(58, 3, 74, 12, "#173f27"); r(59, 4, 72, 10, "#235f3a"); r(94.5, 4, 1, 10, "#e8e8e8"); r(59, 8.5, 72, Q, "#e8e8e8");
      r(70, 6, 2.5, 2.5, "#f4f5f7"); r(117, 9, 4, 3, "#d81e29"); r(121, 10, 2, 1, "#5e3b22");
    }
    if (room.theme === "fin") {     // safe + coin stacks
      r(78, 2.5, 16, 13, "#4a505b"); r(79, 3.5, 14, 11, "#5f6672"); r(79, 3.5, 14, Q, "#7c8592");
      r(84, 6.5, 4, 4, "#3a3f48"); r(85.5, 8, 1, 1, "#f5b80b"); r(91, 7, 1, 4, "#9aa0a8");
      [0, 1, 2, 3].forEach((i) => { const hh = 2 + i * 2; for (let k = 0; k < hh; k += 1) r(100 + i * 6, 14.5 - k - 1, 5, 1, k % 2 ? "#f5b80b" : "#d99a06"); });
    }
    // server rack (where data comes in) — top-right corner; LEDs blink faster while a courier is out
    const busyNet = (state.walkers[room.id] || []).length > 0;
    r(W - 16, 0.5, 14, TOP - 1, "#15181e"); r(W - 15, 1.5, 12, TOP - 3, "#2c313b"); r(W - 15, 1.5, 12, Q, "#454c59");
    for (let k = 0; k < 5; k++) { const y = 3 + k * 3.4;
      r(W - 14, y, 10, 2.4, "#1b1f27"); r(W - 14, y, 10, Q, "#3a414d");
      r(W - 13, y + 1, 4, Q, "#454c59");
      r(W - 7, y + 0.8, 1, 1, (Math.floor(tick / (busyNet ? 2 : 9)) + k) % 3 ? "#34d27c" : "#0f3a22");
      r(W - 5.5, y + 0.8, 1, 1, (Math.floor(tick / (busyNet ? 3 : 13)) + k * 2) % 4 ? "#f5b80b" : "#3a2a06"); }
    // window: night sky, moon, twinkling star, mullions and sill
    r(6.5, 2.5, 25, 13, "#8fa6c8"); r(7.5, 3.5, 23, 11, "#0e1a2e"); r(7.5, 3.5, 23, 3, "#13233d");
    r(25, 5, 3, 3, "#f4f0d8"); r(26, 5, 2, 1, "#0e1a2e");
    if (Math.sin(tick / 40) > 0) r(11, 6, Q, Q, "#fff"); if (Math.sin(tick / 33 + 2) > 0) r(16.5, 8, Q, Q, "#cfe0ff");
    r(18.5, 3.5, 1, 11, "#8fa6c8"); r(7.5, 8.5, 23, Q, "#8fa6c8"); r(6, 15, 26, 1.5, "#b8c6da");
    // potted plants
    [[W - 14, h - 16], [3, h - 16]].forEach(([x, y]) => {
      r(x + 1.5, y + 8, 9, 7, "#8a4b2a"); r(x + 1, y + 8, 10, 1.5, "#a85f37"); r(x + 1.5, y + 13.5, 9, 1.5, shade("#8a4b2a", -.3));
      [[0, 3, "#2f8f4e"], [7, 2, "#2f8f4e"], [3, -2, "#3fbf65"], [1, 0, "#36a85a"], [6, -1, "#36a85a"]].forEach(([dx, dy, c]) => {
        r(x + dx, y + dy, 5, 4, c); r(x + dx + 1, y + dy, 2, Q, shade(c, .3)); });
    });
    // desks + workers
    agents.forEach((a, i) => {
      const cx = 4 + (i % COLS) * CELL, cy = TOP + Math.floor(i / COLS) * ROW;
      const [sc, sl] = SCREEN[a.st] || SCREEN.idle;
      // desk: lit edge, front panel, drawer, legs
      r(cx + 3, cy + 12, 40, 3, "#a8723f"); r(cx + 3, cy + 12, 40, Q, "#c48a52"); r(cx + 3, cy + 15, 40, 4, "#7d5030"); r(cx + 3, cy + 18.5, 40, Q, "#5e3b22");
      r(cx + 31, cy + 15.5, 10, 3, "#6d4429"); r(cx + 35, cy + 16.5, 2, Q, "#c9a36a");
      r(cx + 5, cy + 19, 2.5, 6, "#5e3b22"); r(cx + 5, cy + 19, Q, 6, "#7d5030"); r(cx + 38.5, cy + 19, 2.5, 6, "#5e3b22");
      // monitor (screen faces us; the worker sits with their back to the camera)
      r(cx + 13.5, cy + 0.5, 19, 12, "#2a2d35"); r(cx + 14, cy + 1, 18, 11, "#c9ccd2"); r(cx + 14, cy + 1, 18, Q, "#eef0f3");
      r(cx + 15, cy + 2, 16, 8.5, sc); r(cx + 15, cy + 2, 16, Q, shade(sc, .25));
      if (a.st === "busy" || a.st === "online" || a.st === "error" || a.st === "link") {
        const k = calm ? 0 : tick;
        for (let l = 0; l < 4; l++) r(cx + 16.5, cy + 3.5 + l * 1.5, 3 + ((l * 5 + (a.st === "busy" ? Math.floor(k / 6) : 0)) % 10), Q, sl);
        r(cx + 26, cy + 3.5, 3.5, 3, shade(sc, .18)); r(cx + 26.5, cy + 5.5, 1, 1, sl); r(cx + 28, cy + 4.5, 1, 2, sl);
        if (a.st === "error" && Math.floor(k / 10) % 2) r(cx + 15, cy + 2, 16, 8.5, "#ff3b47");
      }
      r(cx + 22, cy + 12, 2, 1, "#9aa0a8"); r(cx + 20, cy + 12.5, 6, Q, "#7a8089");
      // keyboard, mouse, mug, folders
      r(cx + 17, cy + 14, 12, 1.5, "#d7dae0"); for (let k = 0; k < 5; k++) r(cx + 17.5 + k * 2.3, cy + 14.5, 1.5, Q, "#9aa0a8");
      r(cx + 31, cy + 13.5, 1.5, 2, "#e8e8ea");
      const mug = i % 2 ? "#e9e2d0" : "#d9a441"; r(cx + 6, cy + 9, 3, 3.5, mug); r(cx + 9, cy + 10, 1, 1.5, mug); r(cx + 6, cy + 9, 3, Q, "#3a2518");
      if (!calm && Math.floor(tick / 8 + i) % 3 === 0) r(cx + 7, cy + 7.5, Q, 1, "rgba(255,255,255,.5)");
      r(cx + 35, cy + 7, 2, 5, "#4e6fd8"); r(cx + 37, cy + 8, 2, 4, "#3fbf7f"); r(cx + 39, cy + 7.5, 2, 4.5, "#d9558a");
      r(cx + 35, cy + 7, 2, Q, "#8aa4ff"); r(cx + 37, cy + 8, 2, Q, "#7ff0b0");
      // chair (always), then the worker unless the desk is empty
      r(cx + 17, cy + 26, 12, 8, "#2a2d35"); r(cx + 17, cy + 26, 12, Q, "#3c404b"); r(cx + 22.5, cy + 27, 1, 6, "#22252c");
      r(cx + 22.5, cy + 34, 1, 1.5, "#555b66"); r(cx + 18, cy + 35.5, 10, 1, "#1c1e24");
      r(cx + 17.5, cy + 36.5, 1.5, 1, "#0e1014"); r(cx + 22.25, cy + 36.5, 1.5, 1, "#0e1014"); r(cx + 27, cy + 36.5, 1.5, 1, "#0e1014");
      if (a.st === "off" || a.st === "unknown") return;
      const bob = calm ? 0 : a.st === "busy" ? ((Math.floor(tick / 5) + i) % 2) * Q * 2 : a.st === "idle" && (Math.floor(tick / 30) + i) % 2 ? 1 : 0;
      const hy = cy + 17 + bob, sh = a.shirt;
      // shoulders + arms (sleeves), collar, shading fold
      r(cx + 16, hy + 7, 14, 8, sh); r(cx + 16, hy + 7, 14, Q, shade(sh, .2)); r(cx + 22.5, hy + 9, 1, 6, shade(sh, -.25));
      r(cx + 15, hy + 8, 1.5, 6, shade(sh, -.15)); r(cx + 29.5, hy + 8, 1.5, 6, shade(sh, -.15));
      if (a.st === "busy" && !calm) { const k = Math.floor(tick / 3) % 2; r(cx + 14.5, hy + 6 - k, 2, 3, sh); r(cx + 29.5, hy + 5 + k, 2, 3, sh); }
      r(cx + 20, hy + 6.5, 6, 1, shade(sh, .35));                                   // collar
      r(cx + 21, hy + 6, 4, 1.5, SKIN_D);                                            // neck
      // head from behind: hair with crown highlight, nape shading, ears
      r(cx + 19, hy, 8, 7.5, a.hair); r(cx + 18, hy + 1.5, 10, 5, a.hair);
      r(cx + 20, hy + 0.5, 4, 1, shade(a.hair, .35)); r(cx + 21, hy + 1.5, 2, Q, shade(a.hair, .5));
      r(cx + 19, hy + 6, 8, 1, shade(a.hair, -.3));
      r(cx + 17.5, hy + 3.5, 1, 2, SKIN); r(cx + 27.5, hy + 3.5, 1, 2, SKIN); r(cx + 17.5, hy + 5, 1, Q, SKIN_D); r(cx + 27.5, hy + 5, 1, Q, SKIN_D);
    });
    // couriers carrying data between the server rack and the desks
    (state.walkers[room.id] || []).forEach((w) => drawWalker(r, w, tick));
  }

  // ---------------------------------------------------------------- couriers
  // A courier leaves the server rack, walks down the right-hand aisle, along the gap under the desk's row,
  // up beside the desk, hands over a sheet (in: white), picks up the report (out: green) and walks back.
  const SPEED = 3;   // px per frame at 12 fps
  function routeTo(i) {
    const cx = 4 + (i % COLS) * CELL, cy = TOP + Math.floor(i / COLS) * ROW;
    const standX = cx + 35, gapY = cy + 47, start = [W - 6, TOP + 3];
    return [start, [W - 6, gapY], [standX, gapY], [standX, cy + 33]];
  }
  function spawn(roomId, idx, opts = {}) {
    if (calm) return;
    const list = state.walkers[roomId] || (state.walkers[roomId] = []);
    if (list.some((w) => w.idx === idx)) return;
    const pts = routeTo(idx);
    list.push({ idx, pts, seg: 0, pos: pts[0].slice(), dir: 1, wait: 0, delay: opts.delay || 0, carry: "in",
      shirt: opts.shirt || "#d81e29", hair: opts.hair || "#1b1b1f", agentId: opts.agentId });
  }
  function stepWalkers() {
    for (const [roomId, list] of Object.entries(state.walkers)) {
      for (const w of list) {
        if (w.delay > 0) { w.delay--; continue; }
        if (w.wait > 0) { if (w.hold) continue; if (--w.wait === 0) { w.dir = -1; w.carry = "out"; w.seg = w.pts.length - 1; } continue; }
        const target = w.dir > 0 ? w.pts[w.seg + 1] : w.pts[w.seg - 1];
        if (!target) continue;
        const dx = target[0] - w.pos[0], dy = target[1] - w.pos[1], d = Math.hypot(dx, dy);
        if (d <= SPEED) {
          w.pos = target.slice(); w.seg += w.dir;
          if (w.dir > 0 && w.seg === w.pts.length - 1) { w.wait = 18; ping(roomId, w.agentId); }
          if (w.dir < 0 && w.seg === 0) w.done = true;
        } else { w.pos[0] += (dx / d) * SPEED; w.pos[1] += (dy / d) * SPEED; w.face = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "r" : "l") : (dy > 0 ? "d" : "u"); }
      }
      state.walkers[roomId] = list.filter((w) => !w.done);
    }
  }
  function drawWalker(r, w, tick) {
    if (w.delay > 0) return;
    const x = Math.round(w.pos[0] * RES) / RES - 4, y = Math.round(w.pos[1] * RES) / RES;
    const moving = w.wait === 0, step = moving ? Math.floor(tick / 2) % 2 : 0, up = w.face === "u", left = w.face === "l";
    const sh = w.shirt, pants = "#2a3346", shoe = "#111318";
    r(x + 0.5, y - Q, 7, 1.5, "rgba(0,0,0,.35)");                                            // shadow
    // legs + shoes (alternate while walking)
    r(x + 1.5, y - 4.5, 2, 4.5 - step, pants); r(x + 4.5, y - 4.5, 2, 4.5 - (1 - step) * (moving ? 1 : 0), pants);
    r(x + 1, y - 1 - step, 2.5, 1, shoe); r(x + 4.5, y - 1 - (moving ? 1 - step : 0), 2.5, 1, shoe);
    // body with collar, lanyard badge and swinging arms
    r(x, y - 10.5, 8, 6.5, sh); r(x, y - 10.5, 8, Q, shade(sh, .25)); r(x + 3.5, y - 10, 1, 5.5, shade(sh, -.25));
    if (!up) { r(x + 2.5, y - 10.5, 3, 1, "#f4f5f7"); r(x + 3.5, y - 7.5, 1.5, 2, "#f5b80b"); }
    const sw = moving ? (step ? Q * 2 : -Q * 2) : 0;
    r(x - 1, y - 10 + sw, 1.5, 5, shade(sh, -.12)); r(x + 7.5, y - 10 - sw, 1.5, 5, shade(sh, -.12));
    r(x - 1, y - 5 + sw, 1.5, 1, SKIN); r(x + 7.5, y - 5 - sw, 1.5, 1, SKIN);
    // head
    r(x + 1, y - 17, 6, 6.5, SKIN); r(x + 1, y - 11, 6, Q, SKIN_D);
    if (up) { r(x + 0.5, y - 17.5, 7, 6, w.hair); r(x + 2, y - 17, 3, 1, shade(w.hair, .35)); }
    else {
      r(x + 0.5, y - 17.5, 7, 2.5, w.hair); r(x + 0.5, y - 15, 1, 2.5, w.hair); r(x + 6.5, y - 15, 1, 2.5, w.hair);
      r(x + 2, y - 17, 3, Q, shade(w.hair, .4));
      const blink = Math.floor(tick / 20) % 9 === 0;
      if (left) { r(x + 1.5, y - 13.5, 1, blink ? Q : 1, "#1b1b1f"); }
      else if (w.face === "r") { r(x + 5.5, y - 13.5, 1, blink ? Q : 1, "#1b1b1f"); }
      else { r(x + 2, y - 13.5, 1, blink ? Q : 1, "#1b1b1f"); r(x + 5, y - 13.5, 1, blink ? Q : 1, "#1b1b1f"); r(x + 3, y - 12, 2, Q, "#c0857a"); }
    }
    // the sheet: white going in, green report coming back; handed over during the pause
    const paper = w.carry === "in" ? "#f4f5f7" : w.fail ? "#ff8a90" : "#7dffb0";
    if (!(w.wait > 0 && w.wait < 10)) {
      const px = left ? x - 3.5 : x + 6;
      r(px, y - 9.5, 4, 5, paper); r(px, y - 9.5, 4, Q, shade(paper, -.15));
      for (let k = 0; k < 3; k++) r(px + 0.5, y - 8.5 + k * 1.2, 3 - (k === 2 ? 1 : 0), Q, w.carry === "in" ? "#9ba1ad" : "#1e8f4e");
    }
  }
  function ping(roomId, agentId) {
    const el = root.querySelector(`[data-stage="${roomId}"] [data-agent="${agentId}"] .bubble`);
    if (!el) return;
    el.classList.remove("ping"); void el.offsetWidth; el.classList.add("ping");
  }

  // ---------------------------------------------------------------- page
  const state = { rooms: {}, ages: {}, canvases: [], walkers: {}, sig: null };
  const sigOf = (a) => JSON.stringify([a.st, a.bubble, a.lines]);

  function renderShell(user) {
    root.innerHTML = `
      <header class="top">
        <div><h1>Dopdep Office</h1><div class="meta"><span>${esc(user.email)}</span><span id="upd">กำลังโหลด…</span></div></div>
        <nav><a href="${base}brain/">📚 ห้องสมุด</a> <a href="${base}portal/">พอร์ทัล</a> <a href="#" id="out">ออกจากระบบ</a></nav>
      </header>
      <div class="legend">${["busy", "online", "idle", "off", "error"].map((k) => `<span class="pill ${ST[k].tone}">${ST[k].th}</span>`).join("")}</div>
      <section class="rooms">${ROOMS.map((rm) => `
        <article class="card room" data-room="${rm.id}">
          <div class="room-head"><h2>${rm.icon} ${rm.title}</h2><span class="room-stat" data-stat="${rm.id}"></span></div>
          <div class="stage" data-stage="${rm.id}"><canvas></canvas><div class="bubbles"></div></div>
          <p class="room-note muted" data-note="${rm.id}"></p>
        </article>`).join("")}</section>
      <div class="sheet-back" hidden></div>
      <aside class="sheet" hidden role="dialog" aria-modal="true"></aside>`;
    root.querySelector("#out").addEventListener("click", (e) => { e.preventDefault(); signOut(); });
    root.querySelector(".sheet-back").addEventListener("click", closeSheet);
  }

  function layoutRoom(rm) {
    const data = state.rooms[rm.id] || { agents: [] };
    const stage = root.querySelector(`[data-stage="${rm.id}"]`);
    const cv = stage.querySelector("canvas");
    const H = roomH(data.agents.length);
    cv.width = W * RES; cv.height = H * RES; stage.style.aspectRatio = `${W} / ${H}`;
    const bub = stage.querySelector(".bubbles");
    bub.innerHTML = data.agents.map((a, i) => {
      const cx = 4 + (i % COLS) * CELL, cy = TOP + Math.floor(i / COLS) * ROW;
      return `<button class="worker" data-agent="${a.id}" style="left:${((cx + 3) / W) * 100}%;top:${(cy / H) * 100}%;width:${(40 / W) * 100}%;height:${(40 / H) * 100}%"
                aria-label="${esc(a.name)}: ${esc(ST[a.st].th)}">
                <span class="bubble ${ST[a.st].tone}">${esc(a.bubble)}</span><span class="tag">${esc(a.name)}</span></button>`;
    }).join("");
    bub.querySelectorAll(".worker").forEach((b) => b.addEventListener("click", () => openSheet(data.agents.find((a) => a.id === b.dataset.agent))));
    const note = root.querySelector(`[data-note="${rm.id}"]`), stat = root.querySelector(`[data-stat="${rm.id}"]`);
    stat.innerHTML = data.stat || "";
    const age = state.ages[rm.id];
    note.textContent = data.note || (age != null && age > 15 ? `ข้อมูลล่าสุด ${age} นาทีที่แล้ว — คอมอาจปิดอยู่` : "");
    return { rm, ctx: cv.getContext("2d"), agents: data.agents };
  }

  function openSheet(a) {
    if (!a) return;
    const sh = root.querySelector(".sheet"), back = root.querySelector(".sheet-back");
    sh.innerHTML = `
      <div class="sheet-head"><div><b>${esc(a.name)}</b><div class="muted">${a.role}</div></div><span class="pill ${ST[a.st].tone}">${ST[a.st].th}</span></div>
      <dl>${a.lines.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join("")}</dl>
      ${(a.cmds || []).length ? `<div class="cmds">${a.cmds.map((c) => `<button type="button" class="cmdbtn" data-cmd="${c.id}">${esc(c.label)}</button>`).join("")}</div><div class="cmd-status muted" aria-live="polite"></div>` : `<div class="cmd muted">ไม่มีคำสั่งสำหรับโต๊ะนี้</div>`}
      <div class="links">${a.links.map((l, i) => `<a class="${i ? "" : "primary"}" href="${l.href}">${esc(l.label)}</a>`).join("")}<button type="button" class="close">ปิด</button></div>`;
    sh.hidden = back.hidden = false;
    requestAnimationFrame(() => { sh.classList.add("open"); back.classList.add("open"); });
    sh.querySelector(".close").addEventListener("click", closeSheet);
    sh.querySelectorAll(".cmdbtn").forEach((b) => b.addEventListener("click", () => sendCommand(a, a.cmds.find((c) => c.id === b.dataset.cmd), b)));
    sh.querySelector(".close").focus();
  }

  // ---------------------------------------------------------------- commands
  // Queue a row in office_commands; a courier carries it to the desk and waits there while the PC works,
  // then walks the result back (green = done, red = failed/rejected).
  const cmdStatus = (t, cls) => { const el = root.querySelector(".sheet .cmd-status"); if (el) { el.className = "cmd-status " + (cls || "muted"); el.textContent = t; } };
  function toast(text, bad) {
    const t = document.createElement("div");
    t.className = "toast" + (bad ? " bad" : ""); t.textContent = text; document.body.appendChild(t);
    requestAnimationFrame(() => t.classList.add("show"));
    setTimeout(() => { t.classList.remove("show"); setTimeout(() => t.remove(), 300); }, 5000);
  }
  async function sendCommand(a, cmd, btn) {
    if (!cmd || (cmd.confirm && !confirm(cmd.confirm))) return;
    const btns = root.querySelectorAll(".sheet .cmdbtn"); btns.forEach((b) => (b.disabled = true));
    cmdStatus("กำลังส่งคำสั่ง…");
    const { data, error } = await sb.from("office_commands").insert({ room: a.room, agent: a.id, command: cmd.id }).select("id").single();
    if (error || !data) { cmdStatus("ส่งคำสั่งไม่สำเร็จ: " + ((error && error.message) || ""), "neg"); btns.forEach((b) => (b.disabled = false)); return; }
    const idx = (state.rooms[a.room].agents || []).findIndex((x) => x.id === a.id);
    const list = state.walkers[a.room] || (state.walkers[a.room] = []);
    const old = list.find((w) => w.idx === idx); if (old) old.done = true;
    if (!calm) { list.splice(list.indexOf(old), old ? 1 : 0); spawn(a.room, idx, { agentId: a.id }); }
    const courier = (state.walkers[a.room] || []).find((w) => w.idx === idx);
    if (courier) { courier.hold = true; courier.shirt = "#2f6fd8"; }
    cmdStatus(`ส่ง "${cmd.label}" แล้ว · รอคอมรับงาน…`);
    const t0 = Date.now();
    for (;;) {
      await new Promise((ok) => setTimeout(ok, 3000));
      const { data: row } = await sb.from("office_commands").select("status, result").eq("id", data.id).single();
      const st = row && row.status;
      if (st === "running") cmdStatus(`กำลังทำ "${cmd.label}"…`);
      if (st === "done" || st === "failed" || st === "rejected") {
        const bad = st !== "done";
        if (courier) { courier.hold = false; courier.fail = bad; }
        cmdStatus(row.result || st, bad ? "neg" : "pos");
        toast(`${a.name}: ${row.result || st}`, bad);
        btns.forEach((b) => (b.disabled = false));
        if (!bad) setTimeout(load, 1500);
        return;
      }
      if (Date.now() - t0 > 50 * 60000) {
        if (courier) { courier.hold = false; courier.fail = true; }
        cmdStatus("ยังไม่มีผลตอบกลับ — คอมอาจปิดอยู่ หรือโปรแกรม office_agent ไม่ได้รัน", "neg");
        btns.forEach((b) => (b.disabled = false));
        return;
      }
    }
  }
  function closeSheet() {
    const sh = root.querySelector(".sheet"), back = root.querySelector(".sheet-back");
    sh.classList.remove("open"); back.classList.remove("open");
    setTimeout(() => { sh.hidden = back.hidden = true; }, 220);
  }
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeSheet(); });

  async function load() {
    const get = async (id) => {
      const { data, error } = await sb.from("trade_state").select("summary, updated_at").eq("id", id).single();
      if (error || !data) return null;
      state.ages[id === "demo" ? "trade" : id] = Math.round((Date.now() - new Date(data.updated_at).getTime()) / 60000);
      return data;
    };
    const [demo, auto, off] = await Promise.all([get("demo").catch(() => null), get("automation").catch(() => null), get("office").catch(() => null)]);
    state.rooms.trade = tradeRoom(demo);
    state.rooms.automation = autoRoom(auto, off);
    Object.assign(state.rooms, staticRooms);
    ROOMS.forEach((rm) => (state.rooms[rm.id].agents || []).forEach((a) => { a.room = rm.id; }));
    state.canvases = ROOMS.map(layoutRoom);
    // send a courier to every desk whose data changed since the last refresh; on first load, to the busy ones
    const first = !state.sig, sig = {};
    ROOMS.forEach((rm) => (state.rooms[rm.id].agents || []).forEach((a, i) => {
      sig[a.id] = sigOf(a);
      const changed = first ? a.st === "busy" || a.st === "error" : state.sig[a.id] !== sig[a.id];
      if (changed && a.st !== "off" && a.st !== "unknown") spawn(rm.id, i, { agentId: a.id, delay: (i % 6) * 14 });
    }));
    state.sig = sig;
    root.querySelector("#upd").textContent = "อัปเดต " + new Date().toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" });
  }

  let tick = 0;
  function loop() {
    stepWalkers();
    state.canvases.forEach((c) => paint(c.ctx, c.rm, c.agents, tick));
    tick++;
    if (!calm) setTimeout(() => requestAnimationFrame(loop), 1000 / 12);
  }

  (async () => {
    const user = await requireAdmin(root);
    renderShell(user);
    await load();
    loop();
    if (calm) setInterval(() => state.canvases.forEach((c) => paint(c.ctx, c.rm, c.agents, 0)), 60000);
    setInterval(load, 60000);
    // ?demo=1 : send a courier to a random working desk every few seconds, to preview the animation
    if (/[?&]demo=1/.test(location.search)) setInterval(() => {
      const rm = ROOMS[Math.floor(Math.random() * ROOMS.length)], ag = (state.rooms[rm.id] || {}).agents || [];
      const ok = ag.map((a, i) => [a, i]).filter(([a]) => a.st !== "off" && a.st !== "unknown");
      if (ok.length) { const [a, i] = ok[Math.floor(Math.random() * ok.length)]; spawn(rm.id, i, { agentId: a.id }); }
    }, 2500);
  })();
})();
