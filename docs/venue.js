"use strict";

window.ICC_VENUE = (() => {
  // Simplified registration from the ICC Level One drawing, left to right as published.
  // Dimensions here are drawing coordinates. Board assignments have their own view.
  const halls = [
    { id: 4, left: 105, top: 158, right: 373, area: "4,740", access: 282, kiosk: 328 },
    { id: 3, left: 373, top: 102, right: 641, area: "5,413", access: 506, kiosk: 552 },
    { id: 2, left: 641, top: 102, right: 864, area: "4,511", access: 729, kiosk: 775 },
    { id: 1, left: 864, top: 102, right: 1081, area: "4,379", access: 953, kiosk: 999 },
  ];
  const bottom = 513;
  const plan = "https://iccsydney.com.au/ICC-Sydney-Level-One-Floorplan";
  const entrances = "https://iccsydney.com.au/about/venue-information/entrance-and-venue-levels/";

  function hit({ x, y }) {
    return halls.find(h => (x >= h.left && x <= h.right && y >= h.top && y <= bottom)
      || (Math.abs(x - h.access) <= 44 && y >= bottom && y < 597)) || null;
  }

  function draw(c, selected, hovered) {
    const box = (x, y, w, h, fill, stroke = null, radius = 0) => {
      c.beginPath();
      c.roundRect(x, y, w, h, radius);
      c.fillStyle = fill;
      c.fill();
      if (stroke) {
        c.strokeStyle = stroke;
        c.stroke();
      }
    };
    const label = (text, x, y, size, color = "#294935", weight = 650, align = "center") => {
      c.font = `${weight} ${size}px system-ui`;
      c.fillStyle = color;
      c.textAlign = align;
      c.fillText(text, x, y);
    };
    const line = (x1, y1, x2, y2, color, dashes = []) => {
      c.strokeStyle = color;
      c.setLineDash(dashes);
      c.beginPath();
      c.moveTo(x1, y1);
      c.lineTo(x2, y2);
      c.stroke();
      c.setLineDash([]);
    };

    c.lineWidth = 1.5;
    label("ICC SYDNEY  /  EXHIBITION CENTRE", 48, 44, 22, "#244432", 770, "left");
    label("LEVEL 1", 1182, 44, 17, "#426350", 760, "right");

    // Hall 4’s recessed top wall, service spaces, and the loading lane follow the ICC plan.
    c.beginPath();
    c.moveTo(76, 146);
    c.lineTo(177, 146);
    c.lineTo(373, 93);
    c.lineTo(488, 93);
    c.lineTo(488, 72);
    c.lineTo(1123, 72);
    c.lineTo(1123, 622);
    c.lineTo(76, 622);
    c.closePath();
    c.fillStyle = "#f8faf4";
    c.fill();
    c.strokeStyle = "#9cafa1";
    c.stroke();

    box(84, 157, 19, 438, "#dae4df");
    box(1083, 103, 32, 493, "#dae4df");
    box(89, 596, 1027, 18, "#d8e5de");
    label("Loading and service access", 603, 609, 12, "#4e6659", 600);

    for (const hall of halls) {
      const { id, left, top, right, access, kiosk } = hall;
      const active = id === selected;
      box(left, top, right - left, bottom - top,
        active ? "#d5eada" : id === hovered ? "#e2efdf" : "#edf4e9");
      box(left + 2, bottom + 2, right - left - 4, 78, "#f1f2e9", "#cbd6c8");
      box(access - 39, bottom - 9, 78, 20, active ? "#d88851" : "#477c59", null, 2);
      box(access - 32, bottom + 14, 64, 38, "#dbeadf", "#adc8b4", 4);
      label("ACCESS", access, bottom + 38, 13, "#234c37", 760);
      box(kiosk - 12, bottom + 17, 40, 28, "#e8edcc", "#c1caa4", 3);
      label("Kiosk", kiosk + 8, bottom + 36, 11, "#465630");
      box(left + 17, bottom + 17, 36, 29, "#e9e4ef", "#c9bbd3", 3);
      label("WC", left + 35, bottom + 36, 12, "#514165", 760);
      label("Stairs / escalator", access, bottom + 69, 12, "#4f6556");
    }

    // Facility walls and structural columns. Dashed lines are operable partitions.
    c.lineWidth = 2.4;
    for (const [x1,y1,x2,y2] of [
      [105,158,373,158], [373,102,1081,102], [105,158,105,513],
      [373,102,373,158], [1081,102,1081,513],
    ]) line(x1,y1,x2,y2,"#708b78");
    c.lineWidth = 1.5;
    for (const hall of halls) {
      line(hall.left, bottom, hall.access - 39, bottom, "#708b78");
      line(hall.access + 39, bottom, hall.right, bottom, "#708b78");
    }
    for (const hall of halls.slice(1)) {
      line(hall.left, hall.left === 373 ? 158 : hall.top, hall.left, bottom, "#759884", [8,5]);
    }

    c.fillStyle = "#8fa599";
    for (const x of [146, 280, 415, 548, 682, 817, 951]) {
      for (const y of [187, 300, 411]) {
        c.beginPath();
        c.arc(x, y, 3.8, 0, 2 * Math.PI);
        c.fill();
      }
    }

    for (const { id, left, right, area } of halls) {
      const middle = (left + right) / 2;
      label(`HALL ${id}`, middle, 331, 32, "#254c36", 780);
      label(`${area} m²`, middle, 358, 17, "#4d6b56", 620);
    }
    label("TikTok Entertainment Centre side", 80, 643, 15, "#3d604b", 670, "left");
    label("Convention Centre side", 1081, 643, 15, "#3d604b", 670, "right");
  }

  return { halls, plan, entrances, hit, draw };
})();
