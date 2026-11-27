/**
 * Interactive 60fps Force-Directed Connected Name Cloud Renderer
 * Supports all 3 story lenses:
 *   1. sound_alike   -> Phonetic cluster gravity + shared-sound edges
 *   2. gender_bridge -> Dual-pole (Boys left, Unisex center bridge, Girls right)
 *   3. constellation -> Star-constellation grouping + co-rising trajectory edges
 */

const CLUSTER_PALETTE = [
  "#38bdf8", "#f472b6", "#fde047", "#34d399", "#a78bfa",
  "#fb923c", "#22d3ee", "#f87171", "#4ade80", "#e879f9",
];

function hashColor(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = ((h << 5) - h + str.charCodeAt(i)) | 0;
  return CLUSTER_PALETTE[Math.abs(h) % CLUSTER_PALETTE.length];
}

export class ConnectedCloudGraph {
  constructor(canvas, { onSelectNode, onHoverEdge } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.onSelectNode = onSelectNode || (() => {});
    this.onHoverEdge = onHoverEdge || (() => {});

    this.nodes = [];
    this.edges = [];
    this.lens = "sound_alike";
    this.selectedId = null;
    this.hoveredId = null;
    this.draggingNode = null;
    this.dragMoved = false;
    this.alpha = 1.0;
    this.width = 800;
    this.height = 560;
    this.dpr = window.devicePixelRatio || 1;
    this.rafId = null;

    this._bindEvents();
    this._resize();
    window.addEventListener("resize", () => this._resize());
    this._loop();
  }

