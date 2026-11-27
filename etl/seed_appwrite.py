"""Idempotent pure-Python Appwrite REST seeder for self-hosted Docker Appwrite."""

import argparse
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any, Dict, Optional

ROOT = Path(__file__).resolve().parent.parent


def load_dotenv(env_path: Path) -> None:
    if not env_path.is_file():
        return
    for raw in env_path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        k, v = k.strip(), v.strip().strip('"').strip("'")
        if k and k not in os.environ:
            os.environ[k] = v


def appwrite_upsert_document(
    endpoint: str,
    project_id: str,
    api_key: str,
    database_id: str,
    collection_id: str,
    doc_id: str,
    data: Dict[str, Any],
) -> None:
    base = endpoint.rstrip("/")
    headers = {
        "Content-Type": "application/json",
        "X-Appwrite-Project": project_id,
        "X-Appwrite-Key": api_key,
    }
    create_url = f"{base}/databases/{database_id}/collections/{collection_id}/documents"
    payload = json.dumps({"documentId": doc_id, "data": data}).encode("utf-8")
    req = urllib.request.Request(create_url, data=payload, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=30):
            return
    except urllib.error.HTTPError as exc:
        if exc.code != 409:
            body = exc.read().decode("utf-8", errors="replace")[:300]
            raise RuntimeError(f"Appwrite create failed ({exc.code}) on {collection_id}/{doc_id}: {body}") from exc

    # Already exists (409) -> update in place
    upd_url = f"{create_url}/{urllib.parse.quote(doc_id, safe='')}"
    upd_req = urllib.request.Request(
        upd_url,
        data=json.dumps({"data": data}).encode("utf-8"),
        headers=headers,
        method="PATCH",
    )
    with urllib.request.urlopen(upd_req, timeout=30):
        return


def safe_doc_id(raw: str) -> str:
    cleaned = "".join(ch if ch.isalnum() or ch in ("_", "-", ".") else "_" for ch in raw.lower())
    return cleaned[:36].strip("._-") or "doc"


def main(argv: Optional[list] = None) -> int:
    load_dotenv(ROOT / ".env")
    parser = argparse.ArgumentParser(description="Seed USBabyNames ETL JSON bundle into Appwrite Databases.")
    parser.add_argument("--bundle", default=str(ROOT / "data" / "processed" / "atlas_bundle.json"))
    parser.add_argument("--limit-profiles", type=int, default=5000, help="Max top name_profiles to seed")
    parser.add_argument("--dry-run", action="store_true", help="Print counts without calling Appwrite")
    args = parser.parse_args(argv)

    bundle_path = Path(args.bundle)
    if not bundle_path.is_file():
        print(f"Bundle not found at {bundle_path}. Run `python3 etl/build_graphs.py` first.", file=sys.stderr)
        return 1
    bundle = json.loads(bundle_path.read_text(encoding="utf-8"))

    macro = bundle.get("yearly_macro", [])
    snapshots = bundle.get("graph_snapshots", {})
    profiles = sorted(
        bundle.get("name_profiles", {}).values(),
        key=lambda p: p["total_births"],
        reverse=True,
    )[: args.limit_profiles]

    if args.dry_run:
        print(
            json.dumps(
                {
                    "yearly_macro_docs": len(macro),
                    "graph_snapshots_docs": len(snapshots),
                    "name_profiles_docs": len(profiles),
                },
                indent=2,
            )
        )
        return 0

    endpoint = os.environ.get("APPWRITE_ENDPOINT", "http://localhost/v1").strip()
    project_id = os.environ.get("APPWRITE_PROJECT_ID", "usbabynames").strip()
    database_id = os.environ.get("APPWRITE_DATABASE_ID", "usbabynames_db").strip()
    api_key = os.environ.get("APPWRITE_API_KEY", "").strip()
    if not api_key or api_key == "your_appwrite_server_api_key_here":
        print("APPWRITE_API_KEY not configured in `.env`. See README.md for Docker Appwrite setup.", file=sys.stderr)
        return 1

    print(f"[Seed] Connecting to Appwrite at {endpoint} (project={project_id}, db={database_id})...", flush=True)
    for row in macro:
        appwrite_upsert_document(endpoint, project_id, api_key, database_id, "yearly_macro", f"yr_{row['year']}", row)
    print(f"  Seeded {len(macro)} yearly_macro documents.", flush=True)

    for key, snap in snapshots.items():
        appwrite_upsert_document(
            endpoint,
            project_id,
            api_key,
            database_id,
            "graph_snapshots",
            safe_doc_id(key),
            {
                "snapshot_key": key,
                "lens": snap["lens"],
                "year": int(snap["year"]),
                "node_count": len(snap["nodes"]),
                "edge_count": len(snap["edges"]),
                "graph_json": json.dumps(snap, ensure_ascii=False, separators=(",", ":")),
            },
        )
    print(f"  Seeded {len(snapshots)} graph_snapshots documents.", flush=True)

    for prof in profiles:
        doc = {
            "name": prof["name"],
            "name_lower": prof["name_lower"],
            "phonetic_key": prof["phonetic_key"],
            "sex_profile": prof["sex_profile"],
            "female_pct": float(prof["female_pct"]),
            "total_births": int(prof["total_births"]),
            "peak_year": int(prof["peak_year"]),
            "peak_count": int(prof["peak_count"]),
            "peak_rank": int(prof["peak_rank"]),
            "crossover_year": prof["crossover_year"],
            "shockwave_score": float(prof["shockwave_score"]),
            "comeback_score": float(prof["comeback_score"]),
            "constellation": prof["constellation"],
            "origin_note": prof.get("origin_note", "")[:512],
            "yearly_json": json.dumps(prof["yearly"], separators=(",", ":")),
            "states_json": json.dumps(prof["states"], separators=(",", ":")),
        }
        appwrite_upsert_document(
            endpoint, project_id, api_key, database_id, "name_profiles", safe_doc_id(f"n_{prof['name_lower']}"), doc
        )
    print(f"  Seeded {len(profiles)} name_profiles documents.", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
