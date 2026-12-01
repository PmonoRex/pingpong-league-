// ห้องสมุด (Second Brain): notes mirrored from D:\AFFI\brain by tools/office_agent.py (table brain_docs, read-only here)
// plus an idea inbox (table brain_ideas) the owner can type into from the phone.
(function () {
  const { sb, esc, requireAdmin, signOut } = window.Trade;
  const root = document.getElementById("root");
  const base = new URL("..", document.currentScript.src).href;
  const TAGS = ["รอดได้ถ้ารู้", "Affiliate", "เทรด", "ช่องนอนหลับ", "เว็บ", "อื่นๆ"];
  const state = { docs: [], ideas: [], q: "", area: "", tag: "", open: null };

  // ---------------------------------------------------------------- tiny markdown (escape first, then format)
  function inline(s) {
    return esc(s)
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\[\[([\w-]+)(?:\|([^\]]+))?\]\]/g, (_, slug, label) => {   // Obsidian wikilink
        const d = state.docs.find((x) => x.slug === slug);
        return `<a href="#doc=${slug}">${label || esc(d ? d.title : slug)}</a>`;
      })
      .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, href) => {
        const doc = href.match(/^([\w-]+)\.md$/);
        if (doc) return `<a href="#doc=${doc[1]}">${t}</a>`;
        if (/^https?:\/\//.test(href)) return `<a href="${href}" target="_blank" rel="noopener">${t}</a>`;
        return t;
      })
      .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>');
  }
  function md(src) {
    const out = [], lines = src.replace(/\r/g, "").split("\n");
    let list = false, table = null;
    const closeList = () => { if (list) { out.push("</ul>"); list = false; } };
    const closeTable = () => {
      if (!table) return;
      const [head, ...rows] = table.filter((r) => !/^\s*\|?\s*:?-{2,}/.test(r));
      const cells = (r) => r.trim().replace(/^\||\|$/g, "").split("|").map((c) => inline(c.trim()));
      out.push(`<div class="tbl"><table><thead><tr>${cells(head).map((c) => `<th>${c}</th>`).join("")}</tr></thead><tbody>${
        rows.map((r) => `<tr>${cells(r).map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
      table = null;
    };
    for (const line of lines) {
      if (/^\s*\|/.test(line)) { closeList(); (table = table || []).push(line); continue; }
      closeTable();
      let m;
      if ((m = line.match(/^(#{1,3})\s+(.*)/))) { closeList(); out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`); }
      else if ((m = line.match(/^\s*[-*]\s+\[( |x)\]\s+(.*)/i))) {
        if (!list) { out.push("<ul>"); list = true; }
        out.push(`<li class="task${m[1].trim() ? " ok" : ""}">${inline(m[2])}</li>`);
      } else if ((m = line.match(/^\s*(?:[-*]|\d+\.)\s+(.*)/))) {
        if (!list) { out.push("<ul>"); list = true; }
        out.push(`<li>${inline(m[1])}</li>`);
      } else if (!line.trim()) closeList();
      else { closeList(); out.push(`<p>${inline(line)}</p>`); }
    }
    closeList(); closeTable();
    return out.join("");
  }

  // ---------------------------------------------------------------- search
  const norm = (s) => String(s || "").toLowerCase();
  function matches() {
    const words = norm(state.q).split(/\s+/).filter(Boolean);
    return state.docs
      .filter((d) => !state.area || d.area === state.area)
      .map((d) => {
        d.plain = d.plain || d.body.replace(/[#*`|>]+/g, " ").replace(/\[\[([\w-]+)(?:\|([^\]]+))?\]\]/g, (_, s, l) => l || s).replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/-{3,}/g, " ");
        const hay = norm(d.title + " " + d.plain);
        if (!words.every((w) => hay.includes(w))) return null;
        let snip = "";
        if (words.length) {
          const i = norm(d.plain).indexOf(words[0]);
          if (i >= 0) snip = d.plain.slice(Math.max(0, i - 40), i + 90).replace(/\s+/g, " ").trim();
        }
        const score = words.reduce((n, w) => n + (norm(d.title).includes(w) ? 5 : 0) + hay.split(w).length - 1, 0);
        return { d, snip, score };
      })
      .filter(Boolean)
      .sort((a, b) => (state.q ? b.score - a.score : 0) || a.d.order - b.d.order);
  }
  const mark = (html) => {
    const words = norm(state.q).split(/\s+/).filter((w) => w.length > 1);
    if (!words.length) return html;
    const re = new RegExp("(" + words.map((w) => esc(w).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")", "gi");
    return html.replace(/(<[^>]+>)|([^<]+)/g, (m0, tag, text) => tag || text.replace(re, "<mark>$1</mark>"));
  };

  // ---------------------------------------------------------------- render
  function shell(user) {
    root.innerHTML = `
      <header class="top">
        <div><h1>ห้องสมุด</h1><div class="meta"><span>Second Brain · ความรู้ทุกระบบ</span><span id="upd"></span></div></div>
        <nav><a href="${base}office/">ออฟฟิศ</a> <a href="${base}portal/">พอร์ทัล</a> <a href="#" id="out">ออกจากระบบ</a></nav>
      </header>
      <div class="brain">
        <div class="side">
          <section class="card">
            <h2>จดไอเดีย</h2>
            <form id="idea">
              <textarea name="text" maxlength="2000" placeholder="คิดอะไรได้ พิมพ์ไว้เลย… เดี๋ยวคอมดึงไปเก็บใน ideas.md"></textarea>
              <div class="chips" id="tags">${TAGS.map((t) => `<button type="button" class="chip" aria-pressed="false" data-tag="${esc(t)}">${esc(t)}</button>`).join("")}</div>
              <div class="idea-row"><span class="msg" id="imsg"></span><button class="primary" type="submit">บันทึก</button></div>
            </form>
            <ul class="ideas" id="ideas"></ul>
          </section>
        </div>
        <div class="main">
          <section class="card" id="list">
            <h2>ค้นในสมุด</h2>
            <input type="search" id="q" placeholder="เช่น Gemini, คิว, เหมย, บั๊ก" autocomplete="off">
            <div class="chips" id="areas"></div>
            <ul class="docs" id="docs"></ul>
          </section>
          <section class="card doc" id="doc" hidden></section>
        </div>
      </div>`;
    root.querySelector("#out").addEventListener("click", (e) => { e.preventDefault(); signOut(); });
    root.querySelector("#q").addEventListener("input", (e) => { state.q = e.target.value; drawList(); });
    root.querySelector("#tags").addEventListener("click", (e) => {
      const b = e.target.closest("[data-tag]"); if (!b) return;
      state.tag = state.tag === b.dataset.tag ? "" : b.dataset.tag;
      root.querySelectorAll("#tags .chip").forEach((c) => c.setAttribute("aria-pressed", String(c.dataset.tag === state.tag)));
    });
    root.querySelector("#idea").addEventListener("submit", saveIdea);
    root.querySelector("#ideas").addEventListener("click", ideaAction);
    root.querySelector("#areas").addEventListener("click", (e) => {
      const b = e.target.closest("[data-area]"); if (!b) return;
      state.area = state.area === b.dataset.area ? "" : b.dataset.area; drawList();
    });
    addEventListener("hashchange", route);
  }

  function drawList() {
    const areas = [...new Set(state.docs.map((d) => d.area).filter(Boolean))];
    root.querySelector("#areas").innerHTML = areas.map((a) =>
      `<button type="button" class="chip" data-area="${esc(a)}" aria-pressed="${a === state.area}">${esc(a)}</button>`).join("");
    const hits = matches();
    root.querySelector("#docs").innerHTML = hits.length ? hits.map(({ d, snip }) => `
      <li><a href="#doc=${encodeURIComponent(d.slug)}" aria-current="${d.slug === state.open}">
        <span class="area">${esc(d.area || "")}</span><b>${mark(esc(d.title))}</b>
        ${snip ? `<span class="snip">…${mark(esc(snip))}…</span>` : ""}</a></li>`).join("")
      : `<li class="empty">${state.docs.length ? "ไม่พบ ลองคำอื่น" : "ยังไม่มีบันทึก — รอคอมส่งขึ้นมา (ทุก 5 นาที)"}</li>`;
  }

  function route() {
    const slug = decodeURIComponent((location.hash.match(/doc=([^&]+)/) || [])[1] || "");
    const d = state.docs.find((x) => x.slug === slug);
    state.open = d ? slug : null;
    const box = root.querySelector("#doc"), list = root.querySelector("#list");
    if (!d) { box.hidden = true; list.hidden = false; drawList(); return; }
    box.innerHTML = `<a class="back" href="#">← กลับไปรายการ</a>
      <div class="md"><div class="meta">${esc(d.area || "")} · อัปเดต ${new Date(d.updated_at).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</div>${mark(md(d.body))}</div>`;
    box.hidden = false;
    if (matchMedia("(max-width: 899px)").matches) list.hidden = true;   // phone: one column at a time
    else { list.hidden = false; drawList(); }
    box.scrollIntoView({ block: "start" });
  }

  function drawIdeas() {
    const st = { new: "รอคอมดึงไป", synced: "อยู่ใน ideas.md แล้ว", done: "ทำแล้ว" };
    root.querySelector("#ideas").innerHTML = state.ideas.map((i) => `
      <li class="${i.status}"><div class="t">${i.tag ? `<span class="pill">${esc(i.tag)}</span> ` : ""}${esc(i.text)}</div>
        <div class="m"><span>${new Date(i.created_at).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · ${st[i.status]}</span>
        ${i.status !== "done" ? `<button type="button" data-done="${i.id}">ทำแล้ว</button>` : `<button type="button" data-del="${i.id}">ลบ</button>`}</div></li>`).join("");
  }

  async function saveIdea(e) {
    e.preventDefault();
    const f = e.target, text = f.text.value.trim(), msg = root.querySelector("#imsg");
    if (!text) { msg.textContent = "พิมพ์ไอเดียก่อน"; return; }
    f.querySelector("button[type=submit]").disabled = true;
    const { error } = await sb.from("brain_ideas").insert({ text, tag: state.tag || null });
    f.querySelector("button[type=submit]").disabled = false;
    if (error) { msg.textContent = "บันทึกไม่ได้: " + error.message; return; }
    f.text.value = ""; msg.textContent = "บันทึกแล้ว ✓";
    setTimeout(() => (msg.textContent = ""), 2500);
    await loadIdeas();
  }

  async function ideaAction(e) {
    const done = e.target.closest("[data-done]"), del = e.target.closest("[data-del]");
    if (done) await sb.from("brain_ideas").update({ status: "done" }).eq("id", done.dataset.done);
    else if (del) { if (!confirm("ลบไอเดียนี้?")) return; await sb.from("brain_ideas").delete().eq("id", del.dataset.del); }
    else return;
    await loadIdeas();
  }

  // ---------------------------------------------------------------- data
  async function loadDocs() {
    const { data, error } = await sb.from("brain_docs").select("slug,title,area,body,updated_at");
    if (error) { root.querySelector("#upd").textContent = "โหลดไม่ได้: " + error.message; return; }
    const first = ["Home", "todo", "Journal", "ideas", "timeline"];
    state.docs = (data || []).map((d) => ({ ...d, order: first.includes(d.slug) ? first.indexOf(d.slug) : 10 }))
      .sort((a, b) => a.order - b.order || a.title.localeCompare(b.title, "th"));
    const newest = Math.max(0, ...state.docs.map((d) => Date.parse(d.updated_at)));
    root.querySelector("#upd").textContent = `${state.docs.length} บันทึก` + (newest ? ` · ล่าสุด ${new Date(newest).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : "");
    route();
  }
  async function loadIdeas() {
    const { data } = await sb.from("brain_ideas").select("id,text,tag,status,created_at").order("created_at", { ascending: false }).limit(30);
    state.ideas = data || [];
    drawIdeas();
  }

  (async () => {
    const user = await requireAdmin(root);
    shell(user);
    await Promise.all([loadDocs(), loadIdeas()]);
  })();
})();
