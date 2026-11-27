# 🌌 USBabyNames — The Connected Atlas of American Names (1880–2025)

An open-source interactive **Connected Name Cloud, Popularity Leaderboard & Population Trends Studio** powered by **US Social Security Administration (SSA) National & State Baby Names data** ([Data.gov](https://catalog.data.gov/dataset/baby-names-from-social-security-card-applications-national-data)), **self-hosted Docker [Appwrite](https://github.com/appwrite/appwrite)**, and **Vite**.

---

## 📸 Visual Tour

### 1. 🏆 Popular Names Leaderboard (Male & Female — All Time + Any Year 1880–2025)
Defaults to **All Time** champions (`James`, `John`, `Robert`, `Mary`, `Elizabeth`, `Patricia`) with instant year filtering (`1880–2025`), gender pills, live search, and the **Right-Hand Name Story Inspector** (146-year timeline, Era Twins, live Wikipedia Name History & Famous People portraits, quick-jump pills, and personal shortlist).

![Popular Names Leaderboard & Right-Hand Name Story Inspector](docs/screenshots/01_popular_names.png)

### 2. 📈 US Baby Population & Overlaid Male / Female Ratio Trends
Dual-axis **1880–2025** population visualization (`375M+` recorded SSA births) overlaid with glowing **Male %** and **Female %** ratio curves around `50%` parity, interactive hover tooltips, era filters, and a companion **Age of Uniqueness** chart showing how Top-10 name concentration fell from `26.7%` to `4.4%`.

![Population & Male/Female Ratio Trends](docs/screenshots/02_population_trends.png)

### 3. 🌌 3-Lens Interactive Connected Name Cloud + Calm Ambient Sound
Instead of a random word cloud, names connect as living network nodes across **3 interactive lenses**:
- **🔊 Sound-Alike Cluster Map:** Links phonetic twins and spelling variants via Metaphone/Soundex skeletons & rhythmic endings (*Ashley / Ashlee / Ashleigh*, *Michael / Micheal / Mitchell*, *Brittany / Brianna / Brandy*, *Kristen / Kristin / Kristina*).
- **🌉 Gender-Crossover Bridge:** Pulls boys-leaning names left, girls-leaning names right, and suspends glowing **Unisex Bridge Nodes** (*Jordan, Taylor, Morgan, Casey, Avery, Riley, Alexis*) across the center.
- **✨ Pop-Culture & Origin Constellations:** Groups names by cultural waves and Pearson trajectory correlation (*90s Pop & Sitcom Wave*, *Pop-Culture Shockwaves*, *100-Year Boomerangs*).
- **🎵 Calm Soundscape:** Optional synthesized Web Audio kalimba/harp plucks & soft breeze (1-click toggle).

![Connected Name Cloud](docs/screenshots/03_connected_cloud.png)

---

## ⚡ Quickstart (Bring Your Own SSA Data & Local Docker Appwrite)

### 1. Clone & Add SSA Data (Optional — Multi-State Sample Included!)
```bash
git clone https://github.com/vivekrajanna/usbabyname.git
cd usbabyname
```
Download the public-domain SSA National (`yob1880.txt`..`yob2025.txt`) and/or State-by-State (`AK.TXT`..`WY.TXT`) files from Data.gov and unzip them into `data/raw/` (see [data/README.md](data/README.md)).  
*(If `data/raw/` is empty, the ETL automatically runs on the included 1950–2023 multi-state sample fixture!)*

### 2. Run the Pure-Python ETL & 3-Lens Graph Builder (Zero Pip Dependencies!)
```bash
python3 etl/build_graphs.py
```
Parses both National (`3-column`) and State (`5-column`) SSA files in seconds, computing:
- All-Time Top 100 & Per-Year Top 50 Male/Female rankings (`1880–2025`)
- Yearly baby population, Boys/Girls counts, Male/Female % ratios & Top-10 diversity metrics
- 3-Lens Connected Cloud `{nodes, edges}` snapshots across historical eras
- Name profiles with 146-year timelines, phonetic keys, crossover years, Era Twins & State Hotspots

### 3. Launch Self-Hosted Docker Appwrite & Seed the Database (No Appwrite CLI Required!)
```bash
# 1. Start official self-hosted Appwrite via Docker
docker run -it --rm \
  --volume /var/run/docker.sock:/var/run/docker.sock \
  --volume "$(pwd)"/appwrite:/usr/src/code/appwrite:rw \
  --entrypoint="install" \
  appwrite/appwrite:1.6.1

# 2. Open http://localhost -> create account & project -> create a Server API Key (Databases + Storage scopes)
#    Also add Web Platform: Hostname = 127.0.0.1 (and/or localhost) for browser access!

# 3. Configure .env (never committed)
cp .env.example .env
# Edit .env with your APPWRITE_PROJECT_ID and APPWRITE_API_KEY

# 4. Create database, all 5 collections, attributes, indexes & storage bucket in 1 pure-Python command
python3 etl/setup_appwrite_schema.py

# 5. Seed all 1880–2025 records into Appwrite Databases
python3 etl/seed_appwrite.py
```

### 4. Launch the Vite Frontend
```bash
cd web
npm install
npm run dev
# Open http://localhost:5173
```
*(Or preview instantly with Python without Node: `python3 -m http.server 8097 --directory web` → open `http://127.0.0.1:8097/`!)*

---

## 🏗️ Architecture, Security & Tests
- Full system design, graph math, Appwrite schema & Google Cloud security deployment patterns: **[ARCHITECTURE.md](ARCHITECTURE.md)**
- Run unit tests:
  ```bash
  python3 -m unittest discover -s tests -v
  ```

## 📄 License
MIT License — see [LICENSE](LICENSE).