  _resize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    this.width = Math.max(360, Math.floor(rect.width));
    this.height = Math.max(460, Math.floor(rect.height));
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.reheat(0.45);
  }

  setGraph(snapshot, preserveSelection = true) {
    this.lens = snapshot.lens || "sound_alike";
    const prevPos = new Map(this.nodes.map(n => [n.id, { x: n.x, y: n.y }]));

    const counts = snapshot.nodes.map(n => n.count || 1);
    const minC = Math.min(...counts, 1);
    const maxC = Math.max(...counts, 10);

    // Compute constellation centers for Lens 3
    const groups = [...new Set(snapshot.nodes.map(n => n.constellation || n.group))];
    const groupCenters = new Map();
    groups.forEach((g, idx) => {
      const ang = (idx / Math.max(1, groups.length)) * Math.PI * 2 - Math.PI / 2;
      groupCenters.set(g, {
        x: this.width * 0.5 + Math.cos(ang) * Math.min(this.width, this.height) * 0.27,
        y: this.height * 0.5 + Math.sin(ang) * Math.min(this.width, this.height) * 0.25,
      });
    });
    this.groupCenters = groupCenters;

    this.nodes = snapshot.nodes.map((raw, idx) => {
      const norm = maxC > minC ? Math.sqrt((raw.count - minC) / (maxC - minC)) : 0.5;
      const radius = 16 + norm * 24;
      const old = prevPos.get(raw.id);

      let initX = old ? old.x : this.width * (0.2 + 0.6 * ((idx * 37) % 100) / 100);
      let initY = old ? old.y : this.height * (0.2 + 0.6 * ((idx * 53) % 100) / 100);
      if (!old && this.lens === "gender_bridge") {
        initX = raw.sex_profile === "M" ? this.width * 0.22 : (raw.sex_profile === "F" ? this.width * 0.78 : this.width * 0.5);
      } else if (!old && this.lens === "constellation") {
        const gc = groupCenters.get(raw.constellation);
        if (gc) { initX = gc.x + (Math.random() - 0.5) * 60; initY = gc.y + (Math.random() - 0.5) * 60; }
      }

      const color = this._nodeColor(raw);
      return { ...raw, x: initX, y: initY, vx: 0, vy: 0, radius, color };
    });

    const nodeMap = new Map(this.nodes.map(n => [n.id, n]));
    this.edges = (snapshot.edges || [])
      .map(e => ({ ...e, sourceNode: nodeMap.get(e.source), targetNode: nodeMap.get(e.target) }))
      .filter(e => e.sourceNode && e.targetNode);

    if (!preserveSelection || !nodeMap.has(this.selectedId)) {
      this.selectedId = this.nodes.length ? this.nodes[0].id : null;
    }
    this.reheat(1.0);
  }

  _nodeColor(node) {
    if (this.lens === "gender_bridge") {
      if (node.sex_profile === "M") return "#38bdf8";
      if (node.sex_profile === "F") return "#f472b6";
      return "#fde047";
    }
    if (this.lens === "constellation") {
      return node.constellation_color || hashColor(node.constellation || node.id);
    }
    return hashColor(node.phonetic_key || node.group || node.id);
  }

  selectNode(nameId) {
    this.selectedId = nameId;
    const found = this.nodes.find(n => n.id === nameId);
    if (found) this.onSelectNode(found, this.getNeighbors(nameId));
  }

  getNeighbors(nameId) {
    const out = [];
    for (const e of this.edges) {
      if (e.source === nameId) out.push({ id: e.target, label: e.label, weight: e.weight });
      else if (e.target === nameId) out.push({ id: e.source, label: e.label, weight: e.weight });
    }
    return out.sort((a, b) => (b.weight || 0) - (a.weight || 0));
  }

  reheat(amount = 0.85) {
    this.alpha = Math.max(this.alpha, amount);
  }

  _stepPhysics() {
    if (this.alpha < 0.008 && !this.draggingNode) return;
    const nodes = this.nodes;
    const W = this.width, H = this.height;
    const cx = W / 2, cy = H / 2;

    // 1. Repulsion + strict collision avoidance
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let dist = Math.hypot(dx, dy) || 0.01;
        const minDist = a.radius + b.radius + 14;
        if (dist < minDist) {
          const push = (minDist - dist) * 0.42;
          const nx = dx / dist, ny = dy / dist;
          a.vx -= nx * push; a.vy -= ny * push;
          b.vx += nx * push; b.vy += ny * push;
        } else if (dist < 220) {
          const rep = (1600 / (dist * dist)) * this.alpha;
          const nx = dx / dist, ny = dy / dist;
          a.vx -= nx * rep; a.vy -= ny * rep;
          b.vx += nx * rep; b.vy += ny * rep;
        }
      }
    }

    // 2. Edge spring attraction
    for (const e of this.edges) {
      const a = e.sourceNode, b = e.targetNode;
      const dx = b.x - a.x, dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 1;
      const targetLen = this.lens === "gender_bridge" ? 135 : (96 - Math.min(30, (e.weight || 0.7) * 28));
      const force = (dist - targetLen) * 0.045 * (e.weight || 0.7) * this.alpha;
      const nx = dx / dist, ny = dy / dist;
      a.vx += nx * force; a.vy += ny * force;
      b.vx -= nx * force; b.vy -= ny * force;
    }

    // 3. Lens-specific spatial gravity
    for (const n of nodes) {
      if (n === this.draggingNode) continue;
      if (this.lens === "gender_bridge") {
        // Horizontal pole target based on exact female percentage!
        const targetX = W * (0.14 + 0.72 * (n.female_pct / 100));
        n.vx += (targetX - n.x) * 0.08 * this.alpha;
        n.vy += (cy - n.y) * 0.03 * this.alpha;
      } else if (this.lens === "constellation") {
        const gc = this.groupCenters && this.groupCenters.get(n.constellation);
        const tx = gc ? gc.x : cx, ty = gc ? gc.y : cy;
        n.vx += (tx - n.x) * 0.045 * this.alpha;
        n.vy += (ty - n.y) * 0.045 * this.alpha;
      } else {
        n.vx += (cx - n.x) * 0.024 * this.alpha;
        n.vy += (cy - n.y) * 0.024 * this.alpha;
      }

      n.vx *= 0.82;
      n.vy *= 0.82;
      n.x = Math.max(n.radius + 14, Math.min(W - n.radius - 14, n.x + n.vx));
      n.y = Math.max(n.radius + 36, Math.min(H - n.radius - 36, n.y + n.vy));
    }
    this.alpha *= 0.985;
  }

  _draw() {
    const ctx = this.ctx;
    const W = this.width, H = this.height;
    ctx.clearRect(0, 0, W, H);

    // Subtle bridge guide backdrop for Lens 2
    if (this.lens === "gender_bridge") {
      const grad = ctx.createLinearGradient(0, 0, W, 0);
      grad.addColorStop(0, "rgba(56,189,248,0.08)");
      grad.addColorStop(0.5, "rgba(253,224,71,0.11)");
      grad.addColorStop(1, "rgba(244,114,182,0.08)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
      ctx.save();
      ctx.setLineDash([6, 8]);
      ctx.strokeStyle = "rgba(253,224,71,0.28)";
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(W / 2, 40); ctx.lineTo(W / 2, H - 40); ctx.stroke();
      ctx.restore();
    }

    const focusId = this.hoveredId || this.selectedId;
    const neighborSet = new Set();
    if (focusId) {
      neighborSet.add(focusId);
      for (const e of this.edges) {
        if (e.source === focusId) neighborSet.add(e.target);
        if (e.target === focusId) neighborSet.add(e.source);
      }
    }

    // Draw edges (label only hovered edges, max 3 labels, so bridges stay crisp & uncluttered)
    let labelsDrawn = 0;
    for (const e of this.edges) {
      const a = e.sourceNode, b = e.targetNode;
      const isActive = focusId && (e.source === focusId || e.target === focusId);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineWidth = isActive ? 2.6 : 1.25;
      ctx.strokeStyle = isActive
        ? "rgba(253, 224, 71, 0.85)"
        : (focusId ? "rgba(148, 163, 184, 0.12)" : "rgba(148, 163, 184, 0.28)");
      ctx.stroke();

      if (this.hoveredId && isActive && labelsDrawn < 3 && e.label && Math.hypot(b.x - a.x, b.y - a.y) > 95) {
        labelsDrawn++;
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        ctx.font = '600 10px "Inter", sans-serif';
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        const tw = ctx.measureText(e.label).width + 10;
        ctx.fillStyle = "rgba(7,11,24,0.88)";
        ctx.fillRect(mx - tw / 2, my - 8, tw, 16);
        ctx.fillStyle = "#fde047";
        ctx.fillText(e.label, mx, my);
      }
      ctx.restore();
    }

    // Draw nodes
    for (const n of this.nodes) {
      const isSelected = n.id === this.selectedId;
      const isHovered = n.id === this.hoveredId;
      const dimmed = focusId && !neighborSet.has(n.id);

      ctx.save();
      ctx.globalAlpha = dimmed ? 0.26 : 1.0;

      // Soft outer glow for selected / bridge / hovered nodes
      if (isSelected || isHovered || (this.lens === "gender_bridge" && n.sex_profile === "Unisex")) {
        ctx.shadowColor = isSelected ? "#fde047" : n.color;
        ctx.shadowBlur = isSelected ? 22 : 12;
      }

      ctx.beginPath();
      ctx.arc(n.x, n.y, n.radius, 0, Math.PI * 2);
      ctx.fillStyle = isSelected ? "#fde047" : n.color;
      ctx.fill();

      ctx.lineWidth = isSelected ? 3.5 : 1.8;
      ctx.strokeStyle = isSelected ? "#ffffff" : "rgba(255,255,255,0.6)";
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Node name label
      const fontSize = Math.max(10, Math.min(15, Math.round(n.radius * 0.44)));
      ctx.font = `800 ${fontSize}px "Inter", sans-serif`;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillStyle = "#070b18";
      ctx.fillText(n.id, n.x, n.y);
      ctx.restore();
    }
  }

  _loop() {
    this._stepPhysics();
    this._draw();
    this.rafId = requestAnimationFrame(() => this._loop());
  }

  _hitTest(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left, y = clientY - rect.top;
    for (let i = this.nodes.length - 1; i >= 0; i--) {
      const n = this.nodes[i];
      if (Math.hypot(x - n.x, y - n.y) <= n.radius + 4) return n;
    }
    return null;
  }

  _bindEvents() {
    this.canvas.addEventListener("pointerdown", e => {
      const hit = this._hitTest(e.clientX, e.clientY);
      if (hit) {
        this.draggingNode = hit;
        this.dragMoved = false;
        this.canvas.setPointerCapture(e.pointerId);
      }
    });
    this.canvas.addEventListener("pointermove", e => {
      if (this.draggingNode) {
        const rect = this.canvas.getBoundingClientRect();
        this.draggingNode.x = Math.max(24, Math.min(this.width - 24, e.clientX - rect.left));
        this.draggingNode.y = Math.max(36, Math.min(this.height - 36, e.clientY - rect.top));
        this.draggingNode.vx = 0; this.draggingNode.vy = 0;
        this.dragMoved = true;
        this.reheat(0.35);
        return;
      }
      const hit = this._hitTest(e.clientX, e.clientY);
      this.hoveredId = hit ? hit.id : null;
      this.canvas.style.cursor = hit ? "pointer" : "grab";
    });
    this.canvas.addEventListener("pointerup", e => {
      if (this.draggingNode) {
        const clicked = this.draggingNode;
        this.draggingNode = null;
        if (!this.dragMoved) this.selectNode(clicked.id);
      }
    });
    this.canvas.addEventListener("pointerleave", () => {
      this.hoveredId = null;
    });
  }
}
