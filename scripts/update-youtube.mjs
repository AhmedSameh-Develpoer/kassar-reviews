// Pulls every upload from the YouTube channel with its views, likes and
// comments, and writes data/videos.json for the site. Reads the same public
// pages a visitor sees: no account, no API key.
//   node scripts/update-youtube.mjs
import { readFile, writeFile } from "node:fs/promises";

const CHANNEL_ID = "UCIEYqnr2ahSVLdsI8jTkL2Q"; // youtube.com/@kassar_reviews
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

// Every video id in the channel's uploads playlist, newest first.
async function listUploads() {
  const html = await get(`https://www.youtube.com/playlist?list=UU${CHANNEL_ID.slice(2)}`);
  const key = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/)?.[1];
  const version = html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/)?.[1];
  const ids = [];
  const seen = new Set();
  const collect = (data) => {
    let next = null;
    walk(data, (n) => {
      const id = n.lockupViewModel?.contentId ?? n.playlistVideoRenderer?.videoId;
      if (id && !seen.has(id)) { seen.add(id); ids.push(id); }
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
  return ids;
}

const num = (s) => (s == null ? null : Number(String(s).replace(/[^\d]/g, "")) || 0);

async function readVideo(id) {
  const html = await get(`https://www.youtube.com/watch?v=${id}&hl=en`);
  const player = pageJson(html, "var ytInitialPlayerResponse =");
  const d = player?.videoDetails;
  if (!d || d.videoId !== id) throw new Error(`no details for ${id}`);
  const micro = player.microformat?.playerMicroformatRenderer ?? {};
  const likes = html.match(/"likeCount":"(\d+)"/)?.[1]
    ?? html.match(/along with ([\d,]+) other/)?.[1];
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

async function main() {
  let old = { videos: [] };
  try { old = JSON.parse(await readFile(OUT, "utf8")); } catch {}
  const oldById = new Map(old.videos.map((v) => [v.id, v]));

  const ids = await listUploads();
  if (ids.length < Math.max(1, old.videos.length * 0.8)) {
    console.log(`Only ${ids.length} uploads found (had ${old.videos.length}); keeping the old file.`);
    return;
  }

  const videos = new Array(ids.length);
  let failed = 0, next = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (next < ids.length) {
      const i = next++;
      try {
        videos[i] = await readVideo(ids[i]);
      } catch (err) {
        failed++;
        videos[i] = oldById.get(ids[i]) ?? null;
        console.warn(`skip ${ids[i]}: ${err.message}`);
      }
    }
  }));

  const list = videos.filter(Boolean).map((v) => ({
    ...v,
    engagement: v.views ? +(((v.likes ?? 0) + (v.comments ?? 0)) / v.views * 100).toFixed(2) : 0,
  }));
  const totals = list.reduce((t, v) => ({ views: t.views + v.views, likes: t.likes + v.likes }), { views: 0, likes: 0 });
  const data = { channel: "https://www.youtube.com/@kassar_reviews", updated: new Date().toISOString(), count: list.length, totals, videos: list };

  const before = JSON.stringify({ ...old, updated: null });
  if (before === JSON.stringify({ ...data, updated: null })) {
    console.log(`No change (${list.length} videos).`);
    return;
  }
  await writeFile(OUT, JSON.stringify(data, null, 1) + "\n");
  console.log(`Saved ${list.length} videos (${failed} kept from last run). Views: ${totals.views}.`);
}

main().catch((err) => { console.error(err); process.exit(1); });
