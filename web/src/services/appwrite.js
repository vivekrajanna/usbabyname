/**
 * Appwrite backend client (Self-Hosted Docker Appwrite Databases, Functions & Auth)
 * with seamless fallback to the local ETL JSON snapshot (`./public/data/atlas_bundle.json`)
 * so the Vite app works immediately even before Docker Appwrite is started!
 */

const ENV = (typeof import.meta !== "undefined" && import.meta.env) ? import.meta.env : {};

let APPWRITE_ENDPOINT = (ENV.VITE_APPWRITE_ENDPOINT || "").replace(/\/$/, "");
let APPWRITE_PROJECT_ID = ENV.VITE_APPWRITE_PROJECT_ID || "";
let APPWRITE_DATABASE_ID = ENV.VITE_APPWRITE_DATABASE_ID || "usbabynames_db";
const APPWRITE_WIKI_FN = ENV.VITE_APPWRITE_WIKI_FUNCTION_ID || "wiki-enricher";

async function hydratePublicAppwriteConfig() {
  if (APPWRITE_ENDPOINT && APPWRITE_PROJECT_ID) return;
  for (const url of ["./data/appwrite_public.json", "./public/data/appwrite_public.json"]) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        const cfg = await res.json();
        if (cfg.endpoint && cfg.projectId) {
          APPWRITE_ENDPOINT = String(cfg.endpoint).replace(/\/$/, "");
          APPWRITE_PROJECT_ID = String(cfg.projectId);
          APPWRITE_DATABASE_ID = String(cfg.databaseId || "usbabynames_db");
          return;
        }
      }
    } catch (_) {}
  }
}

export function isAppwriteConfigured() {
  return Boolean(APPWRITE_ENDPOINT && APPWRITE_PROJECT_ID);
}

async function appwriteFetch(path, options = {}) {
  const res = await fetch(`${APPWRITE_ENDPOINT}${path}`, {
    ...options,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      "X-Appwrite-Project": APPWRITE_PROJECT_ID,
      ...(options.headers || {}),
    },
  });
  if (!res.ok) throw new Error(`Appwrite HTTP ${res.status}`);
  return res.json();
}

function encodeLimitQuery(limit, offset = 0) {
  const qLimit = encodeURIComponent(JSON.stringify({ method: "limit", values: [limit] }));
  const qOffset = encodeURIComponent(JSON.stringify({ method: "offset", values: [offset] }));
  return `queries[]=${qLimit}&queries[]=${qOffset}`;
}

async function fetchAllAppwriteDocs(collectionId, pageSize = 100, maxPages = 10) {
  const all = [];
  for (let page = 0; page < maxPages; page++) {
    const res = await appwriteFetch(
      `/databases/${APPWRITE_DATABASE_ID}/collections/${collectionId}/documents?${encodeLimitQuery(pageSize, page * pageSize)}`
    );
    const docs = res.documents || [];
    all.push(...docs);
    if (docs.length < pageSize) break;
  }
  return all;
}

function buildPopularRankingsFromProfiles(nameProfiles) {
  const allM = [], allF = [];
  const byYear = {};
  Object.values(nameProfiles).forEach(prof => {
    let mTot = 0, fTot = 0;
    (prof.yearly || []).forEach(y => {
      const m = Number(y.M || 0), f = Number(y.F || 0);
      mTot += m; fTot += f;
      const yrKey = String(y.year);
      if (!byYear[yrKey]) byYear[yrKey] = { M: [], F: [] };
      if (m > 0) byYear[yrKey].M.push({ name: prof.name, count: m });
      if (f > 0) byYear[yrKey].F.push({ name: prof.name, count: f });
    });
    if (mTot > 0) allM.push({ name: prof.name, count: mTot });
    if (fTot > 0) allF.push({ name: prof.name, count: fTot });
  });
  allM.sort((a, b) => b.count - a.count);
  allF.sort((a, b) => b.count - a.count);
  const all_time = {
    M: allM.slice(0, 100).map((r, i) => ({ rank: i + 1, ...r })),
    F: allF.slice(0, 100).map((r, i) => ({ rank: i + 1, ...r })),
  };
  Object.keys(byYear).forEach(yr => {
    byYear[yr].M.sort((a, b) => b.count - a.count);
    byYear[yr].F.sort((a, b) => b.count - a.count);
    byYear[yr] = {
      M: byYear[yr].M.slice(0, 50).map((r, i) => ({ rank: i + 1, ...r })),
      F: byYear[yr].F.slice(0, 50).map((r, i) => ({ rank: i + 1, ...r })),
    };
  });
  return { all_time, by_year: byYear };
}

