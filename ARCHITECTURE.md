# 🏗️ USBabyNames — High-Level Architecture

This document covers the data pipeline, 3-Lens Connected Name Cloud engine, Population & Male/Female Ratio analytics, Appwrite database schema, Wikipedia enrichment, and security boundaries of **USBabyNames**.

---

## 1. System Context & End-to-End Data Flow

```mermaid
flowchart LR
    subgraph RawData["User-Provided SSA Text Data (data/raw/)"]
        NAT["National Files (yob1880..2025.txt)"]
        STF["State Files (AK.TXT..WY.TXT)"]
    end

    subgraph ETL["Pure-Python ETL Engine (etl/)"]
        PARSE["parse_ssa.py (3-col National + 5-col State Auto-Detector)"]
        PHON["phonetics.py (Double Metaphone + Soundex + Suffix Engine)"]
        BUILD["build_graphs.py (Rankings + Macro M/F Ratios + 3-Lens Graphs)"]
        SETUP["setup_appwrite_schema.py (REST Schema Bootstrapper)"]
        SEED["seed_appwrite.py (Idempotent Document Seeder)"]
    end

    subgraph Appwrite["Self-Hosted Docker Appwrite (http://localhost/v1)"]
        DB["Databases: yearly_macro, graph_snapshots, name_profiles, wiki_cache, user_shortlists"]
        FN["Function: wiki-enricher (Python 3.11 -> Wikipedia API)"]
        STORE["Storage: ssa-raw-archive"]
        AUTH["Auth & Platform CORS"]
    end

    subgraph Web["Vite Interactive Frontend (web/)"]
        POP["Popular Names Leaderboard (All Time + 1880-2025 Filter)"]
        TREND["Trends Tab (Stacked Population + M/F % Ratio Overlay)"]
        CLOUD["3-Lens Force-Directed Connected Cloud + Calm Web Audio"]
        INSP["Right-Hand Inspector (Timeline, Era Twins, States, Wikipedia History & Famous People)"]
        CLI["services/appwrite.js + services/wikipedia.js"]
    end

    NAT --> PARSE
    STF --> PARSE
    PARSE --> PHON
    PHON --> BUILD
    BUILD --> SEED
    SETUP --> DB
    SETUP --> STORE
    SEED --> DB
    DB <--> CLI
    FN <--> DB
    CLI --> POP
    CLI --> TREND
    CLI --> CLOUD
    CLI --> INSP
```

---

## 2. ETL & Analytical Models (`etl/`)

Raw SSA National data spans **146 files (`1880–2025`, `2.18M+` rows, `100k+` unique names)**. Querying raw rows directly in a document database would be slow and expensive; instead, the pure-Python stdlib ETL pre-computes compact, query-ready analytical collections in ~15 seconds:

1. **National + State Auto-Detection (`etl/parse_ssa.py`):**
   - Automatically recognizes both **National (`Name,Sex,Count`)** files (`yobYYYY.txt`) and **State-by-State (`State,Sex,Year,Name,Count`)** files (`AK.TXT..WY.TXT`).
   - When both exist, National files drive exact US totals while State files populate 50-state regional hotspot maps. When only State files exist, they roll up cleanly to national totals.
2. **Popular Names Rankings (`popular_rankings`):**
   - Computes **All-Time Top 100 Male & Female** champions (`1880–2025`) plus **Per-Year Top 50 Male & Female** rankings for every single recorded year.
3. **Population & Male/Female Ratio Macro Trends (`yearly_macro`):**
   - Stores per-year `total_births`, `boys_births`, `girls_births`, `male_pct`, `female_pct`, `unique_names`, `top10_share_pct`, `top_boy`, and `top_girl` — powering the dual-axis Population + Male/Female Ratio overlay and the *Age of Uniqueness* diversity chart.
4. **3-Lens Connected Name Cloud Graph Engine (`etl/phonetics.py`, `etl/build_graphs.py`):**
   - **Lens 1 — Sound-Alike Cluster Map (`sound_alike`):** Pairwise similarity combining Metaphone-inspired consonant skeletons (`phonetic_key`), American Soundex, shared phonetic endings (`-leigh/-lee`, `-aiden/-ayden`, `-anna/-iana`, `-tin/-ten`), and Levenshtein edit distance (threshold `>= 0.62`).
   - **Lens 2 — Gender-Crossover Bridge (`gender_bridge`):** Computes exact `female_pct` and `crossover_year` (first year majority flipped between M and F). Physics pulls boys-leaning names left (`0% F`), girls-leaning names right (`100% F`), and suspends **Unisex Bridge Nodes** (`15%–85% F`) across the glowing center line with edges linking both poles.
   - **Lens 3 — Pop-Culture & Origin Constellations (`constellation`):** Clusters names by cultural wave + Pearson trajectory correlation ($r \ge 0.35$ intra-constellation, $r \ge 0.85$ cross-constellation Era Twins).

---

## 3. Appwrite Database Schema (`appwrite.json`)

