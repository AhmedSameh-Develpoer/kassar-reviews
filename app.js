// Video carousel: reads data/videos.json (refreshed every hour by the GitHub
// workflow), sorts it by newest, most viewed or most engagement (likes first,
// then comments) and shows every video in a loop: the middle one big, three
// smaller on each side. Only the nine around the middle are in the page.
(() => {
  const flow = document.getElementById("yt-flow");
  if (!flow) return;
  const sum = document.getElementById("yt-sum");
  const prog = document.getElementById("yt-prog");
  const count = document.getElementById("yt-count");
  const buttons = [...document.querySelectorAll("[data-sort]")];

  const SIDE = 4;
  const GENERIC = /^(explore|اكسبلور|اكسبلوور|fyp|foryou|viral|trending|shorts|reels|kuwait|الكويت|كويت|q8|kw|explorepage|ترند|food|kuwaitfood|contentmaker|التغطيه)$/i;
  const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
  const mobile = () => innerWidth < 760;
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  const titleOf = (v, overrides) => {
    if (overrides[v.id]?.title) return overrides[v.id].title;
    const plain = v.title.replace(/#\S+/g, "").replace(/[⁦-⁩‪-‮]/g, "").replace(/\s+/g, " ").trim();
    if (plain.replace(/[^\p{L}\p{N}]/gu, "").length >= 3) return plain;
    const tags = (v.title.match(/#[^\s#]+/g) || []).map((t) => t.slice(1).replace(/_/g, " ")).filter((t) => !GENERIC.test(t));
    return tags.slice(0, 2).join(" · ") || "فيديو من الكويت";
  };

  const sorters = {
    new: (a, b) => new Date(b.date) - new Date(a.date),
    views: (a, b) => b.views - a.views,
    eng: (a, b) => b.likes - a.likes || b.comments - a.comments,
  };

  let videos = [];
  let list = [];
  let maxLikes = 1;
  let sort = "new";
  let pos = 0; // keeps counting past the end, so the loop never jumps back
  const at = (p) => ((p % list.length) + list.length) % list.length;

  const slideHtml = (p) => {
    const i = at(p), v = list[i];
    const badge = sort === "new"
      ? (Date.now() - new Date(v.date) < 7 * 864e5 ? `<span class="new">جديد</span>` : "")
      : `<span class="rank">#${i + 1}</span>`;
    const big = sort === "eng" ? `${compact.format(v.likes)}<small>لايك</small>` : `${compact.format(v.views)}<small>مشاهدة</small>`;
    const small = sort === "eng"
      ? `<span><b>${compact.format(v.comments)}</b> تعليق</span><span><b>${compact.format(v.views)}</b> مشاهدة</span>`
      : `<span><b>${compact.format(v.likes)}</b> لايك</span><span><b>${compact.format(v.comments)}</b> تعليق</span>`;
    return `<div class="slide" data-p="${p}" style="background-image:url(https://i.ytimg.com/vi/${v.id}/oardefault.jpg)">${badge}
      <button type="button" class="play" aria-label="شغّل: ${esc(v.label)}">▶</button>
      <div class="info"><div class="v">${big}</div><div class="t">${esc(v.label)}</div>
        <div class="s more">${small}</div>
        ${sort === "eng" ? `<div class="lk more"><i style="width:${(v.likes / maxLikes) * 100}%"></i></div>` : ""}
      </div></div>`;
  };

  // RTL: the next video comes in from the left.
  const place = (s) => {
    const gap = mobile() ? 150 : 250;
    const d = +s.dataset.p - pos, a = Math.abs(d);
    const scale = a === 0 ? 1 : a === 1 ? 0.74 : a === 2 ? 0.56 : 0.45;
    const x = -Math.sign(d) * (a === 0 ? 0 : gap + (a - 1) * gap * 0.62);
    s.style.transform = `translateX(${x}px) scale(${scale})`;
    s.style.opacity = a > 3 ? 0 : a === 0 ? 1 : a === 1 ? 0.92 : 0.6;
    s.style.filter = a ? `brightness(${a === 1 ? 0.8 : 0.6}) saturate(.85)` : "none";
    s.style.zIndex = 20 - a;
    s.style.pointerEvents = a > 3 ? "none" : "";
    s.classList.toggle("on", a === 0);
    if (a !== 0) s.querySelector("iframe")?.remove();
  };

  const layout = () => {
    if (!list.length) return;
    const keep = new Set();
    for (let p = pos - SIDE; p <= pos + SIDE; p++) keep.add(p);
    flow.querySelectorAll(".slide").forEach((s) => { if (!keep.has(+s.dataset.p)) s.remove(); });
    const have = new Set([...flow.querySelectorAll(".slide")].map((s) => +s.dataset.p));
    for (const p of keep) {
      if (have.has(p)) continue;
      flow.insertAdjacentHTML("beforeend", slideHtml(p));
      const s = flow.lastElementChild;
      s.style.transition = "none";
      place(s);
      s.offsetWidth;
      s.style.transition = "";
    }
    flow.querySelectorAll(".slide").forEach(place);
    prog.style.width = ((at(pos) + 1) / list.length) * 100 + "%";
    count.textContent = `${at(pos) + 1} من ${list.length}`;
  };
  const go = (p) => { pos = p; layout(); };

  const build = () => {
    list = [...videos].sort(sorters[sort]);
    maxLikes = Math.max(1, ...list.map((v) => v.likes));
    flow.innerHTML = "";
    pos = 0;
    layout();
  };

  flow.addEventListener("click", (e) => {
    const s = e.target.closest(".slide");
    if (!s) return;
    const p = +s.dataset.p;
    if (p !== pos) return go(p);
    if (e.target.closest(".play") && !s.querySelector("iframe")) {
      s.insertAdjacentHTML("beforeend",
        `<iframe src="https://www.youtube.com/embed/${list[at(p)].id}?autoplay=1&rel=0&playsinline=1" title="فيديو" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`);
    }
  });
  document.getElementById("yt-prev").addEventListener("click", () => go(pos - 1));
  document.getElementById("yt-next").addEventListener("click", () => go(pos + 1));
  flow.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") go(pos + 1);
    if (e.key === "ArrowRight") go(pos - 1);
  });
  let startX = null;
  flow.addEventListener("pointerdown", (e) => { startX = e.clientX; });
  flow.addEventListener("pointerup", (e) => {
    if (startX == null) return;
    const dx = e.clientX - startX;
    startX = null;
    if (Math.abs(dx) > 40) go(pos + (dx > 0 ? 1 : -1));
  });
  addEventListener("resize", () => flow.querySelectorAll(".slide").forEach(place));

  buttons.forEach((b) => b.addEventListener("click", () => {
    sort = b.dataset.sort;
    buttons.forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", x === b); });
    build();
  }));

  Promise.all([
    fetch("data/videos.json", { cache: "no-cache" }).then((r) => r.json()),
    fetch("data/overrides.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
  ]).then(([data, overrides]) => {
    videos = data.videos
      .filter((v) => !overrides[v.id]?.hidden)
      .map((v) => ({ ...v, label: titleOf(v, overrides) }));
    sum.textContent = `${videos.length} فيديو · ${compact.format(data.totals.views)} مشاهدة على يوتيوب · بتتحدث كل ساعة`;
    build();
  }).catch(() => {
    flow.innerHTML = `<p style="text-align:center">الفيديوهات موجودة على <a href="https://www.youtube.com/@kassar_reviews">قناة اليوتيوب</a>.</p>`;
  });
})();
