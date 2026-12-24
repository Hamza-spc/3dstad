import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { bankFor } from "./designs";
import { skyboxDesign } from "./skybox-design";
import type { VipBox } from "./vip";

// Low-detail open-front pavilions. All positions are baked into one coloured
// mesh so the CPU fallback and the WebGL stadium use the same geometry.
export function skyboxGallery(boxes: VipBox[], element: HTMLElement) {
  const parts: T.BufferGeometry[] = [];
  const rooms = boxes.map((box) => {
    const bank = bankFor(box.block)!;
    const { seat, stone, trim, wood, style } = skyboxDesign(box.block);
    const light = style === "tide" ? 0xeaf7ff : 0xfff2cc;
    const [, , a, b] = bank.corners;
    const angle = Math.atan2(a[1] - b[1], a[0] - b[0]);
    const origin = new T.Vector3(
      (a[0] + b[0]) / 2,
      (a[1] + b[1]) / 2,
      bank.z + bank.counts.length * bank.rise + 0.9,
    );
    const matrix = new T.Matrix4().makeRotationZ(angle).setPosition(origin);
    const width = Math.hypot(a[0] - b[0], a[1] - b[1]) - 1.35;
    function slab(
      hex: number,
      x: number,
      y: number,
      z: number,
      w: number,
      d: number,
      h: number,
      tilt = 0,
      radius = 0,
    ) {
      const g = radius
        ? new RoundedBoxGeometry(w, d, h, 1, radius)
        : new T.BoxGeometry(w, d, h).toNonIndexed();
      g.rotateY(tilt).translate(x, y, z).applyMatrix4(matrix);
      const c = new T.Color(hex).convertLinearToSRGB();
      const colors = new Float32Array(g.attributes.position.count * 3);
      for (let i = 0; i < colors.length; i += 3) c.toArray(colors, i);
      g.setAttribute("color", new T.BufferAttribute(colors, 3));
      parts.push(g);
    }
    const dark = 0x15212c;
    slab(dark, 0, 1, -0.15, width, 7, 0.65);
    slab(wood, 0, 1, 0.23, width, 6.94, 0.12);
    slab(trim, 0, -2.54, 0.03, width, 0.09, 0.15);
    slab(stone, 0, 4.3, 2.78, width, 0.38, 5.2);
    slab(wood, 0, 4.02, 2.65, width - 1, 0.22, 4.5);
    slab(light, 0, -1.55, 4.88, width, 0.065, 0.075);
    for (let j = -3; j <= 3; j++) {
      const x = j * 1.82;
      slab(light, x, 0.31, 4.12, 0.036, 0.04, 1.5);
      slab(trim, x, -2.4, 1.45, 0.14, 0.12, 0.08);
    }
    for (const side of [-1, 1]) {
      slab(stone, side * (width / 2 - 0.36), 1.8, 2.79, 0.72, 5.42, 5.15);
      slab(trim, side * (width / 2 - 0.36), -0.94, 2.8, 0.15, 0.12, 5.17);
      for (let i = 0; i < 6; i++)
        slab(
          wood,
          side * (width / 2 - 0.82),
          0.31 + i * 0.53,
          2.62,
          0.15,
          0.2,
          4.73,
        );
    }
    // Bar, illuminated shelving, window mullions, balcony chairs and handrail.
    for (let i = 0; i < 4; i++) {
      const z = 1.94 + i * 0.7;
      slab(light, -width * 0.22, 3.82, z, width * 0.42, 0.15, 0.08);
      for (let j = 0; j < 15; j++) {
        const x = -width * 0.41 + j * width * 0.027;
        const h = 0.25 + ((j + i * 3) % 4) * 0.067;
        slab(
          [0x429378, 0xffc278, 0xb86336, 0xcce7e2][(i + j) % 4],
          x,
          3.73,
          z + h / 2 + 0.05,
          0.18,
          0.18,
          h,
        );
        slab(trim, x, 3.73, z + h + 0.1, 0.08, 0.08, 0.15);
      }
    }
    for (let i = 0; i < 26; i++)
      slab(
        i % 5 ? wood : trim,
        width * 0.032 + i * 0.23,
        3.77,
        2.7,
        0.12,
        0.08,
        3.82,
      );
    slab(dark, 3.31, 3.6, 3.17, 3.84, 0.14, 2.21);
    slab(seat, 3.31, 3.5, 3.17, 3.61, 0.09, 1.99);
    slab(light, 3.31, 3.42, 3.24, 2.54, 0.06, 0.088);
    slab(trim, 3.31, 3.42, 2.99, 1.51, 0.06, 0.045);
    for (const x of [-4.5, -3.1, -1.7, 1.6, 4.65]) {
      slab(trim, x, 1.62, 4.54, 0.03, 0.03, 0.83);
      slab(wood, x, 1.62, 4.11, 0.56, 0.52, 0.27, 0, 0.1);
      slab(light, x, 1.62, 3.96, 0.49, 0.48, 0.08);
    }
    slab(wood, 0, 2.65, 1.05, width - 3, 1.07, 1.52);
    slab(light, 0, 2.09, 1.67, width - 3.1, 0.08, 0.085);
    slab(trim, 0, 2.61, 1.86, width - 2.8, 1.28, 0.15);
    for (let i = -2; i <= 2; i++) {
      const x = i * 2.03;
      slab(dark, x, -1.18, 0.62, 1.24, 1.08, 0.68);
      slab(seat, x, -0.82, 1.37, 1.51, 0.46, 1.5, 0, 0.16);
      slab(seat, x, -1.02, 1.89, 1.29, 0.38, 0.43, 0, 0.13);
      slab(seat, x, -1.04, 1.45, 1.31, 0.31, 0.39, 0, 0.12);
      slab(seat, x, -1.4, 0.96, 1.45, 0.96, 0.35, 0, 0.12);
      for (const s of [-1, 1])
        slab(seat, x + s * 0.67, -1.36, 1.12, 0.25, 1, 0.58, 0, 0.096);
    }
    for (let i = -3; i <= 3; i++) {
      slab(dark, i * 1.84, 0.39, 2.57, 0.096, 0.16, 4.84);
      slab(trim, i * 1.84, -2.4, 0.84, 0.062, 0.08, 1.2);
    }
    slab(trim, 0, -2.4, 1.43, width, 0.09, 0.08);
    slab(dark, 0, 1.67, 5.14, width + 0.44, 6.4, 0.49);
    slab(light, 0, -1.51, 4.93, width + 0.25, 0.11, 0.13);
    slab(trim, 0, -1.54, 5.46, width + 0.45, 0.18, 0.18);
    slab(wood, 0, 1.66, 5.44, width - 0.3, 5.92, 0.12);
    const ribs = style === "palm" ? 19 : style === "canopy" ? 6 : 11;
    for (let i = 0; i < ribs; i++) {
      const folded = style === "canopy";
      slab(
        i % 3 ? stone : trim,
        ((i - (ribs - 1) / 2) * (width - 0.7)) / ribs,
        1.65,
        5.54,
        folded ? (width - 0.7) / ribs : 0.12,
        5.88,
        0.13,
        folded ? (i % 2 ? 0.22 : -0.22) : 0,
      );
    }
    if (style === "arcade" || style === "mosaic") {
      // A scalloped arcade or stepped arch over the glass facade.
      const r = (width - 1.6) / 6;
      for (const bay of [-1, 0, 1]) {
        const x = bay * 2 * r;
        for (const side of [-1, 1]) {
          slab(trim, x + side * r, -0.04, 2.48, 0.085, 0.16, 3.9);
          for (let i = 0; i < 9; i++) {
            const a = ((i + 0.5) * Math.PI) / 18;
            if (style === "arcade")
              slab(
                trim,
                x + side * r * Math.cos(a),
                -0.04,
                3.89 + 0.96 * Math.sin(a),
                0.13,
                0.18,
                0.2 * Math.hypot(r * Math.sin(a), 0.96 * Math.cos(a)),
                -side * Math.atan2(r * Math.sin(a), 0.96 * Math.cos(a)),
              );
            else
              slab(
                i % 2 ? trim : seat,
                x + (side * r * (i + 0.5)) / 9,
                -0.05,
                4.88 - i * 0.058,
                r / 9,
                0.19,
                0.23,
              );
          }
        }
      }
    } else if (style === "tide") {
      for (let i = 0; i < 3; i++)
        slab(
          i === 1 ? light : stone,
          0,
          -1.6,
          5.14 + i * 0.143,
          width + 0.48,
          0.13,
          0.075,
        );
    } else if (style === "riad") {
      for (let i = -7; i <= 7; i++)
        slab(wood, i * 0.99, -1.65, 5.16, 0.24, 0.6, 0.21);
    }
    const center = new T.Vector3(0, 0, 2.64).applyMatrix4(matrix);
    const extent = new T.Box3(
      new T.Vector3(-width / 2, -2.55, -0.48),
      new T.Vector3(width / 2, 4.85, 5.8),
    ).applyMatrix4(matrix);
    // Trace the actual roof corners so the light follows the camera orbit.
    const roof = [
      [-width / 2, -1.53],
      [width / 2, -1.53],
      [width / 2, 4.85],
      [-width / 2, 4.85],
    ].map(([x, y]) => new T.Vector3(x, y, 5.5).applyMatrix4(matrix));
    return { center, extent, roof, block: box.block };
  });
  const geometry = mergeGeometries(parts);
  parts.forEach((g) => g.dispose());
  const bounds = new T.Box3();
  rooms.forEach((room) => bounds.union(room.extent));
  const labels = element.querySelectorAll<HTMLElement>(".skyBay");
  function project(
    cam: T.PerspectiveCamera,
    width: number,
    height: number,
    mode: "map" | "detail" | "section" | "hidden",
  ) {
    element.dataset.mode = mode;
    if (mode === "hidden" || mode === "section") return;
    const projection = new T.Matrix4().multiplyMatrices(
      cam.projectionMatrix,
      cam.matrixWorldInverse,
    );
    rooms.forEach(({ center, extent, roof }, i) => {
      const p = center.clone().project(cam);
      const box = extent.clone().applyMatrix4(projection);
      const el = labels[i];
      const min = mode === "map" ? 24 : 8;
      const w = Math.max(
        min,
        (box.max.x - box.min.x) * width * (mode === "map" ? 0.5 : 0.46),
      );
      const h = Math.max(min, (box.max.y - box.min.y) * height * 0.5);
      el.style.left = ((1 + p.x) * width) / 2 + "px";
      el.style.top = ((1 - p.y) * height) / 2 + "px";
      el.style.width = w + "px";
      el.style.height = h + "px";
      if (mode === "map") {
        const points = roof.map((corner) => {
          const q = corner.clone().applyMatrix4(projection);
          return `${(w + (q.x - p.x) * width) / 2}px ${(h + (p.y - q.y) * height) / 2}px`;
        });
        el.style.setProperty("--sky-roof", `polygon(${points.join(",")})`);
      }
    });
  }
  return { geometry, project, bounds, rooms };
}