Bootstrapped declaratively via `python3 etl/setup_appwrite_schema.py` (pure Python REST — no Node Appwrite CLI required) and seeded via `python3 etl/seed_appwrite.py`:

| Collection | Key Attributes & Indexes | Purpose |
| :--- | :--- | :--- |
| **`yearly_macro`** | `year` (unique), `total_births`, `boys_births`, `girls_births`, `male_pct`, `female_pct`, `unique_names`, `top10_share_pct`, `top_boy`, `top_girl` | Powers **📈 Trends** charts and Era Scrubber macro stats (`146` docs). |
| **`graph_snapshots`** | `snapshot_key`, `lens`, `year` (unique composite), `node_count`, `edge_count`, `graph_json` (`MEDIUMTEXT`) | Instant `<100ms` loading for all 3 Connected Cloud lenses across eras (`57` docs). |
| **`name_profiles`** | `name` (fulltext), `name_lower` (unique), `phonetic_key`, `sex_profile`, `female_pct`, `total_births`, `peak_year`, `crossover_year`, `shockwave_score`, `comeback_score`, `constellation`, `yearly_json` (`65535`), `states_json` (`65535`) | Powers Right-Hand Inspector timelines, search, Era Twins & Popularity rankings (`593` featured web docs; up to `52k+` full archive). |
| **`wiki_cache`** | `name_lower` (unique), `history_summary`, `famous_json`, `updated_at` | Caches Wikipedia Name History & Famous People returned by `functions/wiki-enricher/`. |
| **`user_shortlists`** | `user_id`, `name`, `year_context`, `note` (document-level permissions) | Stores user-saved baby name favorites. |

> **MariaDB Row-Size Note:** In Appwrite 1.6.x (MariaDB `utf8mb4`), string fields `> 16,383` chars (`yearly_json`, `states_json`, `graph_json`) are sized at `65535`+ so MariaDB stores them off-page as `MEDIUMTEXT` instead of exhausting the 65 KB inline `VARCHAR` row limit.

---

## 4. Frontend Modules (`web/src/`)

- **`main.js`**: Coordinates 5 top-level views (`🏆 Popular Names`, `📈 Trends`, `🔊 Sound-Alike`, `🌉 Gender-Crossover Bridge`, `✨ Constellations`), live search, and Appwrite/Local fallback boot.
- **`panels/popularList.js`**: Side-by-side Male/Female leaderboard defaulting to **All Time**, filterable by any year (`1880–2025`), gender mode (`Both | Male | Female`), and Top-N (`25/50/100`).
- **`panels/trendsView.js`**: Dual-axis HTML5 `<canvas>` charts for Baby Population + overlaid Male/Female % ratios, interactive crosshair tooltips, era range filters, layer toggles, and *Age of Uniqueness*.
- **`graph/connectedCloud.js`**: 60 FPS force-directed canvas layout with collision avoidance, drag-and-drop nodes, lens-specific gravity poles, and hover-only uncluttered edge labels.
- **`panels/inspector.js`**: Right-Hand Name Story Inspector with sticky quick-jump pills (`Timeline`, `History`, `Famous`, `States`, `Saved`), auto-hidden empty cards, styled scrollbar, floating scroll-cue pill, dual M/F timeline canvas, US state heat grid, and live Wikipedia enrichment.
- **`services/appwrite.js` & `wikipedia.js`**: Reads live from self-hosted Docker Appwrite (`/v1/databases/...` with Appwrite 1.6 JSON query encoding and pagination), gracefully falling back to `public/data/atlas_bundle.json` when Appwrite isn't running. Fetches Name History & Famous People via Appwrite's `wiki-enricher` Function or Wikipedia's free public CORS API.
- **`services/mysteryAudio.js`**: Zero-asset Web Audio API procedural soundscape (soft pink-noise breeze + sparse C-Major-9 kalimba/harp plucks with warm low-pass echo + gentle marimba node click) active only on Connected Cloud lenses with 1-click mute.

---

## 5. Security & Production Cloud Hosting Considerations

- **Secret Hygiene:** `.env`, `data/raw/*`, `data/processed/`, and `appwrite/` Docker volumes are gitignored. Server API keys (`APPWRITE_API_KEY`) are used strictly by local CLI scripts (`setup_appwrite_schema.py`, `seed_appwrite.py`) and never bundled into the browser (`appwrite_public.json` stores only public `endpoint`, `projectId`, and `databaseId`).
- **Least-Privilege Permissions:** Public collections allow `read("any")` only; writes require server API keys or authenticated user-scoped permissions (`user_shortlists`).
- **Optional Secure Cloud Hosting (Google Cloud):**
  - Serve `web/dist/` on **Cloud Run** (automatic trusted HTTPS `*.run.app`, strict CSP/security headers, `--max-instances` spend cap) proxying `/v1/*` privately over **Direct VPC Egress** to a private **Compute Engine** Appwrite VM (no public IP, `/console/*` blocked publicly and accessed only via **Identity-Aware Proxy (IAP)** tunnel, secrets stored in **Secret Manager**).
