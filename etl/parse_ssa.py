"""Auto-detecting parser for SSA National (yobYYYY.txt) and State (AK.TXT..WY.TXT) files."""

import re
from collections import defaultdict
from pathlib import Path
from typing import Any, Dict, List, Tuple


def parse_ssa_directory(data_dir: Path) -> Dict[str, Any]:
    """Parse all .txt/.csv files in data_dir supporting both National (3-col) and State (5-col) formats."""
    national_counts: Dict[int, Dict[str, Dict[str, int]]] = defaultdict(lambda: defaultdict(lambda: {"M": 0, "F": 0}))
    state_rollup: Dict[int, Dict[str, Dict[str, int]]] = defaultdict(lambda: defaultdict(lambda: {"M": 0, "F": 0}))
    # state_counts[name][state] = total_count; state_by_year[year][name][state] = count
    state_totals: Dict[str, Dict[str, int]] = defaultdict(lambda: defaultdict(int))
    state_by_year: Dict[int, Dict[str, Dict[str, int]]] = defaultdict(lambda: defaultdict(lambda: defaultdict(int)))

    has_national = False
    has_state = False
    files_parsed = 0
    rows_parsed = 0

    candidates = sorted(
        p for p in data_dir.rglob("*")
        if p.is_file() and p.suffix.lower() in (".txt", ".csv") and not p.name.lower().startswith("readme")
    )

    for path in candidates:
        yob_match = re.search(r"yob(\d{4})", path.name, flags=re.I)
        file_year = int(yob_match.group(1)) if yob_match else None
        file_rows = 0

        with path.open("r", encoding="utf-8", errors="ignore") as fh:
            for raw in fh:
                line = raw.strip()
                if not line or line.startswith("#"):
                    continue
                parts = [p.strip() for p in line.split(",")]
                if len(parts) == 5:
                    # State format: State,Sex,Year,Name,Count
                    st, sex, yr_s, name, cnt_s = parts
                    if not yr_s.isdigit() or not cnt_s.isdigit():
                        continue
                    sex = sex.upper()
                    if sex not in ("M", "F"):
                        continue
                    yr = int(yr_s)
                    cnt = int(cnt_s)
                    st = st.upper()
                    has_state = True
                    state_rollup[yr][name][sex] += cnt
                    state_totals[name][st] += cnt
                    state_by_year[yr][name][st] += cnt
                    file_rows += 1
                elif len(parts) == 3 and file_year is not None:
                    # National format: Name,Sex,Count
                    name, sex, cnt_s = parts
                    if not cnt_s.isdigit():
                        continue
                    sex = sex.upper()
                    if sex not in ("M", "F"):
                        continue
                    cnt = int(cnt_s)
                    has_national = True
                    national_counts[file_year][name][sex] += cnt
                    file_rows += 1
                elif len(parts) == 4:
                    # Optional Year,Name,Sex,Count convenience format
                    yr_s, name, sex, cnt_s = parts
                    if not yr_s.isdigit() or not cnt_s.isdigit():
                        continue
                    sex = sex.upper()
                    if sex not in ("M", "F"):
                        continue
                    has_national = True
                    national_counts[int(yr_s)][name][sex] += int(cnt_s)
                    file_rows += 1

        if file_rows > 0:
            files_parsed += 1
            rows_parsed += file_rows

    # If only state files are provided, use the state rollup as national counts!
    yearly_counts = national_counts if has_national else state_rollup
    years = sorted(yearly_counts.keys())

    return {
        "years": years,
        "yearly_counts": yearly_counts,
        "state_totals": state_totals,
        "state_by_year": state_by_year,
        "has_national": has_national,
        "has_state": has_state,
        "files_parsed": files_parsed,
        "rows_parsed": rows_parsed,
    }
