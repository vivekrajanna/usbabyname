/**
 * Filterable Popular Names Leaderboard (Male & Female)
 * Defaults to "All Time", filterable by any individual year (1880–2025),
 * gender mode (Both | Male | Female), search text, and Top N.
 */

export function renderPopularLeaderboard({
  popularRankings,
  nameProfiles,
  selectedYear,      // "all_time" or numeric year string e.g. "1990"
  genderFilter,      // "both" | "M" | "F"
  limit,             // 25 | 50 | 100
  searchQuery,
  activeName,
  onSelectName,
}) {
  const container = document.getElementById("popularGrid");
  const titleEl = document.getElementById("popularTitle");
  const subEl = document.getElementById("popularSubtitle");
  if (!container || !popularRankings) return;

  const isAllTime = selectedYear === "all_time";
  const bucket = isAllTime
    ? popularRankings.all_time
    : (popularRankings.by_year && popularRankings.by_year[String(selectedYear)]);

  const years = Object.keys((popularRankings.by_year) || {}).map(Number).sort((a, b) => a - b);
  const spanLabel = years.length ? `${years[0]}–${years[years.length - 1]}` : "All Time";

  titleEl.textContent = isAllTime
    ? `🏆 Most Popular Baby Names — All Time (${spanLabel})`
    : `🏆 Most Popular Baby Names — ${selectedYear}`;
  subEl.textContent = "Click any name to view its full history, Wikipedia famous people & popularity timeline on the right.";

  container.innerHTML = "";
  container.className = "popular-grid" + (genderFilter === "both" ? "" : " single-col");

  if (!bucket) {
    container.innerHTML = `<p style="color:#94a3b8;padding:18px;">No ranking data found for ${selectedYear}.</p>`;
    return;
  }

  const q = (searchQuery || "").trim().toLowerCase();
  const cols = genderFilter === "both" ? ["M", "F"] : [genderFilter];

  cols.forEach(sex => {
    const rawRows = bucket[sex] || [];
    const filtered = (q ? rawRows.filter(r => r.name.toLowerCase().includes(q)) : rawRows).slice(0, limit);
    const maxCount = Math.max(...filtered.map(r => r.count), 1);

    const card = document.createElement("div");
    card.className = `rank-column ${sex === "M" ? "col-m" : "col-f"}`;

    const heading = sex === "M" ? "👦 Popular Male Names" : "👧 Popular Female Names";
    const totalShown = filtered.length;
    card.innerHTML = `
      <div class="rank-col-head">
        <h3>${heading}</h3>
        <span class="rank-col-meta">${isAllTime ? "All-Time Total" : selectedYear} • Top ${totalShown}</span>
      </div>
      <div class="rank-list"></div>
    `;

    const listEl = card.querySelector(".rank-list");
    if (!filtered.length) {
      listEl.innerHTML = `<div class="rank-empty">No matching names for "${searchQuery}".</div>`;
    } else {
      filtered.forEach(row => {
        const pct = Math.max(4, Math.round((row.count / maxCount) * 100));
        const prof = nameProfiles && nameProfiles[row.name];
        const peakHint = (isAllTime && prof) ? `Peak ${prof.peak_year}` : "";
        const medal = row.rank === 1 ? "🥇" : (row.rank === 2 ? "🥈" : (row.rank === 3 ? "🥉" : `#${row.rank}`));

        const btn = document.createElement("button");
        btn.className = "rank-row" + (row.name === activeName ? " active" : "");
        btn.innerHTML = `
          <span class="rank-num">${medal}</span>
          <div class="rank-main">
            <div class="rank-top">
              <strong class="rank-name">${row.name}</strong>
              <span class="rank-count">${Number(row.count).toLocaleString()}</span>
            </div>
            <div class="rank-bar-track">
              <div class="rank-bar-fill ${sex === "M" ? "fill-m" : "fill-f"}" style="width:${pct}%"></div>
            </div>
          </div>
          ${peakHint ? `<span class="rank-peak">${peakHint}</span>` : ""}
        `;
        btn.addEventListener("click", () => onSelectName(row.name));
        listEl.appendChild(btn);
      });
    }

    container.appendChild(card);
  });
}
