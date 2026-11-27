/**
 * Interactive Population & Male/Female Ratio Trends View (1880–2025)
 * Renders:
 *   1. Main Hero Dual-Axis Chart: Yearly Baby Population (Boys + Girls stacked area)
 *      overlaid with Male % and Female % ratio curves + interactive hover crosshair & tooltip.
 *   2. Companion Chart: "Age of Uniqueness" — Unique Names/Year vs. Top-10 Name Share %.
 */

const ERA_MARKERS = [
  { year: 1937, label: "SSA '37" },
  { year: 1957, label: "Boom '57" },
  { year: 1990, label: "Echo '90" },
  { year: 2007, label: "Peak '07" },
];

function fmtCount(n) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(0)}k`;
  return String(n);
}

export class TrendsController {
  constructor({ onSelectName } = {}) {
    this.onSelectName = onSelectName || (() => {});
    this.macro = [];
    this.range = "all"; // "all" | "modern" (1935+) | "boom" (1945-1975) | "recent" (1980+)
    this.showPop = true;
    this.showMaleRatio = true;
    this.showFemaleRatio = true;
    this.showEras = true;
    this.hoverIdx = null;
    this.bound = false;
  }

  setData(yearlyMacro) {
    this.macro = (yearlyMacro || []).slice().sort((a, b) => a.year - b.year);
    if (!this.bound) {
      this._bindControls();
      this.bound = true;
    }
    this.render();
  }

  _filteredRows() {
    if (!this.macro.length) return [];
    if (this.range === "modern") return this.macro.filter(r => r.year >= 1935);
    if (this.range === "boom") return this.macro.filter(r => r.year >= 1945 && r.year <= 1975);
    if (this.range === "recent") return this.macro.filter(r => r.year >= 1980);
    return this.macro;
  }

  _bindControls() {
    document.querySelectorAll("#trendsRangePills .g-pill").forEach(btn => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("#trendsRangePills .g-pill").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        this.range = btn.dataset.range;
        this.hoverIdx = null;
        this.render();
      });
    });

    const toggleMap = [
      ["togglePopArea", "showPop"],
      ["toggleMaleLine", "showMaleRatio"],
      ["toggleFemaleLine", "showFemaleRatio"],
      ["toggleEraMarkers", "showEras"],
    ];
    toggleMap.forEach(([id, prop]) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener("click", () => {
        this[prop] = !this[prop];
        el.classList.toggle("active", this[prop]);
        this.render();
      });
    });

    const popCanvas = document.getElementById("popTrendsCanvas");
    const tooltip = document.getElementById("trendsTooltip");
    if (popCanvas) {
      popCanvas.addEventListener("pointermove", e => {
        const rows = this._filteredRows();
        if (!rows.length) return;
        const rect = popCanvas.getBoundingClientRect();
        const padL = 62, padR = 58;
        const x = e.clientX - rect.left;
        const t = Math.max(0, Math.min(1, (x - padL) / Math.max(1, rect.width - padL - padR)));
        const idx = Math.round(t * (rows.length - 1));
        this.hoverIdx = idx;
        this._drawPopulationChart(rows);
        if (tooltip) {
          const r = rows[idx];
          tooltip.hidden = false;
          const boys = r.boys_births != null ? r.boys_births : Math.round(r.total_births * (r.male_pct || 50) / 100);
          const girls = r.girls_births != null ? r.girls_births : (r.total_births - boys);
          const mPct = r.male_pct != null ? r.male_pct : (boys / Math.max(1, r.total_births) * 100);
          const fPct = r.female_pct != null ? r.female_pct : (100 - mPct);
          tooltip.innerHTML = `
            <div class="tt-yr">${r.year}</div>
            <div>Total Births: <strong>${Number(r.total_births).toLocaleString()}</strong></div>
            <div style="color:#7dd3fc">👦 Male: <strong>${boys.toLocaleString()} (${mPct.toFixed(1)}%)</strong></div>
            <div style="color:#f9a8d4">👧 Female: <strong>${girls.toLocaleString()} (${fPct.toFixed(1)}%)</strong></div>
            <div class="tt-leaders">#1 Boy: <strong>${r.top_boy}</strong> • #1 Girl: <strong>${r.top_girl}</strong></div>
          `;
          const leftPx = Math.min(rect.width - 235, Math.max(12, x + 14));
          tooltip.style.left = `${leftPx}px`;
        }
      });
      popCanvas.addEventListener("pointerleave", () => {
        this.hoverIdx = null;
        if (tooltip) tooltip.hidden = true;
        this._drawPopulationChart(this._filteredRows());
      });
      popCanvas.addEventListener("click", () => {
        const rows = this._filteredRows();
        if (this.hoverIdx != null && rows[this.hoverIdx]) {
          const r = rows[this.hoverIdx];
          if (r.top_boy) this.onSelectName(r.top_boy);
        }
      });
    }

    window.addEventListener("resize", () => {
      const stage = document.getElementById("trendsStage");
      if (stage && !stage.hidden) this.render();
    });
  }

  render() {
    const rows = this._filteredRows();
    if (!rows.length) return;
    this._renderKpis(rows);
    this._drawPopulationChart(rows);
    this._drawDiversityChart(rows);
  }

  _renderKpis(rows) {
    const wrap = document.getElementById("trendsKpis");
    if (!wrap) return;
    const totalBirths = rows.reduce((s, r) => s + Number(r.total_births || 0), 0);
    const totalBoys = rows.reduce((s, r) => s + Number(r.boys_births || 0), 0);
    const totalGirls = rows.reduce((s, r) => s + Number(r.girls_births || 0), 0);
    const peakRow = rows.reduce((best, r) => (r.total_births > best.total_births ? r : best), rows[0]);
    const mPct = totalBirths ? ((totalBoys / totalBirths) * 100).toFixed(1) : "50.0";
    const fPct = totalBirths ? ((totalGirls / totalBirths) * 100).toFixed(1) : "50.0";
    const first = rows[0], last = rows[rows.length - 1];

    wrap.innerHTML = `
      <div class="kpi-card">
        <span>Total Births (${first.year}–${last.year})</span>
        <strong>${fmtCount(totalBirths)}</strong>
      </div>
      <div class="kpi-card">
        <span>Peak Population Year</span>
        <strong>${peakRow.year} (${fmtCount(peakRow.total_births)})</strong>
      </div>
      <div class="kpi-card">
        <span>Overall M / F Ratio</span>
        <strong><span style="color:#38bdf8">${mPct}% M</span> / <span style="color:#f472b6">${fPct}% F</span></strong>
      </div>
      <div class="kpi-card">
        <span>Top-10 Name Share Shift</span>
        <strong>${first.top10_share_pct}% → ${last.top10_share_pct}%</strong>
      </div>
    `;
  }

  _prepCanvas(canvas, cssHeight) {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.parentElement.getBoundingClientRect();
    const W = Math.max(360, Math.floor(rect.width - 28));
    const H = cssHeight;
    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, W, H };
  }

  _drawPopulationChart(rows) {
    const canvas = document.getElementById("popTrendsCanvas");
    if (!canvas || !rows.length) return;
    const { ctx, W, H } = this._prepCanvas(canvas, 320);

    const pad = { l: 62, r: 58, t: 28, b: 34 };
    const plotW = W - pad.l - pad.r;
    const plotH = H - pad.t - pad.b;

    const minY = rows[0].year, maxY = rows[rows.length - 1].year;
    const maxPop = Math.max(...rows.map(r => r.total_births), 100);
    // Right axis spans 30%..70% (or 0%..100% if data exceeds 70%) so M/F ratio crossover is super clear!
    const maxPctObserved = Math.max(...rows.map(r => Math.max(r.male_pct || 50, r.female_pct || 50)));
    const minPctObserved = Math.min(...rows.map(r => Math.min(r.male_pct || 50, r.female_pct || 50)));
    const ratioMin = minPctObserved < 30 ? 0 : 25;
    const ratioMax = maxPctObserved > 75 ? 100 : 75;

    const xOf = idx => pad.l + (idx / Math.max(1, rows.length - 1)) * plotW;
    const yPop = v => pad.t + plotH - (v / maxPop) * plotH;
    const yRatio = pct => pad.t + plotH - ((pct - ratioMin) / Math.max(1, ratioMax - ratioMin)) * plotH;

    // Horizontal gridlines
    ctx.strokeStyle = "rgba(148,163,184,0.14)";
    ctx.lineWidth = 1;
    ctx.font = '600 10px "Inter", sans-serif';
    for (let i = 0; i <= 4; i++) {
      const gy = pad.t + (plotH * i) / 4;
      ctx.beginPath(); ctx.moveTo(pad.l, gy); ctx.lineTo(W - pad.r, gy); ctx.stroke();
      const popVal = maxPop * (1 - i / 4);
      ctx.fillStyle = "#94a3b8"; ctx.textAlign = "right"; ctx.textBaseline = "middle";
      ctx.fillText(fmtCount(popVal), pad.l - 8, gy);

      const pctVal = ratioMax - ((ratioMax - ratioMin) * i) / 4;
      ctx.fillStyle = "#fde047"; ctx.textAlign = "left";
      ctx.fillText(`${Math.round(pctVal)}%`, W - pad.r + 8, gy);
    }

    // 50% Equilibrium reference line
    if (50 >= ratioMin && 50 <= ratioMax) {
      const y50 = yRatio(50);
      ctx.save();
      ctx.setLineDash([5, 6]);
      ctx.strokeStyle = "rgba(253,224,71,0.38)";
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(pad.l, y50); ctx.lineTo(W - pad.r, y50); ctx.stroke();
      ctx.fillStyle = "rgba(253,224,71,0.75)";
      ctx.textAlign = "right"; ctx.fillText("50% Parity", W - pad.r - 6, y50 - 8);
      ctx.restore();
    }

    // 1. Stacked Population Area (Girls base + Boys stacked on top = Total Population!)
    if (this.showPop) {
      // Girls area (bottom)
      ctx.beginPath();
      rows.forEach((r, i) => {
        const g = r.girls_births != null ? r.girls_births : r.total_births * 0.5;
        const x = xOf(i), y = yPop(g);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.lineTo(xOf(rows.length - 1), pad.t + plotH);
      ctx.lineTo(xOf(0), pad.t + plotH);
      ctx.closePath();
      ctx.fillStyle = "rgba(244, 114, 182, 0.24)";
      ctx.fill();

      // Boys stacked area (between girls and total_births)
      ctx.beginPath();
      rows.forEach((r, i) => {
        const x = xOf(i), y = yPop(r.total_births);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      for (let i = rows.length - 1; i >= 0; i--) {
        const g = rows[i].girls_births != null ? rows[i].girls_births : rows[i].total_births * 0.5;
        ctx.lineTo(xOf(i), yPop(g));
      }
      ctx.closePath();
      ctx.fillStyle = "rgba(56, 189, 248, 0.26)";
      ctx.fill();

      // Total Population silhouette stroke
      ctx.beginPath();
      rows.forEach((r, i) => {
        const x = xOf(i), y = yPop(r.total_births);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = "rgba(226, 232, 240, 0.55)";
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    // 2. Historical Era Vertical Markers
    if (this.showEras) {
      ERA_MARKERS.forEach(mk => {
        const idx = rows.findIndex(r => r.year === mk.year);
        if (idx < 0) return;
        const ex = xOf(idx);
        ctx.save();
        ctx.setLineDash([3, 4]);
        ctx.strokeStyle = "rgba(148,163,184,0.35)";
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(ex, pad.t); ctx.lineTo(ex, pad.t + plotH); ctx.stroke();
        ctx.fillStyle = "#cbd5e1";
        ctx.font = '700 10px "Inter", sans-serif';
        ctx.textAlign = "center";
        ctx.fillText(mk.label, Math.max(pad.l + 48, Math.min(W - pad.r - 48, ex)), pad.t - 10);
        ctx.restore();
      });
    }

    // 3. Overlaid Male % Ratio Line (bright glowing cyan)
    if (this.showMaleRatio) {
      ctx.save();
      ctx.beginPath();
      rows.forEach((r, i) => {
        const x = xOf(i), y = yRatio(r.male_pct != null ? r.male_pct : 50);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 2.8;
      ctx.shadowColor = "rgba(56,189,248,0.6)"; ctx.shadowBlur = 8;
      ctx.stroke();
      ctx.restore();
    }

    // 4. Overlaid Female % Ratio Line (bright glowing rose)
    if (this.showFemaleRatio) {
      ctx.save();
      ctx.beginPath();
      rows.forEach((r, i) => {
        const x = xOf(i), y = yRatio(r.female_pct != null ? r.female_pct : 50);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = "#f472b6";
      ctx.lineWidth = 2.8;
      ctx.shadowColor = "rgba(244,114,182,0.6)"; ctx.shadowBlur = 8;
      ctx.stroke();
      ctx.restore();
    }

    // X-axis year ticks
    ctx.fillStyle = "#94a3b8"; ctx.font = '600 10px "Inter", sans-serif';
    ctx.textAlign = "center"; ctx.textBaseline = "top";
    const tickCount = Math.min(8, rows.length);
    for (let i = 0; i < tickCount; i++) {
      const idx = Math.round((i / Math.max(1, tickCount - 1)) * (rows.length - 1));
      ctx.fillText(String(rows[idx].year), xOf(idx), pad.t + plotH + 10);
    }

    // Hover crosshair + highlight dots
    if (this.hoverIdx != null && rows[this.hoverIdx]) {
      const r = rows[this.hoverIdx];
      const hx = xOf(this.hoverIdx);
      ctx.save();
      ctx.strokeStyle = "#fde047"; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(hx, pad.t); ctx.lineTo(hx, pad.t + plotH); ctx.stroke();

      if (this.showMaleRatio) {
        ctx.fillStyle = "#38bdf8"; ctx.beginPath();
        ctx.arc(hx, yRatio(r.male_pct != null ? r.male_pct : 50), 5, 0, Math.PI * 2); ctx.fill();
      }
      if (this.showFemaleRatio) {
        ctx.fillStyle = "#f472b6"; ctx.beginPath();
        ctx.arc(hx, yRatio(r.female_pct != null ? r.female_pct : 50), 5, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
  }

  _drawDiversityChart(rows) {
    const canvas = document.getElementById("diversityTrendsCanvas");
    if (!canvas || !rows.length) return;
    const { ctx, W, H } = this._prepCanvas(canvas, 175);

    const pad = { l: 62, r: 58, t: 18, b: 28 };
    const plotW = W - pad.l - pad.r;
    const plotH = H - pad.t - pad.b;

    const maxUnique = Math.max(...rows.map(r => r.unique_names), 100);
    const maxShare = Math.max(...rows.map(r => r.top10_share_pct), 25);

    const xOf = idx => pad.l + (idx / Math.max(1, rows.length - 1)) * plotW;
    const yUnique = v => pad.t + plotH - (v / maxUnique) * plotH;
    const yShare = v => pad.t + plotH - (v / maxShare) * plotH;

    ctx.strokeStyle = "rgba(148,163,184,0.14)";
    ctx.lineWidth = 1;
    ctx.font = '600 10px "Inter", sans-serif';
    for (let i = 0; i <= 2; i++) {
      const gy = pad.t + (plotH * i) / 2;
      ctx.beginPath(); ctx.moveTo(pad.l, gy); ctx.lineTo(W - pad.r, gy); ctx.stroke();
      ctx.fillStyle = "#34d399"; ctx.textAlign = "right"; ctx.textBaseline = "middle";
      ctx.fillText(fmtCount(maxUnique * (1 - i / 2)), pad.l - 8, gy);
      ctx.fillStyle = "#fb923c"; ctx.textAlign = "left";
      ctx.fillText(`${Math.round(maxShare * (1 - i / 2))}%`, W - pad.r + 8, gy);
    }

    // Unique Names Area (emerald green)
    ctx.beginPath();
    rows.forEach((r, i) => {
      const x = xOf(i), y = yUnique(r.unique_names);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = "#34d399"; ctx.lineWidth = 2.4; ctx.stroke();
    ctx.lineTo(xOf(rows.length - 1), pad.t + plotH);
    ctx.lineTo(xOf(0), pad.t + plotH);
    ctx.closePath();
    ctx.fillStyle = "rgba(52, 211, 153, 0.16)";
    ctx.fill();

    // Top-10 Concentration % Line (orange)
    ctx.beginPath();
    rows.forEach((r, i) => {
      const x = xOf(i), y = yShare(r.top10_share_pct);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = "#fb923c"; ctx.lineWidth = 2.4; ctx.stroke();

    ctx.fillStyle = "#94a3b8"; ctx.textAlign = "center"; ctx.textBaseline = "top";
    const tickCount = Math.min(8, rows.length);
    for (let i = 0; i < tickCount; i++) {
      const idx = Math.round((i / Math.max(1, tickCount - 1)) * (rows.length - 1));
      ctx.fillText(String(rows[idx].year), xOf(idx), pad.t + plotH + 8);
    }
  }
}
