import * as T from "three";
import { venueFor } from "./designs";

// Match the two ring roads and plaza built in scripts/morocco.py.
// Arc-length sampling keeps vehicles at a constant speed around corners.
function ring(design: number, offset: number) {
  const i = design - 5;
  // The camera extent includes a 7 m margin outside the physical rim.
  const a = venueFor(design)!.extent - 7 + [65, 20, 31, 19, 41, 15][i] + offset;
  const b = a - [21, 21, 30, 25, 36, 36][i],
    power = [4.2, 3.4, 8, 2.36, 2.25, 2.55][i];
  return new T.CatmullRomCurve3(
    Array.from({ length: 192 }, (_, j) => {
      const t = (2 * Math.PI * j) / 192,
        x = Math.cos(t),
        y = Math.sin(t);
      const r = (Math.abs(x) ** power + Math.abs(y) ** power) ** (-1 / power);
      return new T.Vector3(a * r * x, b * r * y, offset < 0 ? -0.17 : -0.24);
    }),
    true,
  );
}

function model() {
  const pos: number[] = [],
    colors: number[] = [];
  function point(p: T.Vector3, c: number) {
    pos.push(p.x, p.y, p.z);
    const color = new T.Color(c);
    colors.push(color.r, color.g, color.b);
  }
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
    h: number,
    c: number,
  ) {
    const geo = new T.BoxGeometry(w, d, h).translate(x, y, z);
    for (const index of geo.index!.array)
      point(
        new T.Vector3().fromBufferAttribute(geo.attributes.position, index),
        c,
      );
    geo.dispose();
  }
  function instances(n: number) {
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mesh = new T.InstancedMesh(
      geo,
      new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }),
      n,
    );
    mesh.frustumCulled = false;
    return mesh;
  }
  return { box, point, instances };
}

function palms() {
  const plant = model();
  plant.box(0, 0, 3.4, 0.43, 0.43, 6.8, 0x80604a);
  for (let i = 0; i < 14; i++) {
    const angle = i * 2.4;
    const v = (t: number, s: number) =>
      new T.Vector3(
        Math.cos(angle) * t - Math.sin(angle) * s,
        Math.sin(angle) * t + Math.cos(angle) * s,
        6.7 + (i % 2 ? 1.38 : 0.66) * t - 0.44 * t * t,
      );
    const tip = i % 2 ? 3.3 : 3.7;
    for (const s of [-1, 1]) {
      const c = s === 1 ? 0x527d3c : 0x236046;
      for (const pt of [
        v(0, 0),
        v(1.6, s * 0.52),
        v(1.6, 0),
        v(1.6, 0),
        v(1.6, s * 0.52),
        v(tip, 0),
      ])
        plant.point(pt, c);
    }
  }
  return plant.instances(56);
}

