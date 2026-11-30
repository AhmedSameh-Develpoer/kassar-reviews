// Pulls every upload from the YouTube channel with its views, likes and
// comments, and writes data/videos.json for the site.
//   node scripts/update-youtube.mjs
//
// Three ways in, best first:
// 1. YT_API_KEY set (GitHub secret): the official Data API, exact numbers for
//    every video, about 10 quota units a run out of 10,000 a day.
// 2. The public watch pages: exact numbers, but YouTube blocks them from
//    cloud servers such as GitHub's, so this mostly works on a home PC.
// 3. The channel listing + RSS feed: always reachable. Views for every video
//    (rounded past 1K), exact views and likes for the newest 15; numbers it
//    can't see are kept from the last good run.
import { readFile, writeFile } from "node:fs/promises";

const CHANNEL_ID = "UCIEYqnr2ahSVLdsI8jTkL2Q"; // youtube.com/@kassar_reviews
const UPLOADS = "UU" + CHANNEL_ID.slice(2);
const OUT = new URL("../data/videos.json", import.meta.url);
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const HEADERS = { "user-agent": UA, "accept-language": "en-US,en;q=0.9", cookie: "CONSENT=YES+1; SOCS=CAI" };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, { headers: HEADERS });
      if (!res.ok) throw new Error(`${res.status} ${url}`);
      return await res.text();
    } catch (err) {
      if (i >= tries) throw err;
      await sleep(1500 * i);
    }
  }
}

// Pulls the JSON object assigned to `name` inside a YouTube page.
function pageJson(html, name) {
  const at = html.indexOf(name);
  if (at < 0) return null;
  const start = html.indexOf("{", at);
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < html.length; i++) {
    const c = html[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === '"') inStr = false;
    } else if (c === '"') inStr = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return JSON.parse(html.slice(start, i + 1));
  }
  return null;
}

function walk(node, visit) {
  if (!node || typeof node !== "object") return;
  visit(node);
  for (const v of Object.values(node)) walk(v, visit);
}

const num = (s) => (s == null ? null : Number(String(s).replace(/[^\d]/g, "")) || 0);

// "926" → 926, "1.2K" → 1200, "3.4M views" → 3400000
function approx(text) {
  const m = String(text).replace(/,/g, "").match(/^([\d.]+)\s*([KMB])?(\s*views?)?$/i);
  if (!m) return null;
  return Math.round(parseFloat(m[1]) * ({ K: 1e3, M: 1e6, B: 1e9 }[(m[2] || "").toUpperCase()] || 1));
}

// ---------- 1. official Data API ----------
async function viaApi(key) {
  const api = (path) => fetch(`https://www.googleapis.com/youtube/v3/${path}&key=${key}`).then(async (r) => {
    if (!r.ok) throw new Error(`API ${r.status}: ${(await r.text()).slice(0, 200)}`);
    return r.json();
  });
  const ids = [];
  let page = "";
  do {
    const j = await api(`playlistItems?part=contentDetails&maxResults=50&playlistId=${UPLOADS}${page && `&pageToken=${page}`}`);
    ids.push(...j.items.map((i) => i.contentDetails.videoId));
    page = j.nextPageToken;
  } while (page);
  const out = [];
  for (let i = 0; i < ids.length; i += 50) {
    const j = await api(`videos?part=snippet,statistics,contentDetails&id=${ids.slice(i, i + 50).join(",")}`);
    for (const v of j.items) {
      const d = v.contentDetails.duration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/) || [];
      const seconds = (+d[1] || 0) * 3600 + (+d[2] || 0) * 60 + (+d[3] || 0);
      out.push({
        id: v.id,
        title: v.snippet.title,
        description: v.snippet.description ?? "",
        date: v.snippet.publishedAt,
        seconds,
        short: seconds <= 180,
        views: num(v.statistics.viewCount),
        likes: num(v.statistics.likeCount),
        comments: num(v.statistics.commentCount),
      });
    }
  }
  const order = new Map(ids.map((id, i) => [id, i]));
  return out.sort((a, b) => order.get(a.id) - order.get(b.id));
}

// ---------- 2 + 3. public pages ----------
// Every upload in the channel's playlist, newest first, with the title and
// view count the listing shows.
async function listUploads() {
  const html = await get(`https://www.youtube.com/playlist?list=${UPLOADS}`);
  const key = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/)?.[1];
  const version = html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/)?.[1];
  const items = [];
  const seen = new Set();
  const collect = (data) => {
    let next = null;
    walk(data, (n) => {
      const lock = n.lockupViewModel;
      const id = lock?.contentId ?? n.playlistVideoRenderer?.videoId;
      if (id && !seen.has(id)) {
        seen.add(id);
        const texts = [];
        walk(lock?.metadata, (m) => { if (typeof m.content === "string") texts.push(m.content); });
        const meta = lock?.metadata?.lockupMetadataViewModel;
        items.push({
          id,
          title: meta?.title?.content ?? texts[0] ?? "",
          views: texts.map(approx).find((v) => v != null) ?? null,
          viewsText: texts.find((t) => approx(t) != null) ?? null,
        });
      }
      if (n.continuationCommand?.token) next = n.continuationCommand.token;
    });
    return next;
  };
  let token = collect(pageJson(html, "var ytInitialData ="));
  while (token && key) {
    const res = await fetch(`https://www.youtube.com/youtubei/v1/browse?key=${key}&prettyPrint=false`, {
      method: "POST",
      headers: { ...HEADERS, "content-type": "application/json" },
      body: JSON.stringify({ context: { client: { clientName: "WEB", clientVersion: version, hl: "en" } }, continuation: token }),
    });
    if (!res.ok) break;
    token = collect(await res.json());
  }
  return items;
}

