import { ConnectedCloudGraph } from "./graph/connectedCloud.js";
import { renderInspector } from "./panels/inspector.js";
import { renderPopularLeaderboard } from "./panels/popularList.js";
import { TrendsController } from "./panels/trendsView.js";
import { loadAtlasBundle, loadShortlist, toggleShortlistName } from "./services/appwrite.js";
import { mysteryAudio } from "./services/mysteryAudio.js?v=2";

let atlas = null;
let activeView = "popular"; // "popular" | "trends" | "sound_alike" | "gender_bridge" | "constellation"
let availableGraphYears = [];
let activeGraphYear = 1990;
let popularYearFilter = "all_time"; // Default: All Time!
let popularGenderFilter = "both";   // "both" | "M" | "F"
let popularLimit = 25;
let activeName = null;
let shortlist = loadShortlist();
let graph = null;
let trendsCtrl = null;

function updateLegend() {
  const el = document.getElementById("graphLegend");
  if (activeView === "gender_bridge") {
    el.innerHTML = `
      <span class="legend-item"><i class="legend-dot" style="background:#38bdf8"></i>Boys-Leaning</span>
      <span class="legend-item"><i class="legend-dot" style="background:#fde047"></i>Unisex Bridge</span>
      <span class="legend-item"><i class="legend-dot" style="background:#f472b6"></i>Girls-Leaning</span>
    `;
  } else if (activeView === "constellation") {
    el.innerHTML = `
      <span class="legend-item"><i class="legend-dot" style="background:#f472b6"></i>90s Wave</span>
      <span class="legend-item"><i class="legend-dot" style="background:#fb923c"></i>Pop Shockwaves</span>
      <span class="legend-item"><i class="legend-dot" style="background:#a78bfa"></i>Unisex Pioneers</span>
      <span class="legend-item"><i class="legend-dot" style="background:#34d399"></i>Boomerangs</span>
    `;
  } else {
    el.innerHTML = `
      <span class="legend-item"><i class="legend-dot" style="background:#38bdf8"></i>Color = Phonetic Cluster</span>
      <span class="legend-item"><i class="legend-dot" style="background:#fde047"></i>Lines = Sound-Alike Links</span>
    `;
  }
}

function updateMacroStrip() {
  const strip = document.getElementById("macroStrip");
  const row = (atlas.yearly_macro || []).find(m => m.year === activeGraphYear);
  if (!row) { strip.innerHTML = ""; return; }
  strip.innerHTML = `
    <span>Top Boy: <strong>${row.top_boy}</strong></span>
    <span>Top Girl: <strong>${row.top_girl}</strong></span>
    <span>Unique Names: <strong>${row.unique_names.toLocaleString()}</strong></span>
    <span>Top-10 Share: <strong>${row.top10_share_pct}%</strong></span>
  `;
}

function renderPopularView() {
  const q = document.getElementById("nameSearch").value || "";
  renderPopularLeaderboard({
    popularRankings: atlas.popular_rankings,
    nameProfiles: atlas.name_profiles,
    selectedYear: popularYearFilter,
    genderFilter: popularGenderFilter,
    limit: popularLimit,
    searchQuery: q,
    activeName,
    onSelectName: nm => handleSelectName(nm),
  });
  document.querySelectorAll("#popularQuickYears .year-chip").forEach(c => {
    c.classList.toggle("active", c.dataset.year === String(popularYearFilter));
  });
}

function renderActiveGraph() {
  const key = `${activeView}_${activeGraphYear}`;
  const snap = atlas.graph_snapshots[key];
  if (!snap) return;

  document.getElementById("yearDisplay").textContent = String(activeGraphYear);
  document.getElementById("lensTitle").textContent = snap.title;
  document.getElementById("lensSubtitle").textContent = snap.subtitle;
  document.getElementById("poleLabels").hidden = activeView !== "gender_bridge";
  updateLegend();
  updateMacroStrip();

  document.querySelectorAll("#yearChips .year-chip").forEach(c => {
    c.classList.toggle("active", Number(c.dataset.year) === activeGraphYear);
  });

  graph._resize();
  graph.setGraph(snap, true);
  const pick = (activeName && snap.nodes.some(n => n.id === activeName))
    ? activeName
    : (snap.nodes[0] ? snap.nodes[0].id : null);
  if (pick) graph.selectNode(pick);
}

