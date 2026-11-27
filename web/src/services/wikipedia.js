/**
 * Live Wikipedia Name History & Famous People service
 * Tries Appwrite `wiki-enricher` Function first, then calls Wikipedia's public CORS-enabled API
 * directly in the browser with an in-memory session cache!
 */

import { fetchWikiViaAppwrite } from "./appwrite.js";

const wikiMemoryCache = new Map();

export async function fetchNameWikipediaData(name) {
  const key = String(name || "").trim().toLowerCase();
  if (!key) return { history_summary: "", famous_people: [] };
  if (wikiMemoryCache.has(key)) return wikiMemoryCache.get(key);

  // 1. Prefer Appwrite Function + wiki_cache when self-hosted Appwrite is running
  const fromAppwrite = await fetchWikiViaAppwrite(name);
  if (fromAppwrite && (fromAppwrite.history_summary || (fromAppwrite.famous_people || []).length)) {
    wikiMemoryCache.set(key, fromAppwrite);
    return fromAppwrite;
  }

  // 2. Direct browser fetch from Wikipedia's free public CORS API (zero key required!)
  let history_summary = "";
  const titleCandidates = [`${name}_(given_name)`, `${name}_(name)`, name];
  for (const title of titleCandidates) {
    try {
      const res = await fetch(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`
      );
      if (!res.ok) continue;
      const data = await res.json();
      const extract = String(data.extract || "").trim();
      if (extract && !extract.toLowerCase().slice(0, 80).includes("may refer to")) {
        history_summary = extract;
        break;
      }
    } catch (_) {}
  }

  const famous_people = [];
  try {
    const q = encodeURIComponent(`intitle:"${name} " born`);
    const url =
      `https://en.wikipedia.org/w/api.php?action=query&origin=*&generator=search` +
      `&gsrsearch=${q}&gsrlimit=8&prop=pageimages|description|info&inprop=url&pithumbsize=140&format=json`;
    const res = await fetch(url);
    if (res.ok) {
      const data = await res.json();
      const pages = Object.values((data.query && data.query.pages) || {}).sort(
        (a, b) => (a.index || 99) - (b.index || 99)
      );
      for (const p of pages) {
        const title = String(p.title || "");
        const desc = String(p.description || "");
        if (!title.toLowerCase().startsWith(key + " ")) continue;
        if (/disambiguation|given name|surname|list of/i.test(desc)) continue;
        famous_people.push({
          title,
          description: desc || "Notable figure on Wikipedia",
          url: p.fullurl || `https://en.wikipedia.org/wiki/${encodeURIComponent(title)}`,
          thumbnail: (p.thumbnail && p.thumbnail.source) || "",
        });
        if (famous_people.length >= 5) break;
      }
    }
  } catch (_) {}

  const result = { name, history_summary, famous_people };
  wikiMemoryCache.set(key, result);
  return result;
}
