import { bankFor, zoneLights } from "./designs";
import * as T from "three";
import type { Spot } from "./stadium";

export type Section = {
  b: number;
  seats: Spot[];
  available: number;
  angle: number;
  boundary: T.Vector3[];
};

// Trace the two outer rows and the ends of every intervening row in stadium space.
// Follow the arc where the lower corner splits into two separate sections.
function outline(rows: Spot[][]) {
  function edge(row: Spot[], i: number, side: number) {
    const q = row[i].q;
    const p = new T.Vector3(
      q[2] - side * 0.41 * Math.sin(q[5]),
      q[3] + side * 0.41 * Math.cos(q[5]),
      q[4] + 0.54 + side * 0.23,
    );
    if (i === 0 || i === row.length - 1) {
      const next = row[i === 0 ? 1 : i - 1].q;
      p.addScaledVector(
        new T.Vector3(q[2] - next[2], q[3] - next[3], 0).normalize(),
        0.37,
      );
    }
    return p;
  }
  const first = rows[0],
    last = rows[rows.length - 1];
  const start: T.Vector3[] = [],
    end: T.Vector3[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i],
      next = rows[i + 1],
      n = row.length - 1;
    start.push(edge(row, 0, 0));
    end.push(edge(row, n, 0));
    if (next && Math.abs(row[n].q[5] - next[next.length - 1].q[5]) > 0.3) {
      const cutoff = next[next.length - 1].q[5];
      for (let j = n; j >= 0 && row[j].q[5] >= cutoff; j--)
        end.push(edge(row, j, 1));
    }
  }
  return [
    ...first.map((_, i) => edge(first, i, -1)),
    ...end,
    ...last.map((_, i) => edge(last, i, 1)).reverse(),
    ...start.reverse(),
  ];
}

export function groupSections(spots: Spot[]) {
  const groups = new Map<number, Spot[]>();
  for (const s of spots) {
    if (!groups.has(s.b)) groups.set(s.b, []);
    groups.get(s.b)!.push(s);
  }
  const sections = new Map<number, Section>();
  for (const [b, seats] of groups) {
    let x = 0,
      y = 0,
      available = 0;
    const rows = new Map<number, Spot[]>();
    for (const s of seats) {
      const [r, , , , , yaw] = s.q;
      if (!rows.has(r)) rows.set(r, []);
      rows.get(r)!.push(s);
      x += Math.cos(yaw);
      y += Math.sin(yaw);
      if (s.open) available++;
    }
    const ordered = [...rows.values()].sort((a, b) => a[0].q[0] - b[0].q[0]);
    for (const row of ordered) row.sort((a, b) => a.q[1] - b.q[1]);
    sections.set(b, {
      b,
      seats,
      available,
      angle: Math.atan2(y, x),
      boundary: outline(ordered),
    });
  }
  return sections;
}

export function projectBoundary(
  section: Section,
  camera: T.PerspectiveCamera,
  w: number,
  h: number,
) {
  return section.boundary.map((vertex) => {
    const p = vertex.clone().project(camera);
    return { x: ((1 + p.x) * w) / 2, y: ((1 - p.y) * h) / 2 };
  });
}

export function contains(
  path: { x: number; y: number }[],
  x: number,
  y: number,
) {
  let inside = false;
  let prev = path[path.length - 1];
  for (const p of path) {
    if (
      p.y > y !== prev.y > y &&
      x < ((prev.x - p.x) * (y - p.y)) / (prev.y - p.y) + p.x
    )
      inside = !inside;
    prev = p;
  }
  return inside;
}