export async function loadAtlasBundle() {
  await hydratePublicAppwriteConfig();
  // 1. Try self-hosted Docker Appwrite Databases first when configured
  if (isAppwriteConfigured()) {
    try {
      const [macroDocs, snapDocs, profDocs] = await Promise.all([
        fetchAllAppwriteDocs("yearly_macro", 100, 3),
        fetchAllAppwriteDocs("graph_snapshots", 100, 2),
        fetchAllAppwriteDocs("name_profiles", 100, 8),
      ]);
      if (snapDocs.length > 0 && profDocs.length > 0) {
        const graph_snapshots = {};
        const yearsSet = new Set();
        snapDocs.forEach(doc => {
          const parsed = JSON.parse(doc.graph_json);
          graph_snapshots[doc.snapshot_key] = parsed;
          yearsSet.add(Number(doc.year));
        });
        const name_profiles = {};
        profDocs.forEach(doc => {
          const states = doc.states_json ? JSON.parse(doc.states_json) : {};
          name_profiles[doc.name] = {
            ...doc,
            yearly: JSON.parse(doc.yearly_json || "[]"),
            states,
            top_states: Object.entries(states).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([state, count]) => ({ state, count })),
          };
        });
        const availYears = [...yearsSet].sort((a, b) => a - b);
        const macro = macroDocs.sort((a, b) => a.year - b.year);
        const popular_rankings = buildPopularRankingsFromProfiles(name_profiles);
        return {
          mode: "appwrite",
          bundle: {
            meta: {
              years: macro.map(m => m.year),
              default_year: availYears.includes(1990) ? 1990 : availYears[availYears.length - 1],
              available_graph_years: availYears,
              has_state_data: Object.values(name_profiles).some(p => Object.keys(p.states || {}).length > 0),
              total_profiles: Object.keys(name_profiles).length,
            },
            yearly_macro: macro,
            popular_rankings,
            name_profiles,
            graph_snapshots,
          },
        };
      }
    } catch (err) {
      console.warn("Appwrite unreachable, falling back to local ETL snapshot:", err.message);
    }
  }

  // 2. Local ETL JSON snapshot fallback (works in Vite dev & static preview!)
  const candidates = ["./data/atlas_bundle.json", "./public/data/atlas_bundle.json"];
  for (const url of candidates) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        return { mode: "local", bundle: await res.json() };
      }
    } catch (_) {}
  }
  throw new Error("Could not load atlas_bundle.json. Run `python3 etl/build_graphs.py` first.");
}

export async function fetchWikiViaAppwrite(name) {
  if (!isAppwriteConfigured()) return null;
  try {
    const exec = await appwriteFetch(`/functions/${APPWRITE_WIKI_FN}/executions`, {
      method: "POST",
      body: JSON.stringify({ body: JSON.stringify({ name }), async: false }),
    });
    if (exec && exec.responseBody) return JSON.parse(exec.responseBody);
  } catch (_) {}
  return null;
}

const LOCAL_SHORTLIST_KEY = "usbabynames_shortlist_v1";

export function loadShortlist() {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_SHORTLIST_KEY) || "[]");
  } catch (_) {
    return [];
  }
}

export function toggleShortlistName(name) {
  const list = loadShortlist();
  const idx = list.indexOf(name);
  if (idx >= 0) list.splice(idx, 1);
  else list.unshift(name);
  try { localStorage.setItem(LOCAL_SHORTLIST_KEY, JSON.stringify(list.slice(0, 30))); } catch (_) {}
  return list;
}
