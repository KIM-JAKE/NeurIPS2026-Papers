"use strict";

window.PosterMap = class PosterMap {
  constructor({ view, canvas, onSelect, onVenueSelect, onHover, onZoom }) {
    this.view = view;
    this.canvas = canvas;
    this.context = canvas.getContext("2d");
    this.onSelect = onSelect;
    this.onVenueSelect = onVenueSelect;
    this.mode = "venue";
    this.onHover = onHover;
    this.onZoom = onZoom;
    this.width = 1230;
    this.height = 655;
    this.points = new Map();
    this.pointers = new Map();
    this.zoom = 1;
    this.saved = new Set();
    this.origin = { x: 0, y: 0 };
    this.dirty = false;
    this.dragged = false;
    this.bind();
    new ResizeObserver(() => this.resize()).observe(view);
  }

  resize() {
    const { width, height } = this.view.getBoundingClientRect();
    if (width < 1 || height < 1) return;
    if (width === this.viewWidth && height === this.viewHeight) return;
    const previousCenter = this.viewWidth && this.toPlan(this.viewWidth / 2, this.viewHeight / 2);
    const ratio = this.zoom / (this.minZoom || this.zoom);
    this.viewWidth = width;
    this.viewHeight = height;
    this.dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.canvas.width = Math.round(width * this.dpr);
    this.canvas.height = Math.round(height * this.dpr);
    this.minZoom = Math.min((width - 12) / this.width, (height - 12) / this.height);
    this.maxZoom = Math.max(4.1, this.minZoom * 4);
    if (previousCenter && ratio > 1.01) {
      this.zoom = Math.min(ratio * this.minZoom, this.maxZoom);
      this.centerOn(previousCenter);
    } else {
      this.fit();
    }
  }

  fit() {
    if (!this.viewWidth) return;
    this.zoom = this.minZoom;
    this.centerOn({ x: this.width / 2, y: this.height / 2 });
    this.onZoom();
  }

  centerOn(point) {
    this.origin.x = this.viewWidth / 2 - point.x * this.zoom;
    this.origin.y = this.viewHeight / 2 - point.y * this.zoom;
    this.clamp();
    this.requestDraw();
  }

  clamp() {
    for (const [axis, viewLength, planLength] of [
      ["x", this.viewWidth, this.width], ["y", this.viewHeight, this.height],
    ]) {
      const scaled = planLength * this.zoom;
      this.origin[axis] = scaled <= viewLength
        ? (viewLength - scaled) / 2
        : Math.max(viewLength - scaled - 15, Math.min(15, this.origin[axis]));
    }
  }

  toPlan(x, y) {
    return { x: (x - this.origin.x) / this.zoom, y: (y - this.origin.y) / this.zoom };
  }

  zoomAt(factor, x = this.viewWidth / 2, y = this.viewHeight / 2) {
    if (!this.viewWidth) return;
    const anchor = this.toPlan(x, y);
    this.zoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.zoom * factor));
    this.origin = { x: x - anchor.x * this.zoom, y: y - anchor.y * this.zoom };
    this.clamp();
    this.requestDraw();
    this.onHover(null);
    this.onZoom();
  }

  pan(dx, dy) {
    this.origin.x += dx;
    this.origin.y += dy;
    this.clamp();
    this.requestDraw();
  }

  static point(row, board) {
    const column = row - 2;
    return {
      x: 91 + column * 21 + Math.floor(column / 12) * 12 + (column % 2 ? -2 : 2),
      y: 107 + board * 16.6 + (board >= 14 ? 28 : 0),
    };
  }

  setMode(mode, hall) {
    if (mode !== this.mode) {
      this.mode = mode;
      this.hover = null;
      this.venueHover = null;
      this.fit();
    }
    this.hall = hall;
    this.requestDraw();
  }

  load(papers, saved, selected, savedOnly) {
    this.points.clear();
    this.hover = null;
    this.saved = saved;
    this.selected = selected;
    this.savedOnly = savedOnly;
    for (const paper of papers) {
      if (!paper.position) continue;
      let point = this.points.get(paper.board);
      if (!point) {
        point = { ...PosterMap.point(...paper.position), board: paper.board, papers: [] };
        this.points.set(paper.board, point);
      }
      point.papers.push(paper);
    }
    this.requestDraw();
  }

  focus(board) {
    const point = this.points.get(board);
    if (!point || !this.viewWidth) return;
    this.zoom = Math.min(this.maxZoom, Math.max(this.zoom, this.viewWidth < 520 ? 2.6 : 1.95));
    this.centerOn(point);
    this.onZoom();
  }

  visible(point) {
    return !this.savedOnly || point.papers.some(paper => this.saved.has(paper.id))
      || point.papers.some(paper => paper.id === this.selected);
  }

  nearest(x, y) {
    const target = this.toPlan(x, y);
    let closest = null;
    let best = Infinity;
    const radiusX = this.zoom < .65 ? 12 : 10;
    const radiusY = this.zoom < .65 ? 11 : 8.5;
    for (const point of this.points.values()) {
      if (!this.visible(point)) continue;
      const dx = Math.abs(target.x - point.x);
      const dy = Math.abs(target.y - point.y);
      if (dx > radiusX || dy > radiusY) continue;
      const d = dx * dx + dy * dy;
      if (d < best) {
        best = d;
        closest = point;
      }
    }
    return closest;
  }

  bind() {
    const { canvas } = this;
    const local = event => {
      const rect = canvas.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };
    canvas.addEventListener("pointerdown", event => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      const point = local(event);
      if (!this.pointers.size) {
        this.dragged = false;
        this.press = point;
      }
      this.pointers.set(event.pointerId, point);
      canvas.setPointerCapture(event.pointerId);
      this.onHover(null);
    });
    canvas.addEventListener("pointermove", event => {
      const point = local(event);
      if (this.pointers.has(event.pointerId)) {
        const old = this.pointers.get(event.pointerId);
        if (this.pointers.size === 1) {
          const wasDragging = this.dragged;
          this.dragged ||= Math.hypot(point.x - this.press.x, point.y - this.press.y) > 5;
          const anchor = wasDragging ? old : this.press;
          if (this.dragged) this.pan(point.x - anchor.x, point.y - anchor.y);
        } else {
          this.dragged = true;
          const other = [...this.pointers.entries()].find(([id]) => id !== event.pointerId)[1];
          const distance = Math.hypot(old.x - other.x, old.y - other.y);
          if (distance > 0) {
            this.zoomAt(Math.hypot(point.x - other.x, point.y - other.y) / distance,
              (old.x + other.x) / 2, (old.y + other.y) / 2);
          }
          this.pan((point.x - old.x) / 2, (point.y - old.y) / 2);
        }
        this.pointers.set(event.pointerId, point);
        this.view.classList.toggle("dragging", this.dragged);
      } else if (event.pointerType === "mouse") {
        if (this.mode === "venue") {
          const hall = ICC_VENUE.hit(this.toPlan(point.x, point.y));
          if (hall?.id !== this.venueHover) {
            this.venueHover = hall?.id;
            this.requestDraw();
          }
          return;
        }
        const nearest = this.nearest(point.x, point.y);
        if (this.hover !== nearest) {
          this.hover = nearest;
          this.onHover(nearest);
          this.requestDraw();
        }
      }
    });
    const release = (event, clicked) => {
      if (!this.pointers.delete(event.pointerId)) return;
      if (this.pointers.size) return;
      this.view.classList.remove("dragging");
      if (clicked && !this.dragged) {
        const { x, y } = local(event);
        if (this.mode === "venue") {
          const hall = ICC_VENUE.hit(this.toPlan(x, y));
          if (hall) this.onVenueSelect(hall.id);
        } else if (event.pointerType === "touch" && this.zoom < .57) {
          this.zoomAt(2.6 / this.zoom, x, y);
        } else {
          const board = this.nearest(x, y);
          if (board) this.onSelect(board.papers);
        }
      }
    };
    canvas.addEventListener("pointerup", event => release(event, true));
    canvas.addEventListener("pointercancel", event => release(event, false));
    canvas.addEventListener("lostpointercapture", event => release(event, false));
    canvas.addEventListener("pointerleave", () => {
      this.hover = null;
      this.venueHover = null;
      this.onHover(null);
      this.requestDraw();
    });
    canvas.addEventListener("wheel", event => {
      if (!event.ctrlKey && !event.metaKey && !this.view.matches(":focus-within")) return;
      event.preventDefault();
      const { x, y } = local(event);
      this.zoomAt(Math.exp(-event.deltaY * .003), x, y);
    }, { passive: false });
    this.view.addEventListener("keydown", event => {
      if (event.target !== this.view) return;
      const offsets = { ArrowLeft: [45, 0], ArrowRight: [-45, 0], ArrowUp: [0, 45], ArrowDown: [0, -45] };
      if (event.key in offsets) this.pan(...offsets[event.key]);
      else if (event.key === "+" || event.key === "=") this.zoomAt(1.36);
      else if (event.key === "-") this.zoomAt(1 / 1.36);
      else if (event.key === "0") this.fit();
      else return;
      event.preventDefault();
    });
  }

  requestDraw() {
    if (this.dirty || !this.viewWidth) return;
    this.dirty = true;
    requestAnimationFrame(() => {
      this.dirty = false;
      this.draw();
    });
  }

  draw() {
    const c = this.context;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.clearRect(0, 0, this.viewWidth, this.viewHeight);
    c.translate(this.origin.x, this.origin.y);
    c.scale(this.zoom, this.zoom);
    if (this.mode === "venue") {
      ICC_VENUE.draw(c, this.hall, this.venueHover);
      return;
    }
    this.drawFloor(c);
    let selectedPoint;
    for (const point of this.points.values()) {
      this.drawBoard(c, point);
      if (point.papers.some(paper => paper.id === this.selected)) selectedPoint = point;
    }
    if (selectedPoint) this.drawLabel(c, selectedPoint);
  }

  drawFloor(c) {
    const rect = (x, y, w, h, fill, stroke, radius = 4) => {
      c.beginPath();
      c.roundRect(x, y, w, h, radius);
      if (fill) {
        c.fillStyle = fill;
        c.fill();
      }
      if (stroke) {
        c.strokeStyle = stroke;
        c.stroke();
      }
    };
    c.lineWidth = 2;
    rect(36, 56, 1160, 548, "#f8f9f2", "#9aaa9a", 12);
    c.lineWidth = 1;
    rect(43, 63, 1146, 534, null, "#c3d0bf", 8);
    rect(60, 92, 1106, 477, "#e7ede1", "#d7e0d3");
    for (let group = 0; group < 4; group++) {
      const start = 2 + group * 12;
      const end = start + 11;
      const first = PosterMap.point(start, 0);
      const last = PosterMap.point(end, 26);
      rect(first.x - 12, 96, last.x - first.x + 24, 221, "#f3f5ec", "#dee4d7");
      rect(first.x - 12, 345, last.x - first.x + 24, 210, "#f3f5ec", "#dee4d7");
    }
    c.strokeStyle = "#a7bca8";
    c.setLineDash([4, 7]);
    c.beginPath();
    c.moveTo(64, 331);
    c.lineTo(1161, 331);
    c.stroke();
    c.setLineDash([]);
    for (let row = 2; row <= 49; row++) {
      const { x, y } = PosterMap.point(row, 0);
      const lastY = PosterMap.point(row, 26).y;
      rect(x - 6.75, y - 7.5, 13.5, 218, "#e8eee3", null, 2);
      rect(x - 6.75, PosterMap.point(row, 14).y - 7.5, 13.5, 216, "#e8eee3", null, 2);
      c.fillStyle = "#4d6855";
      c.font = "650 13px system-ui";
      c.textAlign = "center";
      c.fillText(String(row).padStart(2, "0"), x, 84);
      c.fillText(String(row).padStart(2, "0"), x, lastY + 37);
    }
    for (const number of [0, 5, 10, 14, 20, 26]) {
      c.fillStyle = "#546d59";
      c.font = "620 12px system-ui";
      c.textAlign = "center";
      const { y } = PosterMap.point(2, number);
      c.fillText(String(number).padStart(2, "0"), 58, y + 4);
      c.fillText(String(number).padStart(2, "0"), 1174, y + 4);
    }
    c.fillStyle = "#314e3c";
    c.textAlign = "left";
    c.font = "750 22px system-ui";
    c.fillText("EXHIBITION HALLS 1–4", 36, 38);
    c.textAlign = "right";
    c.font = "650 16px system-ui";
    c.fillText("ICC SYDNEY  /  LEVEL 1", 1196, 38);
    c.textAlign = "center";
    c.fillStyle = "#4d6855";
    c.font = "650 16px system-ui";
    c.fillText("SCHEMATIC BOARD GRID  ·  ROWS 02–49", 615, 633);
  }

  drawLabel(c, point) {
    const x = point.x * this.zoom + this.origin.x;
    const y = point.y * this.zoom + this.origin.y - Math.max(9, 8 * this.zoom);
    if (x < 0 || x > this.viewWidth || y < 29 || y > this.viewHeight) return;
    c.save();
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.font = "700 13px system-ui";
    const width = c.measureText(point.board).width + 16;
    const left = Math.min(this.viewWidth - width - 3, Math.max(3, x - width / 2));
    c.fillStyle = "#63331d";
    c.beginPath();
    c.roundRect(left, y - 27, width, 23, 5);
    c.fill();
    c.beginPath();
    c.moveTo(x - 4, y - 5);
    c.lineTo(x + 4, y - 5);
    c.lineTo(x, y);
    c.fill();
    c.fillStyle = "white";
    c.textAlign = "center";
    c.fillText(point.board, left + width / 2, y - 11);
    c.restore();
  }

  drawBoard(c, point) {
    const { x, y, papers, board } = point;
    if (x * this.zoom + this.origin.x < -50 || x * this.zoom + this.origin.x > this.viewWidth + 50
      || y * this.zoom + this.origin.y < -50 || y * this.zoom + this.origin.y > this.viewHeight + 50) return;
    const saved = papers.some(paper => this.saved.has(paper.id));
    const active = papers.some(paper => paper.id === this.selected);
    const hovered = this.hover === point;
    const fill = active ? "#e88552" : hovered ? "#8fb99a" : saved ? "#36825c" : "#688c74";
    c.beginPath();
    c.roundRect(x - 6.8, y - 6.5, 13.6, 13, 2.1);
    c.fillStyle = this.visible(point) ? fill : "#dbe4d7";
    c.fill();
    if (active || hovered) {
      c.lineWidth = active ? 2.3 : 1.2;
      c.strokeStyle = active ? "#713519" : "#31563e";
      c.stroke();
    }
    if (this.zoom >= 2.2 && this.visible(point)) {
      c.fillStyle = active ? "#29291d" : "white";
      c.font = "700 7.4px system-ui";
      c.textAlign = "center";
      c.fillText(board.slice(-2), x, y + 2.6);
    }
  }
};