function switchView(viewName) {
  activeView = viewName;
  document.querySelectorAll(".lens-btn").forEach(b => b.classList.toggle("active", b.dataset.lens === viewName));
  const isPopular = viewName === "popular";
  const isTrends = viewName === "trends";
  const isGraph = !isPopular && !isTrends;
  document.getElementById("popularStage").hidden = !isPopular;
  document.getElementById("trendsStage").hidden = !isTrends;
  document.getElementById("graphStage").hidden = !isGraph;
  document.getElementById("yearRibbon").hidden = !isGraph;

  if (isPopular) {
    mysteryAudio.stopAmbient();
    renderPopularView();
  } else if (isTrends) {
    mysteryAudio.stopAmbient();
    if (trendsCtrl) trendsCtrl.setData(atlas.yearly_macro || []);
  } else {
    renderActiveGraph();
    mysteryAudio.startAmbient();
  }
}

function handleSelectName(nameId) {
  const prof = atlas.name_profiles[nameId];
  if (!prof) return;
  activeName = nameId;
  const neighbors = (activeView !== "popular" && graph) ? graph.getNeighbors(nameId) : [];
  const inspYear = activeView === "popular"
    ? (popularYearFilter === "all_time" ? prof.peak_year : Number(popularYearFilter))
    : activeGraphYear;

  renderInspector({
    profile: prof,
    neighbors,
    activeYear: inspYear,
    shortlist,
    onSelectName: nm => {
      if (activeView !== "popular" && graph && graph.nodes.some(n => n.id === nm)) {
        graph.selectNode(nm);
      } else {
        handleSelectName(nm);
      }
    },
    onToggleShortlist: nm => {
      shortlist = toggleShortlistName(nm);
      handleSelectName(activeName);
    },
  });
  if (activeView === "popular") renderPopularView();
}

