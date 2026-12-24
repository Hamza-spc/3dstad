import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { skyboxDesign } from "./skybox-design";
import { furnish } from "./suite-interior";
import { lightMode } from "./day";
import { vipStep, type VipBox } from "./vip";
import { passageX, doorY, gateY } from "./vip-route";

// The pitch is toward +Y. The box, private passage and terrace share one
// metre-scale coordinate system with the walkthrough in lounge-camera.ts.
type Finish = T.Material;
type Batches = Map<Finish, T.BufferGeometry[]>;

function artwork(
  width: number,
  height: number,
  paint: (ctx: CanvasRenderingContext2D) => void,
) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext("2d")!);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

// Small tileable stone, hardwood and leather-grain textures. No external images.
function grain(wood = false) {
  return artwork(256, 256, (c) => {
    let seed = 1123;
    const random = () =>
      (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const data = c.createImageData(256, 256);
    for (let x = 0; x < 256; x++) {
      const fibre = wood ? 23 * Math.sin(x * 0.8) + 20 * random() : 0;
      for (let y = 0; y < 256; y++) {
        const i = (y * 256 + x) * 4;
        const vein = Math.sin(
          0.032 * x + 0.05 * y + Math.sin(0.079 * y + 0.016 * x),
        );
        const v =
          232 - (wood ? 22 : 0) + fibre + 8 * vein + 40 * (random() - 0.5);
        data.data[i] = data.data[i + 1] = data.data[i + 2] = v;
        data.data[i + 3] = 255;
      }
    }
    c.putImageData(data, 0, 0);
  });
}

export function hospitality(box: VipBox, fixture?: string) {
  const suite = box.suite;
  const design = skyboxDesign(box.block);
  const night = lightMode(Math.floor(box.block / 1000)) === "night";
  const scene = new T.Scene();
  const materials = new Set<Finish>(),
    geometries = new Set<T.BufferGeometry>();
  const textures: T.Texture[] = [];
  const stone = grain(),
    wood = grain(true);
  textures.push(stone, wood);
  function finish(
    color: number,
    roughness = 0.62,
    metalness = 0,
    map?: T.Texture,
  ) {
    const m = new T.MeshStandardMaterial({
      color,
      roughness,
      metalness,
      map: map ?? null,
    });
    materials.add(m);
    return m;
  }
  function lit(color: number) {
    const m = new T.MeshBasicMaterial({ color });
    materials.add(m);
    return m;
  }
  const walnut = finish(0x85401e, 0.5, 0.02, wood),
    oak = finish(0xdb8950, 0.46, 0.06, wood),
    bronze = finish(0x5b3525, 0.34, 0.52),
    brass = finish(0xeeb466, 0.27, 0.6),
    black = finish(0x181920, 0.39, 0.3),
    obsidian = finish(0x1a1514, 0.25, 0.32, stone),
    ivory = finish(0xffdfa8, 0.5, 0, stone),
    travertine = finish(0xd7b28c, 0.55, 0, stone),
    shell = finish(0xc1bcc0, 0.75, 0, stone),
    sandstone = finish(0xe0d6c7, 0.72, 0, stone),
    marble = finish(0xf4d9af, 0.2, 0.14, stone),
    flute = finish(0xffac5b, 0.44, 0.15, wood),
    carpet = finish(0x713322, 0.8, 0, stone),
    led = lit(0xfff3d5),
    amber = lit(0xffb85f),
    jade = finish(0x00654c, 0.39),
    frost = finish(0xf8ead3, 0.24, 0.12),
    emerald = finish(0x155041, 0.2, 0.24),
    copper = finish(0xaf521d, 0.23, 0.24),
    wine = finish(0x55201a, 0.26, 0.27),
    smoke = finish(0x22232d, 0.5, 0.22);
  const glass = new T.MeshPhongMaterial({
    color: 0x97ddd9,
    specular: 0xffffff,
    shininess: 95,
    opacity: 0.079,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
  });
  materials.add(glass);
  const batches: Batches = new Map();

  let heightOffset = 0;
  function put(
    g: T.BufferGeometry,
    k: Finish,
    x: number,
    y: number,
    z: number,
  ) {
    const geo = g.index ? g.toNonIndexed() : g;
    if (geo !== g) g.dispose();
    const bucket = batches.get(k) ?? [];
    bucket.push(geo.translate(x, y, z + heightOffset));
    batches.set(k, bucket);
  }
  function slab(
    k: Finish,
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
    h: number,
    r = 0,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    const g = r
      ? new RoundedBoxGeometry(w, d, h, 1, r)
      : new T.BoxGeometry(w, d, h);
    if (rx) g.rotateX(rx);
    if (ry) g.rotateY(ry);
    if (rz) g.rotateZ(rz);
    put(g, k, x, y, z);
  }
  function rod(
    k: Finish,
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    top = r,
    n = 16,
  ) {
    put(new T.CylinderGeometry(top, r, h, n).rotateX(Math.PI / 2), k, x, y, z);
  }
  function add(parent: T.Object3D, g: T.BufferGeometry, m: Finish) {
    geometries.add(g);
    const mesh = new T.Mesh(g, m);
    parent.add(mesh);
    return mesh;
  }
  function bake(parent: T.Object3D, groups: Batches) {
    for (const [m, parts] of groups) {
      const geo = mergeGeometries(parts);
      if (!geo) throw Error("Invalid VIP mesh");
      add(parent, geo, m);
      parts.forEach((p) => p.dispose());
    }
    groups.clear();
  }
  const shadeTex = artwork(128, 128, (c) => {
    const grad = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [stop, opacity] of [
      [0, 0.98],
      [0.38, 0.73],
      [0.72, 0.28],
      [1, 0],
    ])
      grad.addColorStop(stop, "rgba(10,5,4," + opacity + ")");
    c.fillStyle = grad;
    c.fillRect(0, 0, 128, 128);
  });
  textures.push(shadeTex);
  const contact = new T.MeshBasicMaterial({
    map: shadeTex,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
  });
  materials.add(contact);
  const ao = (x: number, y: number, z: number, w: number, h: number) =>
    put(new T.PlaneGeometry(w, h), contact, x, y, z + 0.007);
  const lightTex = artwork(256, 256, (c) => {
    const gradient = c.createRadialGradient(128, 128, 0, 128, 128, 128);
    gradient.addColorStop(0, "#ffe7b3d9");
    gradient.addColorStop(0.42, "#ffb64f66");
    gradient.addColorStop(1, "#ff801100");
    c.fillStyle = gradient;
    c.fillRect(0, 0, 256, 256);
  });
  textures.push(lightTex);
  const pool = new T.MeshBasicMaterial({
    map: lightTex,
    blending: T.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    opacity: 0.48,
    side: T.DoubleSide,
  });
  materials.add(pool);
  function sign(x: number, y: number, z: number, w: number) {
    const texture = artwork(1024, 256, () => {});
    textures.push(texture);
    const m = new T.MeshBasicMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
    });
    materials.add(m);
    put(new T.PlaneGeometry(w, w / 4).rotateX(Math.PI / 2), m, x, y, z);
    return (text: string, sub: string) => {
      const c = texture.image.getContext("2d")!;
      c.clearRect(0, 0, 1024, 256);
      c.textAlign = "center";
      c.fillStyle = "#ffeabb";
      c.shadowBlur = 16;
      c.shadowColor = "#ff9e53";
      c.font = "bold 97px Arial";
      c.fillText(text, 512, 129, 948);
      c.font = "bold 39px Arial";
      c.fillText(sub, 512, 206, 940);
      texture.needsUpdate = true;
    };
  }

  // Two stepped rows, with an uninterrupted side aisle leading to the gate.
  const half = 6.47;
  slab(travertine, 0, -2.66, -0.26, 2 * half, 10.4, 0.51);
  slab(marble, 0, 0.72, -0.055, 2 * half, 3.6, 0.11);
  slab(marble, 0, -4.38, vipStep / 2, 2 * half, 6.6, vipStep);
  for (let i = -5; i <= 5; i++) {
    slab(travertine, i * 1.16, 0.735, 0.001, 0.012, 3.57, 0.003);
    slab(travertine, i * 1.16, -4.34, vipStep + 0.001, 0.012, 6.41, 0.003);
  }
  for (const y of [-0.9, 0.4, 1.72])
    slab(travertine, 0, y, 0.002, 2 * half, 0.014, 0.003);
  slab(brass, 0, -1.06, vipStep - 0.016, 2 * half, 0.047, 0.042);
  slab(amber, 0, -1.045, vipStep - 0.08, 2 * half, 0.047, 0.021);
  for (const side of [-1, 1]) {
    const x = side * 5.44;
    for (let i = 1; i <= 4; i++) {
      const y = -1.08 + (i - 0.5) * 0.315;
      const h = vipStep * (1 - i / 5);
      slab(travertine, x, y, h / 2, 1.606, 0.315, h);
      slab(brass, x, y + 0.159, h - 0.032, 1.6, 0.022, 0.057);
      slab(led, x, y + 0.171, h - 0.066, 1.583, 0.015, 0.014);
    }
  }
  if (suite === undefined) {
    slab(carpet, 0, -5.44, vipStep + 0.005, 8.35, 3.95, 0.01);
    for (const s of [-1, 1])
      slab(brass, s * 4.12, -5.44, vipStep + 0.012, 0.025, 3.95, 0.006);
  }
  slab(black, 0, -7.83, 2.47, 8.67, 0.23, 4.09);
  slab(walnut, 0, -7.68, 2.5, 8.64, 0.12, 4.15);
  for (const s of [-1, 1]) {
    // The entrance opening is on the left in the seated view.
    if (s > 0) slab(walnut, s * 5.35, -7.68, 2.5, 2.31, 0.21, 4.16);
    slab(black, s * 6.52, -3.45, 2.18, 0.19, 8.77, 4.68);
    for (let j = 0; j < 8; j++)
      for (let k = 0; k < 5; k++) {
        slab(
          (j + k) % 4 ? travertine : ivory,
          s * 6.382,
          -7.12 + j * 1.078,
          0.45 + 0.907 * k,
          0.12,
          1.071,
          0.901,
        );
      }
    slab(bronze, s * 6.278, -3.31, 0.185, 0.09, 8.81, 0.355);
    slab(brass, s * 6.215, -3.31, 0.37, 0.03, 8.81, 0.04);
    for (const y of [-5.46, -2.74, -0.12]) {
      put(
        new T.PlaneGeometry(2.67, 5.54)
          .rotateX(Math.PI / 2)
          .rotateZ(Math.PI / 2),
        pool,
        s * 6.301,
        y,
        2.72,
      );
      rod(led, s * 5.87, y, 4.235, 0.093, 0.024);
    }
    for (let i = 0; i < 14; i++)
      slab(
        i % 3 ? oak : brass,
        s * (2.83 + i * 0.104),
        -7.57,
        2.46,
        0.05,
        0.125,
        4.04,
      );
  }
  // Recessed luminous tray ceiling with concentric radiused edges.
  slab(ivory, 0, -3.42, 4.44, 12.96, 9.33, 0.35);
  slab(amber, 0, -3.4, 4.236, 10.69, 7.67, 0.055, 0.026);
  slab(led, 0, -3.4, 4.186, 10.49, 7.45, 0.108, 0.052);
  slab(oak, 0, -3.4, 4.098, 9.33, 6.32, 0.171, 0.079);
  slab(ivory, 0, -3.4, 4.056, 9.2, 6.26, 0.137, 0.063);
  for (const y of [-5.97, -3.45, -0.89])
    for (let x = -4; x <= 4; x += 2) {
      rod(bronze, x, y, 3.982, 0.082, 0.036);
      rod(led, x, y, 3.958, 0.066, 0.022);
    }
  for (const side of [-1, 1]) {
    slab(brass, side * 5.48, -3.3, 4.25, 0.035, 8.3, 0.026);
    for (const y of [-5.86, -3.32, -0.78])
      slab(bronze, side * 5.36, y, 4.237, 0.054, 1.98, 0.019);
  }

  const baseRise = 0.44;
  const doors: T.Group[] = [];
  if (suite !== undefined) {
    walnut.color.setHex(design.wood);
    brass.color.setHex(design.trim);
    oak.color.setHex(design.oak);
    marble.color.setHex(design.ceiling);
    amber.color.setHex(design.light);
    ivory.color.setHex(design.ceiling);
    travertine.color.setHex(design.stone);
    furnish(suite, box.block, fixture, {
      slab,
      rod,
      put,
      finish,
      lit,
      artwork,
      glass,
      led,
      walnut,
      ivory,
      brass,
      black,
      bronze,
      wood,
      stone,
      ao,
      materials,
      textures,
    });
    bake(scene, batches);
    for (const side of [-1, 1]) {
      const door = new T.Group();
      slab(glass, side * 5.43, -1.17, 2.455, 1.735, 0.034, 3.022);
      slab(brass, side * 6.26, -1.17, 2.455, 0.049, 0.055, 3.022);
      slab(black, side * 6.08, -1.17, 2.138, 0.035, 0.102, 0.494);
      for (const z of [1.71, 1.745])
        slab(frost, side * 5.43, -1.17, z, 1.712, 0.037, 0.011);
      bake(door, batches);
      scene.add(door);
      doors.push(door);
    }
  } else {
    // Backlit drinks wall and individual bottles, polished counter and fluting.
    slab(bronze, 0, -7.47, 2.48, 6.69, 0.28, 2.89);
    const shelfBack = finish(0xe68b44, 0.35);
    shelfBack.emissive.setHex(0xff9d4a);
    shelfBack.emissiveIntensity = 0.42;
    slab(shelfBack, 0, -7.275, 2.48, 6.48, 0.14, 2.72);
    for (let i = -4; i <= 4; i++)
      slab(brass, i * 0.799, -7.086, 2.48, 0.024, 0.26, 2.63);
    for (const z of [1.39, 2.02, 2.65, 3.28, 3.76]) {
      slab(brass, 0, -7.076, z, 6.54, 0.317, 0.048);
      slab(led, 0, -6.911, z - 0.025, 6.42, 0.019, 0.018);
      if (z > 3.3) continue;
      for (let i = -14; i <= 14; i++) {
        if ((i * i + Math.round(z * 10)) % 5 === 0) continue;
        const x = i * 0.216 + 0.023 * Math.sin(i * 13);
        const h = 0.184 + 0.106 * Math.abs(Math.cos(i * 3.8 + z));
        const color = [emerald, wine, copper, frost, black][
          Math.abs(i + Math.floor(z * 9)) % 5
        ];
        rod(color, x, -7.05, z + 0.03 + h * 0.5, 0.061, h, 0.058, 8);
        rod(color, x, -7.05, z + 0.065 + h, 0.058, 0.069, 0.023, 8);
        rod(color, x, -7.05, z + 0.161 + h, 0.021, 0.129, 0.021, 8);
        rod(brass, x, -7.05, z + 0.226 + h, 0.024, 0.031, 0.024, 8);
        rod(i % 3 ? frost : brass, x, -7.05, z + 0.127, 0.062, 0.083, 0.062, 8);
      }
    }
    // Raise the bar and the entire entrance with the upper gallery.

    slab(walnut, 0, -5.802, vipStep + 0.118, 8.935, 3.765, 0.232);
    slab(carpet, 0, -5.802, vipStep + 0.236, 8.929, 3.76, 0.017);
    slab(amber, 0, -3.916, vipStep + 0.189, 8.88, 0.022, 0.018);
    heightOffset = vipStep - baseRise + 0.244;
    slab(walnut, 0, -5.62, 1.012, 8.34, 0.87, 1.12, 0.02);
    for (let i = 0; i < 101; i++)
      slab(
        i % 7 === 0 ? oak : flute,
        (i - 50) * 0.082,
        -5.16,
        1.015,
        0.059,
        0.099,
        1.018,
      );
    slab(led, 0, -5.061, 1.511, 8.39, 0.039, 0.034);
    slab(amber, 0, -5.068, 0.56, 8.32, 0.029, 0.023);
    slab(obsidian, 0, -5.58, 1.631, 8.64, 1.099, 0.149, 0.051);
    slab(brass, 0, -5.026, 1.622, 8.56, 0.029, 0.028);
    slab(brass, 0, -4.938, 0.702, 8.26, 0.049, 0.048, 0.018);
    put(
      new T.PlaneGeometry(8.41, 1.831).rotateX(Math.PI / 2),
      pool,
      0,
      -5.045,
      1.444,
    );
    for (let i = -3; i <= 3; i++) {
      const x = i * 1.142;
      rod(brass, x, -4.42, baseRise + 0.064, 0.24, 0.081);
      rod(bronze, x, -4.42, baseRise + 0.403, 0.044, 0.64);
      rod(brass, x, -4.42, baseRise + 0.31, 0.156, 0.026);
      rod(copper, x, -4.42, baseRise + 0.795, 0.242, 0.17);
      slab(walnut, x, -4.219, baseRise + 0.959, 0.451, 0.091, 0.256, 0.043);
      ao(x, -4.42, baseRise + 0.013, 1.12, 0.86);
    }
    for (const s of [-1, 1])
      for (const i of [1, 2, 3, 4]) {
        const x = s * (2.74 + i * 0.205);
        rod(brass, x, -5.34, 1.744, 0.071, 0.062);
        rod(frost, x, -5.34, 1.844, 0.071, 0.145, 0.043, 10);
      }
  }
  // Private gate, paired readers and passage through the rear wall.
  heightOffset = vipStep - baseRise;
  const hall = passageX;
  slab(smoke, hall, -14.73, baseRise - 0.08, 2.57, 14.33, 0.16);
  slab(walnut, hall, -14.74, 3.56, 2.59, 14.34, 0.14);
  slab(bronze, hall, -21.89, 1.915, 2.59, 0.19, 3.15);
  for (const y of [gateY, doorY]) {
    slab(obsidian, hall, y, 3.137, 2.54, 0.302, 0.74);
    slab(brass, hall, y, 2.792, 2.54, 0.36, 0.035);
    slab(led, hall, y, 2.746, 2.45, 0.34, 0.026);
    for (const s of [-1, 1]) {
      slab(brass, hall + s * 1.088, y, 1.635, 0.161, 0.29, 2.416);
      slab(amber, hall + s * 1.014, y, 1.636, 0.033, 0.315, 2.411);
    }
  }
  const gateSign = sign(hall, gateY - 0.165, 3.135, 2.13);
  const roomSign = sign(hall, doorY - 0.165, 3.135, 2.163);
  for (const s of [-1, 1]) {
    const x = hall + s * 1.196;
    slab(black, x, -14.73, 1.964, 0.165, 14.211, 3.101);
    for (let i = 0; i < 13; i++) {
      const y = -21.25 + i * 1.046;
      slab(i % 3 ? walnut : oak, x - s * 0.083, y, 1.966, 0.061, 1.03, 3.06);
      slab(led, x - s * 0.14, y, 3.316, 0.09, 0.941, 0.025);
      slab(amber, x - s * 0.14, y, 0.551, 0.049, 1, 0.014);
      if (i % 3 === 0)
        slab(brass, x - s * 0.128, y - 0.456, 1.93, 0.03, 0.028, 2.719);
    }
    slab(
      bronze,
      hall + s * 0.737,
      gateY - 0.323,
      0.933,
      0.348,
      1.07,
      0.983,
      0.063,
    );
    slab(
      black,
      hall + s * 0.737,
      gateY - 0.443,
      1.44,
      0.311,
      0.64,
      0.097,
      0.018,
    );
    slab(
      lit(0x42eacb),
      hall + s * 0.737,
      gateY - 0.572,
      1.492,
      0.205,
      0.092,
      0.007,
    );
    slab(brass, hall + s * 0.893, -14.72, 0.45, 0.052, 14.255, 0.012);
    slab(brass, hall + s * 1.142, doorY - 0.02, 3.975, 0.14, 0.251, 0.945);
  }
  for (let i = 0; i < 12; i++) {
    const y = -20.7 + i * 1.1;
    slab(i % 2 ? smoke : black, hall, y, 0.442, 1.78, 1.09, 0.006);
    rod(led, hall, y, 3.474, 0.085, 0.024);
  }
  slab(bronze, hall, doorY, 3.958, 2.49, 0.215, 0.99);
  slab(black, -6.43, doorY, 2.36, 0.352, 0.277, 4);
  slab(walnut, -4.143, doorY, 2.36, 0.246, 0.261, 4.1);

  heightOffset = 0;
  // Balcony return walls, laminated glass and brushed-metal cap.
  for (const side of [-1, 1]) {
    slab(glass, side * 6.278, 1.42, 0.445, 0.017, 2.166, 0.89);
    slab(brass, side * 6.278, 1.42, 0.906, 0.038, 2.191, 0.041);
    slab(bronze, side * 6.273, 2.49, 0.455, 0.047, 0.047, 0.91);
  }
  for (const x of [-4.95, -1.62, 1.62, 4.95])
    slab(glass, x, 2.494, 0.396, 0.007, 0.015, 0.78);
  slab(glass, 0, 2.483, 0.381, 12.549, 0.013, 0.762);
  const baseRail = finish(0xb3a398, 0.33, 0.71);
  slab(baseRail, 0, 2.48, 0.765, 12.582, 0.013, 0.011);
  slab(bronze, 0, 2.512, 0.018, 12.616, 0.066, 0.029);
  bake(scene, batches);

  // Only the reverse (pitch-side) view needs the tiers just below this box.
  // From inside, the surrounding seats belong to the active stadium scene.
  const outside = new T.Group();
  scene.add(outside);
  slab(obsidian, 0, 0.695, 7.96, 46, 1.125, 7.43);
  slab(black, 0, 1.326, 4.44, 46, 0.285, 0.414);
  slab(bronze, 0, 1.421, 4.71, 46, 0.31, 0.114);
  slab(brass, 0, 1.575, 4.788, 46, 0.038, 0.016);
  slab(black, 0, 1.17, 6.44, 46, 0.419, 0.66);
  for (let i = -11; i <= 11; i++) {
    slab(obsidian, i * 2.17, 1.479, 6.32, 2.163, 0.364, 0.446);
    slab(i % 3 ? sandstone : shell, i * 2.17, 1.81, -0.546, 2.16, 1.421, 0.857);
    slab(shell, i * 2.17, 2.489, -0.084, 2.163, 0.221, 0.14);
  }
  for (const s of [-1, 1]) {
    slab(black, s * 13, 0.54, 1.914, 13.16, 1.056, 4.734);
    for (let j = 0; j < 7; j++) {
      slab(
        j % 2 ? sandstone : shell,
        s * 6.893,
        1.283,
        0.309 + j * 0.645,
        0.887,
        0.691,
        0.632,
      );
    }
    slab(obsidian, s * 6.441, 1.45, 2.106, 0.073, 0.32, 4.23);
    slab(black, s * 7.94, 0.997, 2.36, 1.272, 0.25, 4.357);
    for (let i = 0; i < 21; i++)
      slab(bronze, s * (7.391 + i * 0.136), 1.19, 2.114, 0.057, 0.065, 4.226);
  }
  for (let i = 0; i < 4; i++) {
    const y = 3.044 + i * 0.817,
      z = -1.335 - i * 0.371;
    slab(smoke, 0, y, z - 0.174, 46, 0.835, 0.346);
    for (const j of [0, 1]) {
      slab(
        shell,
        0,
        y - 0.202 + j * 0.407,
        z + 0.092 * (1 - j),
        1.298,
        0.406,
        0.18,
      );
      slab(
        brass,
        0,
        y + 0.004 + j * 0.407,
        z + 0.139 * (1 - j),
        1.258,
        0.023,
        0.012,
      );
    }
    for (const s of [-1, 1])
      for (let j = 0; j < 16; j++) {
        const x = s * (0.984 + j * 0.58);
        slab(black, x, y, z + 0.196, 0.111, 0.133, 0.392);
        slab(jade, x, y + 0.023, z + 0.377, 0.537, 0.42, 0.096, 0.046);
        slab(jade, x, y - 0.188, z + 0.614, 0.544, 0.129, 0.499, 0.06, 0.135);
      }
  }
  bake(outside, batches);

  // One shared recliner mesh with individual upholstery per seat. Piping,
  // split back cushions, headrest, cup holders and a polished swivel base.
  const leather = finish(0xbc551e, 0.43, 0.04, stone);
  leather.bumpMap = stone;
  leather.bumpScale = 0.0012;
  const seam = finish(0x472114, 0.42);
  const base = finish(0x74727a, 0.2, 0.77);
  const model = new T.Group();
  ao(0, 0, 0, 2.18, 1.49);
  rod(black, 0, 0, 0.031, 0.436, 0.049, 0.432, 36);
  rod(base, 0, 0, 0.077, 0.433, 0.073, 0.236, 36);
  rod(brass, 0, 0, 0.128, 0.157, 0.055, 0.118, 28);
  rod(base, 0, 0, 0.206, 0.107, 0.17, 0.103, 28);
  slab(black, 0, 0, 0.284, 1.029, 0.725, 0.111, 0.05);
  slab(leather, 0, -0.024, 0.366, 1.1, 0.89, 0.16, 0.065);
  slab(seam, 0, 0.084, 0.448, 0.932, 0.809, 0.024, 0.011);
  slab(leather, 0, 0.084, 0.523, 0.943, 0.816, 0.177, 0.085);
  slab(leather, 0, 0.49, 0.326, 0.932, 0.114, 0.286, 0.055, 0.118);
  slab(leather, 0, -0.398, 0.888, 1.015, 0.222, 1.031, 0.103, 0.164);
  for (const [y, z, w, h] of [
    [-0.235, 0.73, 0.92, 0.291],
    [-0.295, 1.008, 0.938, 0.272],
    [-0.344, 1.278, 0.966, 0.252],
  ]) {
    slab(leather, 0, y, z, w, 0.204, h, 0.098, 0.164);
  }
  for (const s of [-1, 1]) {
    const x = s * 0.56;
    slab(leather, x, -0.025, 0.532, 0.209, 0.872, 0.441, 0.093);
    slab(bronze, x, -0.01, 0.748, 0.206, 0.792, 0.019, 0.009);
    slab(leather, x, -0.014, 0.808, 0.225, 0.824, 0.119, 0.057);
    slab(leather, s * 0.459, -0.345, 1.016, 0.118, 0.201, 0.593, 0.059, 0.164);
    rod(brass, x, 0.26, 0.868, 0.076, 0.01, 0.076, 22);
    rod(obsidian, x, 0.26, 0.875, 0.064, 0.011, 0.064, 22);
  }
  bake(model, batches);
  const bay = new T.Group();
  {
    slab(leather, 0, -0.011, 0.019, 1.339, 1.17, 0.035, 0.017);
    for (const s of [-1, 1])
      slab(brass, s * 0.638, -0.011, 0.048, 0.041, 1.17, 0.062);
    const symbol = artwork(256, 256, (c) => {
      c.fillStyle = "white";
      c.font = "bold 195px Arial";
      c.textAlign = "center";
      c.fillText("♿︎", 128, 196);
    });
    textures.push(symbol);
    const print = new T.MeshBasicMaterial({
      map: symbol,
      transparent: true,
      depthWrite: false,
    });
    materials.add(print);
    put(new T.PlaneGeometry(0.77, 0.77).rotateZ(Math.PI), print, 0, 0, 0.042);
    bake(bay, batches);
  }
  const upholstery = box.chairs.map((c) => {
    const chair = model.clone();
    const skin = leather.clone();
    materials.add(skin);
    for (const part of chair.children)
      if (part instanceof T.Mesh && part.material === leather)
        part.material = skin;
    chair.position.set(c.x, c.y, c.z);
    if (!c.z) chair.scale.set(1.105, 1.02, 0.936);
    else chair.scale.set(1.05, 1, 0.954);
    scene.add(chair);
    return { skin, chair };
  });
  scene.add(bay);
  // All rooms share the same shell. Only signs, finishes, availability and
  // the first seat of an accessible gallery change when browsing boxes.
  function switchBox(next: VipBox) {
    box = next;
    gateSign("GATE " + box.gate, "V I P    /    " + box.block);
    roomSign(
      suite === undefined ? "VIP LOUNGE" : "SKYBOX  0" + (suite + 1),
      "S E C T I O N    " + box.block,
    );
    bay.visible = false;
    for (const c of box.chairs) {
      const { chair, skin } = upholstery[c.slot];
      chair.visible = !c.bay;
      if (c.bay) {
        bay.visible = true;
        bay.position.copy(chair.position);
        for (const part of bay.children)
          if (
            part instanceof T.Mesh &&
            part.material !== brass &&
            !part.material.transparent
          )
            part.material = skin;
      }
    }
  }
  switchBox(box);
  function style(
    taken: ReadonlySet<number>,
    selected: ReadonlySet<number>,
    hover: number = -1,
  ) {
    for (const c of box.chairs) {
      const m = upholstery[c.slot].skin,
        dim = taken.has(c.id),
        picked = selected.has(c.id),
        focused = c.slot === hover;
      const slate = [1, 4, 5, 8, 9].includes(
        (c.slot + (box.block % 2) * 2) % 11,
      );
      m.color.setHex(
        dim
          ? 0x45444b
          : c.bay
            ? 0x266797
            : suite !== undefined
              ? design.seat
              : slate
                ? 0x8693ae
                : 0xd56823,
      );
      m.emissive.setHex(
        dim ? 0x000000 : focused || picked ? 0xffaf38 : 0x000000,
      );
      m.emissiveIntensity = focused ? 0.44 : picked ? 0.22 : 0;
    }
  }
  style(new Set(), new Set());
  // A small number of lights for all eleven chairs. Pools and contact
  // shadows are baked into transparent planes, so no shadow maps are needed.
  const sky = new T.HemisphereLight(0xdce7ff, 0xffdbc3, 1.11);
  sky.position.set(0, 0, 1);
  const key = new T.DirectionalLight(0xfff3e4, 1.53);
  key.position.set(4, 6, 5.4);
  const rim = new T.DirectionalLight(0xffc581, 1.14);
  rim.position.set(-3, -6, 4);
  if (suite !== undefined) {
    sky.intensity = night ? 0.46 : 0.74;
    key.intensity = night ? 0.47 : 1.23;
    rim.intensity = 0.4;
    scene.environmentIntensity = 0.46;
  }
  scene.add(sky, key, rim);
  for (const [x, y, z, power, reach] of [
    [0, -5.76, 3.24, 21, 7.5],
    [-4.82, -2.84, 3.22, 17, 6.5],
    [4.82, -2.84, 3.22, 17, 6.5],
    [0, 0.16, 3.82, 17, 6],
    [passageX, -10, 3.39, 9, 6],
    [passageX, -17, 3.43, 9, 6],
  ]) {
    const light = new T.PointLight(
      suite !== undefined ? design.light : 0xffb671,
      suite === undefined ? power : power * 0.66,
      reach,
      2,
    );
    light.position.set(x, y, z);
    scene.add(light);
  }
  function dispose() {
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    textures.forEach((t) => t.dispose());
    scene.clear();
  }
  function slide(fraction: number) {
    doors.forEach((d, i) => (d.position.x = (i ? -1 : 1) * fraction * 1.72));
  }
  return { scene, outside, style, switchBox, dispose, slide };
}
