"""Pure-Python Appwrite Database, Collections, Attributes & Indexes bootstrapper (reads appwrite.json).

Creates everything declaratively via Appwrite REST API without needing the Node Appwrite CLI.
"""

import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any, Dict, Optional, Tuple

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


def api_request(
    endpoint: str,
    project_id: str,
    api_key: str,
    method: str,
    path: str,
    payload: Optional[Dict[str, Any]] = None,
) -> Tuple[int, Dict[str, Any]]:
    url = f"{endpoint.rstrip('/')}{path}"
    headers = {
        "Content-Type": "application/json",
        "X-Appwrite-Project": project_id,
        "X-Appwrite-Key": api_key,
    }
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            body = resp.read().decode("utf-8")
            return resp.status, (json.loads(body) if body else {})
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        if exc.code == 409:
            return 409, {"exists": True}
        raise RuntimeError(f"Appwrite HTTP {exc.code} on {method} {path}: {body[:400]}") from exc


def create_attribute(
    endpoint: str,
    project_id: str,
    api_key: str,
    db_id: str,
    col_id: str,
    attr: Dict[str, Any],
) -> None:
    atype = attr["type"]
    key = attr["key"]
    required = bool(attr.get("required", False))
    base = f"/databases/{db_id}/collections/{col_id}/attributes"

    if atype == "string":
        payload = {"key": key, "size": int(attr.get("size", 256)), "required": required}
        status, _ = api_request(endpoint, project_id, api_key, "POST", f"{base}/string", payload)
    elif atype == "integer":
        payload = {"key": key, "required": required}
        status, _ = api_request(endpoint, project_id, api_key, "POST", f"{base}/integer", payload)
    elif atype == "double":
        payload = {"key": key, "required": required}
        status, _ = api_request(endpoint, project_id, api_key, "POST", f"{base}/float", payload)
    elif atype == "boolean":
        payload = {"key": key, "required": required}
        status, _ = api_request(endpoint, project_id, api_key, "POST", f"{base}/boolean", payload)
    else:
        raise ValueError(f"Unsupported attribute type: {atype}")

    note = "exists" if status == 409 else "created"
    print(f"    - attr {key} ({atype}): {note}", flush=True)


def wait_for_attributes(
    endpoint: str, project_id: str, api_key: str, db_id: str, col_id: str, timeout_sec: int = 45
) -> None:
    deadline = time.time() + timeout_sec
    while time.time() < deadline:
        _, resp = api_request(
            endpoint, project_id, api_key, "GET", f"/databases/{db_id}/collections/{col_id}/attributes"
        )
        attrs = resp.get("attributes") or []
        pending = [a["key"] for a in attrs if a.get("status") not in ("available",)]
        if not pending:
            return
        time.sleep(1.0)


def main() -> int:
    load_dotenv(ROOT / ".env")
    endpoint = os.environ.get("APPWRITE_ENDPOINT", "http://localhost/v1").strip()
    project_id = os.environ.get("APPWRITE_PROJECT_ID", "usbabynames").strip()
    api_key = os.environ.get("APPWRITE_API_KEY", "").strip()

    if not api_key or api_key == "your_appwrite_server_api_key_here":
        print("Error: Set APPWRITE_API_KEY in `.env` first (copy from `.env.example`).", file=sys.stderr)
        return 1

    schema = json.loads((ROOT / "appwrite.json").read_text(encoding="utf-8"))
    print(f"[Appwrite Setup] Target: {endpoint} (project={project_id})", flush=True)

    # 1. Databases
    for db in schema.get("databases") or []:
        status, _ = api_request(
            endpoint, project_id, api_key, "POST", "/databases", {"databaseId": db["$id"], "name": db["name"]}
        )
        print(f"  Database `{db['$id']}` ({db['name']}): {'exists' if status == 409 else 'created'}", flush=True)

    # 2. Collections + Attributes + Indexes
    for col in schema.get("collections") or []:
        db_id = col["databaseId"]
        col_id = col["$id"]
        status, _ = api_request(
            endpoint,
            project_id,
            api_key,
            "POST",
            f"/databases/{db_id}/collections",
            {
                "collectionId": col_id,
                "name": col["name"],
                "permissions": col.get("permissions") or ['read("any")'],
                "documentSecurity": bool(col.get("documentSecurity", False)),
            },
        )
        print(f"  Collection `{col_id}`: {'exists' if status == 409 else 'created'}", flush=True)

        for attr in col.get("attributes") or []:
            create_attribute(endpoint, project_id, api_key, db_id, col_id, attr)

        if col.get("indexes"):
            wait_for_attributes(endpoint, project_id, api_key, db_id, col_id)
            for idx in col["indexes"]:
                ist, _ = api_request(
                    endpoint,
                    project_id,
                    api_key,
                    "POST",
                    f"/databases/{db_id}/collections/{col_id}/indexes",
                    {
                        "key": idx["key"],
                        "type": idx["type"],
                        "attributes": idx["attributes"],
                    },
                )
                print(f"    - index {idx['key']} ({idx['type']}): {'exists' if ist == 409 else 'created'}", flush=True)

    # 3. Storage Buckets
    for bkt in schema.get("buckets") or []:
        bst, _ = api_request(
            endpoint,
            project_id,
            api_key,
            "POST",
            "/storage/buckets",
            {
                "bucketId": bkt["$id"],
                "name": bkt["name"],
                "permissions": bkt.get("permissions") or ['read("any")'],
                "fileSecurity": bool(bkt.get("fileSecurity", False)),
                "maximumFileSize": int(bkt.get("maximumFileSize", 50000000)),
                "allowedFileExtensions": bkt.get("allowedFileExtensions") or [],
            },
        )
        print(f"  Storage Bucket `{bkt['$id']}`: {'exists' if bst == 409 else 'created'}", flush=True)

    # Write public-only frontend config (endpoint + project ID, NEVER the secret API key!)
    pub_cfg = {
        "endpoint": endpoint,
        "projectId": project_id,
        "databaseId": os.environ.get("APPWRITE_DATABASE_ID", "usbabynames_db").strip(),
    }
    pub_path = ROOT / "web" / "public" / "data" / "appwrite_public.json"
    pub_path.parent.mkdir(parents=True, exist_ok=True)
    pub_path.write_text(json.dumps(pub_cfg, indent=2), encoding="utf-8")
    print(f"[Appwrite Setup] Complete! Next run: python3 etl/seed_appwrite.py", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