async function boot() {
  const statusEl = document.getElementById("backendStatus");
  try {
    const { mode, bundle } = await loadAtlasBundle();
    atlas = bundle;
    const yrs = atlas.meta.years || [];
    const span = yrs.length ? `${yrs[0]}–${yrs[yrs.length - 1]}` : "";
    statusEl.textContent = mode === "appwrite" ? `☁️ Appwrite Live (${span})` : `⚡ SSA Data (${span})`;
  } catch (err) {
    statusEl.textContent = "⚠️ Data Missing";
    document.getElementById("popularSubtitle").textContent = err.message;
    return;
  }

  // Setup Popular Names Year Filter Dropdown (All Time default + every year descending!)
  const allYearsDesc = [...(atlas.meta.years || [])].sort((a, b) => b - a);
  const yearSelect = document.getElementById("popularYearSelect");
  const firstYr = allYearsDesc[allYearsDesc.length - 1];
  const lastYr = allYearsDesc[0];
  yearSelect.innerHTML = `<option value="all_time">🌟 All Time (${firstYr}–${lastYr})</option>`;
  allYearsDesc.forEach(yr => {
    const opt = document.createElement("option");
    opt.value = String(yr);
    opt.textContent = `Year ${yr}`;
    yearSelect.appendChild(opt);
  });
  yearSelect.addEventListener("change", () => {
    popularYearFilter = yearSelect.value;
    renderPopularView();
    if (activeName) handleSelectName(activeName);
  });

  // Quick year filter chips for Popular Names
  const popQuickWrap = document.getElementById("popularQuickYears");
  const quickPopPicks = ["all_time", String(lastYr), "2020", "2010", "2000", "1990", "1980", "1950", "1920", "1880"]
    .filter((v, idx, arr) => arr.indexOf(v) === idx && (v === "all_time" || allYearsDesc.includes(Number(v))));
  quickPopPicks.forEach(val => {
    const b = document.createElement("button");
    b.className = "year-chip" + (val === "all_time" ? " active" : "");
    b.dataset.year = val;
    b.textContent = val === "all_time" ? "🌟 All Time" : val;
    b.addEventListener("click", () => {
      popularYearFilter = val;
      yearSelect.value = val;
      renderPopularView();
      if (activeName) handleSelectName(activeName);
    });
    popQuickWrap.appendChild(b);
  });

  // Gender filter pills & limit selector
  document.querySelectorAll("#popularGenderPills .g-pill").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#popularGenderPills .g-pill").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      popularGenderFilter = btn.dataset.gender;
      renderPopularView();
    });
  });
  document.getElementById("popularLimitSelect").addEventListener("change", e => {
    popularLimit = Number(e.target.value) || 25;
    renderPopularView();
  });

  // Setup Connected Cloud Era Scrubber
  availableGraphYears = atlas.meta.available_graph_years || [1990];
  activeGraphYear = atlas.meta.default_year || availableGraphYears[availableGraphYears.length - 1];
  const slider = document.getElementById("yearSlider");
  slider.min = "0";
  slider.max = String(Math.max(0, availableGraphYears.length - 1));
  slider.value = String(Math.max(0, availableGraphYears.indexOf(activeGraphYear)));
  slider.addEventListener("input", () => {
    activeGraphYear = availableGraphYears[Number(slider.value)];
    renderActiveGraph();
  });

  const chipsWrap = document.getElementById("yearChips");
  const quickGraphYears = availableGraphYears.filter(y => [1900, 1920, 1950, 1970, 1980, 1990, 2000, 2010, 2020, lastYr].includes(y));
  (quickGraphYears.length ? quickGraphYears : availableGraphYears.slice(-6)).forEach(yr => {
    const b = document.createElement("button");
    b.className = "year-chip";
    b.dataset.year = String(yr);
    b.textContent = String(yr);
    b.addEventListener("click", () => {
      activeGraphYear = yr;
      slider.value = String(availableGraphYears.indexOf(yr));
      renderActiveGraph();
    });
    chipsWrap.appendChild(b);
  });

  // View Switcher (Popular Names + 3 Connected Cloud Lenses)
  document.querySelectorAll(".lens-btn").forEach(btn => {
    btn.addEventListener("click", () => switchView(btn.dataset.lens));
  });

  // Search box filters Popular Names live AND jumps to any name profile on Enter
  const searchInput = document.getElementById("nameSearch");
  searchInput.addEventListener("input", () => {
    if (activeView === "popular") renderPopularView();
  });
  searchInput.addEventListener("keydown", e => {
    if (e.key !== "Enter") return;
    const q = searchInput.value.trim().toLowerCase();
    if (!q) return;
    const exact = Object.keys(atlas.name_profiles).find(n => n.toLowerCase() === q)
      || Object.keys(atlas.name_profiles).find(n => n.toLowerCase().startsWith(q));
    if (exact) {
      if (activeView !== "popular" && graph && graph.nodes.some(n => n.id === exact)) {
        graph.selectNode(exact);
      } else {
        handleSelectName(exact);
      }
    }
  });

  graph = new ConnectedCloudGraph(document.getElementById("cloudCanvas"), {
    onSelectNode: node => {
      if (activeView !== "popular" && activeView !== "trends") mysteryAudio.playNodeClick(node.rank);
      handleSelectName(node.id);
    },
  });
  trendsCtrl = new TrendsController({
    onSelectName: nm => handleSelectName(nm),
  });
  document.getElementById("reheatBtn").addEventListener("click", () => graph.reheat(1.0));
  const soundBtn = document.getElementById("mysterySoundBtn");
  if (soundBtn) {
    soundBtn.addEventListener("click", () => {
      const next = mysteryAudio.setEnabled(!mysteryAudio.enabled);
      soundBtn.classList.toggle("active", next);
      soundBtn.textContent = next ? "🎵 Calm Sound: ON" : "🔇 Sound: OFF";
      if (next && activeView !== "popular") mysteryAudio.startAmbient();
    });
  }

  // Default: Open Popular Names (All Time) and pre-select #1 All-Time Male name in inspector!
  const firstTopName = atlas.popular_rankings && atlas.popular_rankings.all_time && atlas.popular_rankings.all_time.M[0]
    ? atlas.popular_rankings.all_time.M[0].name
    : Object.keys(atlas.name_profiles)[0];
  switchView("popular");
  if (firstTopName) handleSelectName(firstTopName);
}

boot();