// Newest 15 uploads with exact views, likes and dates.
async function readFeed() {
  const xml = await get(`https://www.youtube.com/feeds/videos.xml?channel_id=${CHANNEL_ID}`);
  const map = new Map();
  for (const e of xml.split("<entry>").slice(1)) {
    const id = e.match(/<yt:videoId>([^<]+)/)?.[1];
    if (!id) continue;
    map.set(id, {
      date: e.match(/<published>([^<]+)/)?.[1] ?? null,
      description: (e.match(/<media:description>([\s\S]*?)<\/media:description>/)?.[1] ?? "")
        .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'"),
      views: num(e.match(/<media:statistics views="(\d+)"/)?.[1]),
      likes: num(e.match(/<media:starRating count="(\d+)"/)?.[1]),
    });
  }
  return map;
}

async function readWatchPage(id) {
  const html = await get(`https://www.youtube.com/watch?v=${id}&hl=en`);
  const player = pageJson(html, "var ytInitialPlayerResponse =");
  const d = player?.videoDetails;
  if (!d || d.videoId !== id) throw new Error(`no details for ${id}`);
  const micro = player.microformat?.playerMicroformatRenderer ?? {};
  const likes = html.match(/"likeCount":"(\d+)"/)?.[1] ?? html.match(/along with ([\d,]+) other/)?.[1];
  const comments = html.match(/"engagement-panel-comments-section".*?"contextualInfo":\{"runs":\[\{"text":"([^"]+)"/)?.[1];
  const shorts = await fetch(`https://www.youtube.com/shorts/${id}`, { headers: HEADERS, redirect: "manual" });
  return {
    id,
    title: d.title,
    description: d.shortDescription ?? "",
    date: micro.publishDate ?? micro.uploadDate ?? null,
    seconds: Number(d.lengthSeconds) || 0,
    short: shorts.status === 200,
    views: num(d.viewCount),
    likes: num(likes),
    comments: comments ? num(comments) : 0,
  };
}


async function viaPages(oldById) {
  const items = await listUploads();
  let feed = new Map();
  try { feed = await readFeed(); } catch (err) { console.warn(`feed: ${err.message}`); }

  // Watch pages give exact numbers; stop trying after the first few blocks.
  let blocked = process.env.NO_WATCH ? 3 : 0, exact = 0; // NO_WATCH=1 tests the fallback
  const videos = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (next < items.length) {
      const i = next++;
      const it = items[i];
      if (blocked < 3) {
        try { videos[i] = await readWatchPage(it.id); exact++; continue; }
        catch { blocked++; }
      }
      const old = oldById.get(it.id) ?? {};
      const f = feed.get(it.id) ?? {};
      // The listing cuts past 1K ("1,250" shows as "1.2K"): keep the last exact
      // count while it still falls inside what the listing shows.
      let views = it.views ?? old.views ?? 0;
      if (old.views != null && it.views != null && it.views >= 1000) {
        const step = 10 ** (String(it.views).length - 2);
        if (old.views >= it.views && old.views < it.views + step) views = old.views;
      }
      if (f.views != null) views = f.views;
      videos[i] = {
        id: it.id,
        title: it.title || old.title || "",
        description: f.description ?? old.description ?? "",
        date: f.date ?? old.date ?? null,
        seconds: old.seconds ?? 0,
        short: old.short ?? true,
        views,
        likes: f.likes ?? old.likes ?? 0,
        comments: old.comments ?? 0,
      };
    }
  }));
  console.log(exact ? `Watch pages: ${exact} exact.` : "Watch pages blocked; used the listing and RSS feed.");
  // A brand-new video that is neither in the feed nor the last run has no date; it goes first.
  return videos.filter(Boolean).map((v) => ({ ...v, date: v.date ?? new Date().toISOString() }));
}

async function main() {
  let old = { videos: [] };
  try { old = JSON.parse(await readFile(OUT, "utf8")); } catch {}
  const oldById = new Map(old.videos.map((v) => [v.id, v]));

  let list;
  if (process.env.YT_API_KEY) {
    try { list = await viaApi(process.env.YT_API_KEY); console.log("Used the YouTube Data API."); }
    catch (err) { console.warn(err.message); }
  }
  list ??= await viaPages(oldById);

  if (list.length < Math.max(1, old.videos.length * 0.8)) {
    console.log(`Only ${list.length} uploads found (had ${old.videos.length}); keeping the old file.`);
    return;
  }

  list = list.map((v) => ({
    ...v,
    engagement: v.views ? +(((v.likes ?? 0) + (v.comments ?? 0)) / v.views * 100).toFixed(2) : 0,
  }));
  const totals = list.reduce((t, v) => ({ views: t.views + v.views, likes: t.likes + v.likes }), { views: 0, likes: 0 });
  const data = { channel: "https://www.youtube.com/@kassar_reviews", updated: new Date().toISOString(), count: list.length, totals, videos: list };

  if (JSON.stringify({ ...old, updated: null }) === JSON.stringify({ ...data, updated: null })) {
    console.log(`No change (${list.length} videos).`);
    return;
  }
  await writeFile(OUT, JSON.stringify(data, null, 1) + "\n");
  console.log(`Saved ${list.length} videos. Views: ${totals.views}.`);
}

main().catch((err) => { console.error(err); process.exit(1); });
