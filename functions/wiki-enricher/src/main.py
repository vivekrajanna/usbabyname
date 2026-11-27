"""Appwrite Function: fetches Name History & Famous People from Wikipedia and caches in wiki_cache."""

import json
import os
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from typing import Any, Dict, List

USER_AGENT = "USBabyNames-OpenSource/0.1 (https://github.com/vivekrajanna/usbabyname)"


def http_get_json(url: str, timeout: int = 10) -> Dict[str, Any]:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def fetch_wikipedia_name_pack(name: str) -> Dict[str, Any]:
    """Fetch name origin/history summary + famous people sharing this first name from Wikipedia."""
    clean = name.strip()
    history_summary = ""
    for title_cand in (f"{clean}_(given_name)", f"{clean}_(name)", clean):
        try:
            url = f"https://en.wikipedia.org/api/rest_v1/page/summary/{urllib.parse.quote(title_cand)}"
            data = http_get_json(url)
            extract = str(data.get("extract", "")).strip()
            if extract and "may refer to" not in extract.lower()[:80]:
                history_summary = extract[:900]
                break
        except Exception:
            continue

    famous_people: List[Dict[str, str]] = []
    try:
        q = urllib.parse.quote(f'intitle:"{clean} " born')
        search_url = (
            "https://en.wikipedia.org/w/api.php?action=query&generator=search"
            f"&gsrsearch={q}&gsrlimit=8&prop=pageimages|description|info"
            "&inprop=url&pithumbsize=160&format=json"
        )
        res = http_get_json(search_url)
        pages = (res.get("query") or {}).get("pages") or {}
        for page in sorted(pages.values(), key=lambda p: p.get("index", 99)):
            title = str(page.get("title", ""))
            desc = str(page.get("description", ""))
            if not title.lower().startswith(clean.lower() + " "):
                continue
            if any(bad in desc.lower() for bad in ("disambiguation", "given name", "surname", "list of")):
                continue
            famous_people.append(
                {
                    "title": title,
                    "description": desc or "Notable figure on Wikipedia",
                    "url": str(page.get("fullurl") or f"https://en.wikipedia.org/wiki/{urllib.parse.quote(title)}"),
                    "thumbnail": str((page.get("thumbnail") or {}).get("source", "")),
                }
            )
            if len(famous_people) >= 5:
                break
    except Exception:
        pass

    return {
        "name": clean,
        "history_summary": history_summary,
        "famous_people": famous_people,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }


def main(context: Any) -> Any:
    """Appwrite Function entrypoint (GET ?name=Ashley or POST {"name":"Ashley"})."""
    name = ""
    try:
        if getattr(context.req, "query", None) and context.req.query.get("name"):
            name = str(context.req.query["name"]).strip()
        elif getattr(context.req, "body_json", None) and isinstance(context.req.body_json, dict):
            name = str(context.req.body_json.get("name", "")).strip()
        elif getattr(context.req, "body", None):
            parsed = json.loads(context.req.body)
            name = str(parsed.get("name", "")).strip()
    except Exception:
        pass

    if not name or len(name) > 48:
        return context.res.json({"error": "Provide a valid `name` parameter."}, 400)

    pack = fetch_wikipedia_name_pack(name)
    return context.res.json(pack, 200)
