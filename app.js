// Video grid: reads data/videos.json (refreshed every hour by the GitHub
// workflow) and sorts it by newest, most viewed or most engagement.
(() => {
  const grid = document.getElementById("yt-cards");
  const more = document.getElementById("yt-more");
  const sum = document.getElementById("yt-sum");
  const buttons = [...document.querySelectorAll("[data-sort]")];
  if (!grid) return;

  const PAGE = 12;
  const MIN_VIEWS_FOR_ENGAGEMENT = 1000; // a few views with one like would top the list otherwise
  const GENERIC = /^(explore|اكسبلور|اكسبلوور|fyp|foryou|viral|trending|shorts|reels|kuwait|الكويت|q8|kw|explorepage|ترند|كويت|food|kuwaitfood|contentmaker|التغطيه)$/i;
  const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
  const dateFmt = new Intl.DateTimeFormat("ar-u-nu-latn", { day: "numeric", month: "long", year: "numeric" });

  let videos = [];
  let sort = "new";
  let shown = PAGE;

  const titleOf = (v, overrides) => {
    if (overrides[v.id]?.title) return overrides[v.id].title;
    const plain = v.title.replace(/#\S+/g, "").replace(/[⁦-⁩‪-‮]/g, "").replace(/\s+/g, " ").trim();
    if (plain.replace(/[^\p{L}\p{N}]/gu, "").length >= 3) return plain;
    const tags = (v.title.match(/#[^\s#]+/g) || []).map((t) => t.slice(1).replace(/_/g, " ")).filter((t) => !GENERIC.test(t));
    return tags.slice(0, 3).join(" · ") || "فيديو من الكويت";
  };

  const sorted = () => {
    const list = [...videos];
    if (sort === "views") return list.sort((a, b) => b.views - a.views);
    if (sort === "eng") {
      const ok = list.filter((v) => v.views >= MIN_VIEWS_FOR_ENGAGEMENT).sort((a, b) => b.engagement - a.engagement);
      return ok.concat(list.filter((v) => v.views < MIN_VIEWS_FOR_ENGAGEMENT).sort((a, b) => b.engagement - a.engagement));
    }
    return list.sort((a, b) => new Date(b.date) - new Date(a.date));
  };

  const tagFor = (v) => {
    if (sort === "views") return `<span class="tag">${compact.format(v.views)} مشاهدة</span>`;
    if (sort === "eng") return `<span class="tag y">تفاعل ${v.engagement}%</span>`;
    return Date.now() - new Date(v.date) < 7 * 864e5 ? `<span class="tag">جديد</span>` : "";
  };

  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  const card = (v) => `
    <article class="card" data-id="${v.id}">
      <div class="bg" style="background-image:url(https://i.ytimg.com/vi/${v.id}/oardefault.jpg),url(https://i.ytimg.com/vi/${v.id}/hqdefault.jpg)">
        ${tagFor(v)}
        <button type="button" class="play" aria-label="شغّل: ${esc(v.label)}"></button>
      </div>
      <div class="body">
        <h3>${esc(v.label)}</h3>
        <div class="meta">
          <span><b dir="ltr">${compact.format(v.views)}</b> مشاهدة</span>
          <span><b dir="ltr">${compact.format(v.likes)}</b> لايك</span>
          <span><b dir="ltr">${compact.format(v.comments)}</b> تعليق</span>
        </div>
        <small>${v.date ? dateFmt.format(new Date(v.date)) : ""}</small>
      </div>
    </article>`;

  const render = () => {
    const list = sorted();
    grid.innerHTML = list.slice(0, shown).map(card).join("");
    more.hidden = shown >= list.length;
  };

  buttons.forEach((b) => b.addEventListener("click", () => {
    sort = b.dataset.sort;
    shown = PAGE;
    buttons.forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", x === b); });
    render();
  }));

  more.addEventListener("click", () => { shown += PAGE; render(); });

  // Plays in place; only one video at a time.
  grid.addEventListener("click", (e) => {
    const btn = e.target.closest(".play");
    if (!btn) return;
    grid.querySelectorAll(".card.playing").forEach((c) => {
      c.classList.remove("playing");
      c.querySelector("iframe")?.remove();
    });
    const c = btn.closest(".card");
    c.classList.add("playing");
    c.querySelector(".bg").insertAdjacentHTML("beforeend",
      `<iframe src="https://www.youtube.com/embed/${c.dataset.id}?autoplay=1&rel=0&playsinline=1" title="فيديو" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`);
  });

  Promise.all([
    fetch("data/videos.json", { cache: "no-cache" }).then((r) => r.json()),
    fetch("data/overrides.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
  ]).then(([data, overrides]) => {
    videos = data.videos
      .filter((v) => !overrides[v.id]?.hidden)
      .map((v) => ({ ...v, label: titleOf(v, overrides) }));
    if (sum) sum.textContent = `${videos.length} فيديو · ${compact.format(data.totals.views)} مشاهدة على يوتيوب · آخر تحديث ${new Intl.DateTimeFormat("ar-u-nu-latn", { dateStyle: "medium", timeStyle: "short" }).format(new Date(data.updated))}`;
    render();
  }).catch(() => {
    grid.innerHTML = `<p>الفيديوهات موجودة على <a href="https://www.youtube.com/@kassar_reviews">قناة اليوتيوب</a>.</p>`;
    more.hidden = true;
  });
})();