// This transparent layer draws only interaction feedback over the 3D scene.
export function sectionOverlay(
  canvas: HTMLCanvasElement,
  sections: Map<number, Section>,
  heat?: { palette: string[]; bands: Record<number, number> },
) {
  const ctx = canvas.getContext("2d")!;
  const paths = new Map<number, ReturnType<typeof projectBoundary>>();
  let changed: number[] = [];
  let width = 0,
    height = 0;
  function trace(id: number) {
    const points = paths.get(id)!;
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++)
      ctx.lineTo(points[i].x, points[i].y);
    ctx.closePath();
  }
  function paint(focus?: number, hover?: number) {
    ctx.clearRect(0, 0, width, height);
    ctx.lineJoin = "round";
    if (heat) {
      for (const b of paths.keys()) {
        const band = heat.bands[b] ?? 0;
        ctx.beginPath();
        trace(b);
        ctx.fillStyle =
          heat.palette[band] + (band === 0 ? "40" : focus ? "44" : "c0");
        ctx.fill();
      }
    }
    if (!heat && !focus) {
      for (const b of paths.keys()) {
        const bank = bankFor(b);
        if (!bank) continue;
        ctx.beginPath();
        trace(b);
        ctx.fillStyle = zoneLights[bank.zone] + (hover === b ? "b0" : "55");
        ctx.fill();
      }
    }
    if (focus) {
      ctx.beginPath();
      ctx.rect(0, 0, width, height);
      trace(focus);
      ctx.fillStyle = "rgba(3,8,19,.74)";
      ctx.fill("evenodd");
    } else {
      ctx.beginPath();
      for (const b of paths.keys()) trace(b);
      ctx.strokeStyle = "rgba(230,246,255,.69)";
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
    if (heat && !focus && changed.length) {
      // Changes are visible even if the section stays in the same occupancy band.
      ctx.beginPath();
      for (const b of changed) if (paths.has(b)) trace(b);
      ctx.lineWidth = 5;
      ctx.strokeStyle = "#081a3c";
      ctx.stroke();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
    }
    const active = focus ?? hover;
    if (!active) return;
    ctx.beginPath();
    trace(active);
    if (!focus && !heat) {
      ctx.fillStyle = "rgba(255,255,255,.16)";
      ctx.fill();
    }
    ctx.shadowColor = "#219fff";
    ctx.shadowBlur = focus ? 4 : 10;
    ctx.lineWidth = focus ? 1.35 : 2;
    ctx.strokeStyle = focus ? "#81d4ffc9" : "#c4faff";
    ctx.stroke();
    ctx.shadowBlur = 0;
  }
  return {
    update(
      camera: T.PerspectiveCamera,
      w: number,
      h: number,
      focus: number | undefined,
      chairs: { s: Spot; x: number; y: number; scale: number }[],
    ) {
      if (width !== w || height !== h) {
        width = w;
        height = h;
        const ratio = Math.min(2, devicePixelRatio);
        canvas.width = Math.round(w * ratio);
        canvas.height = Math.round(h * ratio);
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      }
      paths.clear();
      for (const section of sections.values()) {
        if (!focus || section.b === focus)
          paths.set(section.b, projectBoundary(section, camera, w, h));
      }
      paint(focus);
      if (!focus || heat) return;
      ctx.beginPath();
      for (const { s, x, y, scale } of chairs) {
        if (!s.open || s.bay) continue;
        const r = T.MathUtils.clamp(scale * 0.102, 1.38, 5.2);
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, 2 * Math.PI);
      }
      ctx.fillStyle = "#ffe293d9";
      ctx.shadowColor = "#ffac12";
      ctx.shadowBlur = 5;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = "#ffd04e";
      ctx.lineWidth = 1.1;
      ctx.stroke();
      for (const { s, x, y, scale } of chairs) {
        if (!s.bay || !s.open) continue;
        ctx.font =
          "bold " + T.MathUtils.clamp(scale * 0.55, 13, 24) + "px sans-serif";
        ctx.fillStyle = "#fff";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("♿︎", x, y);
      }
      // A shape as well as a color distinguishes unavailable chairs, including
      // the dark seats in the yellow and black stands.
      ctx.beginPath();
      ctx.beginPath();
      for (const { s, x, y, scale } of chairs) {
        if (!s.open || s.bay) continue;
        const r = T.MathUtils.clamp(scale * 0.102, 1.38, 5.2);
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, 2 * Math.PI);
      }
      ctx.fillStyle = "#ffe293d9";
      ctx.shadowColor = "#ffac12";
      ctx.shadowBlur = 5;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = "#ffd04e";
      ctx.lineWidth = 1.1;
      ctx.stroke();
      for (const { s, x, y, scale } of chairs) {
        if (s.open) continue;
        const r = T.MathUtils.clamp(scale * 0.091, 1.5, 4.2);
        ctx.moveTo(x - r, y - r);
        ctx.lineTo(x + r, y + r);
        ctx.moveTo(x + r, y - r);
        ctx.lineTo(x - r, y + r);
      }
      ctx.lineWidth = 1.15;
      ctx.strokeStyle = "#e3edfacc";
      ctx.stroke();
    },
    sectionAt(x: number, y: number) {
      for (const [b, path] of paths) if (contains(path, x, y)) return b;
    },
    activity(blocks: number[]) {
      changed = blocks;
    },
    hover(b?: number) {
      paint(undefined, b);
    },
    clear() {
      ctx.clearRect(0, 0, width, height);
    },
  };
}