export function districtLife(
  scene: T.Scene,
  design: number,
  signal: AbortSignal,
  redraw: () => void,
) {
  const car = model();
  car.box(0, 0, 0.54, 4.36, 1.89, 0.72, 0xf8f8f8);
  car.box(-0.24, 0, 1.1, 2.56, 1.72, 0.62, 0x283843);
  car.box(-0.24, 0, 1.44, 2.32, 1.64, 0.08, 0xffffff);
  for (const side of [-1, 1]) {
    car.box(2.19, side * 0.63, 0.67, 0.07, 0.44, 0.18, 0xfffaba);
    car.box(-2.19, side * 0.63, 0.67, 0.07, 0.46, 0.21, 0xef0921);
    for (const x of [-1.4, 1.4])
      car.box(x, side * 0.86, 0.29, 0.58, 0.26, 0.58, 0x121519);
  }
  const traffic = car.instances(40),
    trees = palms();
  const meshes = [trees, traffic];
  const lanes = [ring(design, 25.6), ring(design, 30.5)];
  const grove = ring(design, -2.6);
  const mat = new T.Matrix4(),
    vec = new T.Vector3(),
    dir = new T.Vector3();
  for (let i = 0; i < trees.count; i++) {
    const scale = 0.74 + 0.3 * Math.sin(i * 17);
    trees.setMatrixAt(
      i,
      mat
        .makeScale(scale, scale, scale)
        .setPosition(grove.getPointAt((i + 0.5) / trees.count)),
    );
  }
  const palette = [0xffffff, 0x919ca8, 0x9fa6ab, 0xf49686, 0xc7e3fb];
  for (let i = 0; i < traffic.count; i++)
    traffic.setColorAt(i, new T.Color(palette[i % palette.length]));
  const group = new T.Group();
  group.add(...meshes);
  scene.add(group);
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let last = -Infinity,
    id = 0;
  function update(now: number) {
    const t = motion.matches ? 0 : now * 0.001;
    for (let i = 0; i < traffic.count; i++) {
      const road = lanes[i % 2];
      const heading = i % 2 ? 1 : -1;
      const distance = heading * 9 * t;
      const u = T.MathUtils.euclideanModulo(
        (i + 0.35 * Math.sin(i * 14)) / traffic.count +
          distance / road.getLength(),
        1,
      );
      road.getPointAt(u, vec);
      road.getTangentAt(u, dir);
      traffic.setMatrixAt(
        i,
        mat
          .makeRotationZ(Math.atan2(dir.y * heading, dir.x * heading))
          .setPosition(vec),
      );
    }
    traffic.instanceMatrix.needsUpdate = true;
  }
  signal.addEventListener(
    "abort",
    () => {
      clearTimeout(id);
      scene.remove(group);
      for (const mesh of meshes) {
        mesh.dispose();
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    },
    { once: true },
  );
  const resume = () => {
    if (group.visible && !document.hidden) redraw();
  };
  document.addEventListener("visibilitychange", resume, { signal });
  motion.addEventListener("change", resume, { signal });
  return (visible: boolean, tier: number) => {
    group.visible = visible && tier > 1;
    clearTimeout(id);
    if (!group.visible) return;
    const now = performance.now();
    if (now - last > 35 || motion.matches) {
      update(now);
      last = now;
    }
    for (const mesh of meshes)
      mesh.material.color.setScalar(scene.userData.day ? 1 : 0.4);
    if (!motion.matches && !document.hidden)
      id = window.setTimeout(redraw, 1000 / (tier === 4 ? 24 : 15));
  };
}

// Bake light pools and building footprints once, from the district mesh.
// 512² covers the 610 m site without shadow-map passes on mobile GPUs.
export function districtLighting(district: T.BufferGeometry) {
  const side = 512, scale = side / 610;
  const pixels = new Uint8Array(side * side * 4);
  function pool(x: number, y: number, w: number, h: number, radius: number, channel: number) {
    const x0 = (x + 305) * scale, y0 = (y + 305) * scale;
    const width = w * scale, height = h * scale, r = radius * scale;
    for (let j = Math.max(0, Math.floor(y0 - height - r)); j < Math.min(side, y0 + height + r); j++) {
      const dy = Math.max(0, Math.abs(j + .5 - y0) - height);
      for (let i = Math.max(0, Math.floor(x0 - width - r)); i < Math.min(side, x0 + width + r); i++) {
        const dx = Math.max(0, Math.abs(i + .5 - x0) - width);
        const index = (j * side + i) * 4 + channel;
        const a = Math.max(0, 1 - (dx * dx + dy * dy) / (r * r));
        pixels[index] = Math.max(pixels[index], Math.round(a * a * 255));
      }
    }
  }
  const { color, position } = district.attributes;
  // Mesh.box emits 12 triangles. The first two form its top quad.
  for (let i = 0; i + 35 < position.count; i += 3) {
    const key = (Math.round(color.getX(i) * 255) << 16) |
      (Math.round(color.getY(i) * 255) << 8) | Math.round(color.getZ(i) * 255);
    if (![0xffdd91, 0x999fa5, 0xa98669, 0xbbac91, 0x604832, 0x846045, 0x745038].includes(key)) continue;
    const x = (position.getX(i) + position.getX(i + 2)) / 2;
    const y = (position.getY(i) + position.getY(i + 2)) / 2;
    const z = position.getZ(i);
    if (key === 0xffdd91) {
      pool(x, y, 0, 0, 12, 0);
    } else {
      const w = Math.abs(position.getX(i) - x), h = Math.abs(position.getY(i) - y);
      pool(x, y, w, h, w > 1 ? 7 : 3.2, 1);
      for (let step = 1; step <= 5; step++) {
        pool(x + z * step * .14, y + z * step * .29, w, h, 2.4, 2);
      }
    }
    i += 33;
  }
  const map = new T.DataTexture(pixels, side, side);
  map.magFilter = map.minFilter = T.LinearFilter;
  map.needsUpdate = true;
  return map;
}
