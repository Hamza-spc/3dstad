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
  const car = model(),
    person = model();
  car.box(0, 0, 0.54, 4.36, 1.89, 0.72, 0xf8f8f8);
  car.box(-0.24, 0, 1.1, 2.56, 1.72, 0.62, 0x283843);
  car.box(-0.24, 0, 1.44, 2.32, 1.64, 0.08, 0xffffff);
  for (const side of [-1, 1]) {
    car.box(2.19, side * 0.63, 0.67, 0.07, 0.44, 0.18, 0xfffaba);
    car.box(-2.19, side * 0.63, 0.67, 0.07, 0.46, 0.21, 0xef0921);
    for (const x of [-1.4, 1.4])
      car.box(x, side * 0.86, 0.29, 0.58, 0.26, 0.58, 0x121519);
    person.box(side * 0.11, side * 0.095, 0.41, 0.16, 0.22, 0.82, 0x232f4c);
  }
  person.box(0, 0, 1.13, 0.33, 0.51, 0.75, 0xfcfcfc);
  person.box(0, 0, 1.63, 0.25, 0.25, 0.3, 0x976853);
  const traffic = car.instances(40),
    fans = person.instances(140),
    trees = palms();
  const meshes = [trees, traffic, fans];
  const lanes = [ring(design, 25.6), ring(design, 30.5), ring(design, -5.9)];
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
  for (const mesh of [traffic, fans]) {
    const palette =
      mesh === traffic
        ? [0xffffff, 0x919ca8, 0x9fa6ab, 0xf49686, 0xc7e3fb]
        : [0xd53341, 0x16845d, 0xf9eee4, 0x4770b8];
    for (let i = 0; i < mesh.count; i++)
      mesh.setColorAt(i, new T.Color(palette[i % palette.length]));
  }
  const group = new T.Group();
  group.add(...meshes);
  scene.add(group);
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let last = -Infinity,
    id = 0;
  function update(now: number) {
    const t = motion.matches ? 0 : now * 0.001;
    for (const mesh of [traffic, fans]) {
      const walk = mesh === fans;
      for (let i = 0; i < mesh.count; i++) {
        const road = lanes[walk ? 2 : i % 2];
        const heading = i % 2 ? 1 : -1;
        const distance = heading * (walk ? 1.24 : 9) * t;
        const u = T.MathUtils.euclideanModulo(
          (i + 0.35 * Math.sin(i * 14)) / mesh.count +
            distance / road.getLength(),
          1,
        );
        road.getPointAt(u, vec);
        road.getTangentAt(u, dir);
        if (walk) {
          vec.x += dir.y * heading;
          vec.y -= dir.x * heading;
          vec.z += 0.05 * Math.abs(Math.sin(5 * t + i));
        }
        mesh.setMatrixAt(
          i,
          mat
            .makeRotationZ(Math.atan2(dir.y * heading, dir.x * heading))
            .setPosition(vec),
        );
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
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
