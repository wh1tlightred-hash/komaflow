/**
 * Interactive 审片室 (Review Room) Freehand Circle / Region Annotation Overlay.
 * Draws directly on a transparent canvas layered above the 16:9 monitor and
 * produces normalized bounding boxes + marked-up PNG screenshots for AI agents.
 */
import { clamp } from '../engine/curves.js';

export class ReviewCanvas {
  constructor(canvas, onSelectionComplete) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onSelectionComplete = onSelectionComplete;
    this.enabled = false;
    this.drawing = false;
    this.points = [];
    this.bbox = null;

    this._onPointerDown = this._onPointerDown.bind(this);
    this._onPointerMove = this._onPointerMove.bind(this);
    this._onPointerUp = this._onPointerUp.bind(this);

    canvas.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    this.canvas.classList.toggle('review-active', enabled);
    if (!enabled) {
      this.clear();
    }
  }

  clear() {
    this.points = [];
    this.bbox = null;
    this.drawing = false;
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  _getNormalizedPoint(e) {
    const rect = this.canvas.getBoundingClientRect();
    const x = clamp((e.clientX - rect.left) / Math.max(1, rect.width));
    const y = clamp((e.clientY - rect.top) / Math.max(1, rect.height));
    return { x, y };
  }

  _onPointerDown(e) {
    if (!this.enabled) return;
    e.preventDefault();
    this.drawing = true;
    this.points = [this._getNormalizedPoint(e)];
    this.bbox = null;
    this.render();
  }

  _onPointerMove(e) {
    if (!this.enabled || !this.drawing) return;
    this.points.push(this._getNormalizedPoint(e));
    this.render();
  }

  _onPointerUp() {
    if (!this.enabled || !this.drawing) return;
    this.drawing = false;
    if (this.points.length < 3) {
      // Treat single click as a neat circle around clicked spot
      const p = this.points[0] || { x: 0.5, y: 0.5 };
      this.bbox = {
        x: clamp(p.x - 0.08),
        y: clamp(p.y - 0.08),
        w: 0.16,
        h: 0.16,
      };
      this.points = makeCirclePoints(p.x, p.y, 0.08, 0.11);
    } else {
      const xs = this.points.map((p) => p.x);
      const ys = this.points.map((p) => p.y);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      this.bbox = {
        x: round3(minX),
        y: round3(minY),
        w: round3(Math.max(0.03, maxX - minX)),
        h: round3(Math.max(0.03, maxY - minY)),
      };
    }
    this.render();
    if (this.onSelectionComplete) {
      this.onSelectionComplete({ bbox: this.bbox, points: this.points });
    }
  }

  render() {
    const { ctx, canvas } = this;
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    if (this.points.length === 0) return;

    ctx.save();
    // Subtle translucent fill inside drawn loop
    if (this.points.length > 2) {
      ctx.beginPath();
      this.points.forEach((p, idx) => {
        if (idx === 0) ctx.moveTo(p.x * W, p.y * H);
        else ctx.lineTo(p.x * W, p.y * H);
      });
      if (!this.drawing) ctx.closePath();
      ctx.fillStyle = 'rgba(229, 57, 46, 0.12)';
      ctx.fill();

      // Signature Chiaki vermilion review stroke
      ctx.strokeStyle = '#E5392E';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    }

    // Precision bbox corners after release
    if (this.bbox && !this.drawing) {
      const bx = this.bbox.x * W;
      const by = this.bbox.y * H;
      const bw = this.bbox.w * W;
      const bh = this.bbox.h * H;
      ctx.strokeStyle = 'rgba(245, 243, 238, 0.72)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 5]);
      ctx.strokeRect(bx, by, bw, bh);
      ctx.setLineDash([]);

      // Coordinate tag pill
      const tag = `[${(this.bbox.x * 100).toFixed(0)}%, ${(this.bbox.y * 100).toFixed(0)}%]`;
      ctx.font = '600 13px "JetBrains Mono", monospace';
      const tw = ctx.measureText(tag).width + 14;
      const ty = Math.max(26, by - 8);
      ctx.fillStyle = '#E5392E';
      ctx.fillRect(bx, ty - 20, tw, 22);
      ctx.fillStyle = '#FFFFFF';
      ctx.textBaseline = 'middle';
      ctx.fillText(tag, bx + 7, ty - 9);
    }
    ctx.restore();
  }

  /**
   * Composite the paused video frame canvas + red review annotation into a single PNG Data URL.
   */
  composeMarkedScreenshot(stageCanvas) {
    const out = document.createElement('canvas');
    out.width = stageCanvas.width;
    out.height = stageCanvas.height;
    const octx = out.getContext('2d');
    octx.drawImage(stageCanvas, 0, 0);
    octx.drawImage(this.canvas, 0, 0, out.width, out.height);
    return out.toDataURL('image/png');
  }
}

function makeCirclePoints(cx, cy, rx, ry) {
  const pts = [];
  for (let i = 0; i <= 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    pts.push({ x: clamp(cx + Math.cos(a) * rx), y: clamp(cy + Math.sin(a) * ry) });
  }
  return pts;
}

function round3(n) {
  return Math.round(n * 1000) / 1000;
}
