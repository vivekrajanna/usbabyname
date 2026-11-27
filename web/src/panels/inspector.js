/**
 * Right-Hand Name Story Inspector:
 * Displays Name History (Wikipedia), Famous People (Wikipedia), Popularity Timeline Chart,
 * US State Hotspots Grid, Connected Cloud Neighbors & Saved Shortlist.
 */

import { fetchNameWikipediaData } from "../services/wikipedia.js";

function drawTimelineChart(canvas, yearly, activeYear) {
  const ctx = canvas.getContext("2d");
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  if (!yearly || !yearly.length) return;

  const pad = { l: 38, r: 12, t: 14, b: 24 };
  const plotW = W - pad.l - pad.r;
  const plotH = H - pad.t - pad.b;

  const minY = yearly[0].year;
  const maxY = yearly[yearly.length - 1].year;
  const maxVal = Math.max(...yearly.map(d => Math.max(d.M || 0, d.F || 0, d.T || 0)), 10);

  const xOf = yr => pad.l + ((yr - minY) / Math.max(1, maxY - minY)) * plotW;
  const yOf = val => pad.t + plotH - (val / maxVal) * plotH;

  // Grid lines
  ctx.strokeStyle = "rgba(148,163,184,0.16)";
  ctx.lineWidth = 1;
  for (let i = 0; i <= 2; i++) {
    const gy = pad.t + (plotH * i) / 2;
    ctx.beginPath(); ctx.moveTo(pad.l, gy); ctx.lineTo(W - pad.r, gy); ctx.stroke();
  }

  // Draw Girls (pink) & Boys (blue) area series
  const drawSeries = (key, stroke, fill) => {
    const hasData = yearly.some(d => (d[key] || 0) > 0);
    if (!hasData) return;
    ctx.beginPath();
    yearly.forEach((d, idx) => {
      const x = xOf(d.year), y = yOf(d[key] || 0);
      if (idx === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = stroke; ctx.lineWidth = 2.4; ctx.stroke();

    ctx.lineTo(xOf(yearly[yearly.length - 1].year), pad.t + plotH);
    ctx.lineTo(xOf(yearly[0].year), pad.t + plotH);
    ctx.closePath();
    ctx.fillStyle = fill; ctx.fill();
  };

  drawSeries("M", "#38bdf8", "rgba(56,189,248,0.18)");
  drawSeries("F", "#f472b6", "rgba(244,114,182,0.20)");

  // Selected year vertical marker
  if (activeYear >= minY && activeYear <= maxY) {
    const ax = xOf(activeYear);
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = "#fde047"; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(ax, pad.t); ctx.lineTo(ax, pad.t + plotH); ctx.stroke();
    ctx.restore();
  }

  // Axis labels
  ctx.fillStyle = "#94a3b8";
  ctx.font = '600 10px "Inter", sans-serif';
  ctx.textAlign = "left"; ctx.fillText(String(minY), pad.l, H - 7);
  ctx.textAlign = "right"; ctx.fillText(String(maxY), W - pad.r, H - 7);
  ctx.textAlign = "right"; ctx.fillText(maxVal >= 1000 ? `${(maxVal / 1000).toFixed(0)}k` : String(maxVal), pad.l - 5, pad.t + 8);
}

export function renderInspector({
  profile,
  neighbors,
  activeYear,
  shortlist,
  onSelectName,
  onToggleShortlist,
}) {
  const emptyEl = document.getElementById("inspectorEmpty");
  const contentEl = document.getElementById("inspectorContent");
  if (!profile) {
    emptyEl.hidden = false;
    contentEl.hidden = true;
    return;
  }
  emptyEl.hidden = true;
  contentEl.hidden = false;

  // Badges
  const badgesEl = document.getElementById("inspBadges");
  const badges = [
    `<span class="mini-badge gold">${profile.constellation}</span>`,
    `<span class="mini-badge">Phonetic: ${profile.phonetic_key}</span>`,
    `<span class="mini-badge pink">${profile.sex_profile === "Unisex" ? "🌉 Unisex Bridge" : (profile.sex_profile === "F" ? "Girls-Leaning" : "Boys-Leaning")}</span>`,
  ];
  if (profile.crossover_year) badges.push(`<span class="mini-badge gold">Flipped ${profile.crossover_year}</span>`);
  badgesEl.innerHTML = badges.join("");

  document.getElementById("inspName").textContent = profile.name;
  document.getElementById("inspOriginNote").textContent = profile.origin_note || "";

  // Favorite button
  const favBtn = document.getElementById("favToggleBtn");
  const isSaved = shortlist.includes(profile.name);
  favBtn.textContent = isSaved ? "★ Saved" : "☆ Save";
  favBtn.classList.toggle("saved", isSaved);
  favBtn.onclick = () => onToggleShortlist(profile.name);

  // KPI cards
  const topSt = (profile.top_states && profile.top_states[0]) ? profile.top_states[0].state : "—";
  document.getElementById("inspKpis").innerHTML = `
    <div class="kpi-card"><span>Peak Year</span><strong>${profile.peak_year} (#${profile.peak_rank})</strong></div>
    <div class="kpi-card"><span>Total Births</span><strong>${Number(profile.total_births).toLocaleString()}</strong></div>
    <div class="kpi-card"><span>Top State</span><strong>🗺️ ${topSt}</strong></div>
  `;

  // Gender ratio bar
  const fem = Number(profile.female_pct || 0);
  const male = Math.max(0, 100 - fem);
  document.getElementById("genderMLabel").textContent = `Boys ${male.toFixed(0)}%`;
  document.getElementById("genderFLabel").textContent = `Girls ${fem.toFixed(0)}%`;
  document.getElementById("genderFillM").style.width = `${male}%`;
  document.getElementById("genderFillF").style.width = `${fem}%`;

  // Connected nodes in current lens (auto-hide when not in a graph lens so History & Famous sit higher!)
  const secNeighbors = document.getElementById("secNeighbors");
  const neighEl = document.getElementById("inspNeighbors");
  neighEl.innerHTML = "";
  if (neighbors && neighbors.length) {
    secNeighbors.hidden = false;
    neighbors.slice(0, 8).forEach(nb => {
      const btn = document.createElement("button");
      btn.className = "node-chip";
      btn.innerHTML = `${nb.id}<small>${nb.label || ""}</small>`;
      btn.addEventListener("click", () => onSelectName(nb.id));
      neighEl.appendChild(btn);
    });
  } else {
    secNeighbors.hidden = true;
  }

  // Timeline chart + Era Twins
  drawTimelineChart(document.getElementById("timelineCanvas"), profile.yearly || [], activeYear);
  const twinsEl = document.getElementById("inspEraTwins");
  twinsEl.innerHTML = "";
  if (profile.era_twins && profile.era_twins.length) {
    twinsEl.innerHTML = "<span>Similar-curve Era Twins:</span>";
    profile.era_twins.slice(0, 3).forEach(tw => {
      const b = document.createElement("button");
      b.className = "node-chip";
      b.textContent = `${tw.name} (${Math.round(tw.corr * 100)}%)`;
      b.addEventListener("click", () => onSelectName(tw.name));
      twinsEl.appendChild(b);
    });
  }

  // State Hotspots Tile Grid (auto-hide when no state files are loaded yet)
  const secStates = document.getElementById("secStates");
  const jumpStatesBtn = document.getElementById("jumpStatesBtn");
  const stGrid = document.getElementById("inspStateGrid");
  stGrid.innerHTML = "";
  const topStates = profile.top_states || [];
  if (topStates.length) {
    secStates.hidden = false;
    if (jumpStatesBtn) jumpStatesBtn.hidden = false;
    const maxSt = Math.max(...topStates.map(s => s.count), 1);
    topStates.forEach(s => {
      const alpha = (0.18 + 0.62 * (s.count / maxSt)).toFixed(2);
      const tile = document.createElement("div");
      tile.className = "state-tile";
      tile.style.background = `rgba(56, 189, 248, ${alpha})`;
      tile.innerHTML = `<span>${s.state}</span><small>${s.count >= 1000 ? (s.count / 1000).toFixed(1) + "k" : s.count}</small>`;
      stGrid.appendChild(tile);
    });
  } else {
    secStates.hidden = true;
    if (jumpStatesBtn) jumpStatesBtn.hidden = true;
  }

  // Update Saved count on quick-jump pill
  const jumpShortlistBtn = document.getElementById("jumpShortlistBtn");
  if (jumpShortlistBtn) {
    jumpShortlistBtn.textContent = shortlist.length ? `⭐ Saved (${shortlist.length})` : "⭐ Saved";
  }

  // Wire sticky quick-jump pills & bottom scroll-cue pill
  const inspectorEl = document.getElementById("inspectorPanel");
  const scrollCue = document.getElementById("inspectorScrollCue");
  const updateScrollCue = () => {
    if (!inspectorEl || !scrollCue) return;
    const remaining = inspectorEl.scrollHeight - inspectorEl.scrollTop - inspectorEl.clientHeight;
    scrollCue.hidden = remaining < 36;
  };
  document.querySelectorAll("#inspJumpBar .jump-pill").forEach(btn => {
    btn.onclick = () => {
      const target = document.getElementById(btn.dataset.target);
      if (target && !target.hidden) {
        target.scrollIntoView({ behavior: "smooth", block: "start" });
        document.querySelectorAll("#inspJumpBar .jump-pill").forEach(p => p.classList.remove("active"));
        btn.classList.add("active");
      }
    };
  });
  if (scrollCue) {
    scrollCue.onclick = () => {
      inspectorEl.scrollBy({ top: 280, behavior: "smooth" });
    };
  }
  if (inspectorEl && !inspectorEl.dataset.scrollBound) {
    inspectorEl.dataset.scrollBound = "1";
    inspectorEl.addEventListener("scroll", updateScrollCue);
    window.addEventListener("resize", updateScrollCue);
  }
  requestAnimationFrame(updateScrollCue);

  // Shortlist chips
  const shortEl = document.getElementById("shortlistChips");
  shortEl.innerHTML = "";
  if (shortlist.length) {
    shortlist.forEach(nm => {
      const b = document.createElement("button");
      b.className = "node-chip";
      b.textContent = `★ ${nm}`;
      b.addEventListener("click", () => onSelectName(nm));
      shortEl.appendChild(b);
    });
  } else {
    shortEl.innerHTML = '<span style="font-size:0.78rem;color:#94a3b8;">Click "☆ Save" to build your personal baby name shortlist.</span>';
  }

  // Live Wikipedia History & Famous People
  const histEl = document.getElementById("inspWikiHistory");
  const famEl = document.getElementById("inspFamousList");
  const reqName = profile.name;
  histEl.textContent = `Loading ${reqName}'s origin & history from Wikipedia…`;
  famEl.innerHTML = `<span style="font-size:0.8rem;color:#94a3b8;">Searching notable people named ${reqName} on Wikipedia…</span>`;

  fetchNameWikipediaData(reqName).then(wiki => {
    if (document.getElementById("inspName").textContent !== reqName) return;
    histEl.textContent = wiki.history_summary || profile.origin_note || `No Wikipedia given-name article found for ${reqName}.`;
    famEl.innerHTML = "";
    if (wiki.famous_people && wiki.famous_people.length) {
      wiki.famous_people.forEach(person => {
        const a = document.createElement("a");
        a.className = "famous-card";
        a.href = person.url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        const thumbHtml = person.thumbnail
          ? `<img class="famous-thumb" src="${person.thumbnail}" alt="${person.title}" loading="lazy" />`
          : `<div class="famous-thumb">⭐</div>`;
        a.innerHTML = `${thumbHtml}<div><strong>${person.title}</strong><p>${person.description}</p></div>`;
        famEl.appendChild(a);
      });
    } else {
      famEl.innerHTML = `<a class="node-chip" href="https://en.wikipedia.org/wiki/Special:Search?search=${encodeURIComponent(reqName)}" target="_blank" rel="noopener">Search "${reqName}" on Wikipedia ↗</a>`;
    }
    requestAnimationFrame(updateScrollCue);
  });
}
