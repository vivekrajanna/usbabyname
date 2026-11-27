# SSA Baby Names Data Placement Guide

Download the official public-domain datasets from Data.gov / SSA:
- **National Data (`names.zip` → `yob1880.txt` .. `yob2024.txt`):**  
  https://catalog.data.gov/dataset/baby-names-from-social-security-card-applications-national-data
- **State-by-State Data (`namesbystate.zip` → `AK.TXT` .. `WY.TXT`):**  
  https://www.ssa.gov/oact/babynames/limits.html

### Where to Place Your Downloaded Files
Unzip either (or both!) datasets directly into `data/raw/`:

```text
data/raw/
├── yob1990.txt       # National format: Name,Sex,Count
├── yob1991.txt
├── ...
├── CA.TXT            # State format: State,Sex,Year,Name,Count
├── TX.TXT
├── NY.TXT
└── ...
```

`etl/parse_ssa.py` automatically detects **both** National (`3-column`) and State-by-State (`5-column`) text files!  
If `data/raw/` is empty, the ETL automatically falls back to `data/sample/` so tests and demos work out of the box.
