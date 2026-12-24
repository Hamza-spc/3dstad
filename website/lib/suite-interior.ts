import { dishes, drinks as beverages } from "./suite-menu";
import * as T from "three";
import { skyboxDesign } from "./skybox-design";
import { suiteNames } from "./vip";
import { venueOfBlock } from "./designs";

type Surface = T.Material;
type Tools = {
  slab: (
    m: Surface,
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
    h: number,
    r?: number,
    rx?: number,
    ry?: number,
    rz?: number,
  ) => void;
  rod: (
    m: Surface,
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    top?: number,
    n?: number,
  ) => void;
  put: (
    g: T.BufferGeometry,
    m: Surface,
    x: number,
    y: number,
    z: number,
  ) => void;
  ao: (x: number, y: number, z: number, w: number, h: number) => void;
  finish: (
    color: number,
    roughness?: number,
    metalness?: number,
    map?: T.Texture,
  ) => T.MeshStandardMaterial;
  lit: (color: number) => T.MeshBasicMaterial;
  artwork: (
    w: number,
    h: number,
    paint: (ctx: CanvasRenderingContext2D) => void,
  ) => T.CanvasTexture;
  materials: Set<Surface>;
  textures: T.Texture[];
  glass: Surface;
  led: Surface;
  walnut: Surface;
  ivory: Surface;
  brass: Surface;
  black: Surface;
  bronze: Surface;
  wood: T.Texture;
  stone: T.Texture;
};
export function furnish(
  index: number,
  block: number,
  fixture: string | undefined,
  t: Tools,
) {
  const {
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
  } = t;
  const design = skyboxDesign(block);
  const { style } = design;
  const tiled = style === "arcade" || style === "mosaic";
  const marine = style === "tide";
  const textile = finish(design.rug, 0.93, 0, stone),
    upholstery = finish(design.seat, 0.53, 0.01, stone),
    cushion = finish(0xe7dbc2, 0.9, 0, stone),
    onyx = finish(0x181a19, 0.26, 0.13, stone),
    oak = finish(design.oak, 0.55, 0, wood),
    china = finish(0xfff6e4, 0.31),
    silver = finish(0xd8d9d7, 0.24, 0.86),
    terracotta = finish(0xa44c2b, 0.37),
    leaf = finish(0x355837, 0.86),
    amber = lit(design.light);
  const marbleTexture = artwork(1024, 512, (c) => {
    const im = c.createImageData(1024, 512);
    for (let y = 0; y < 512; y++)
      for (let x = 0; x < 1024; x++) {
        const a =
          x * 0.019 +
          y * 0.03 +
          Math.sin(y * 0.07 + x * 0.024) +
          0.23 * Math.cos(0.23 * y + 0.09 * x) +
          0.08 * Math.sin(x * 2 + y * 0.3);
        const v =
          234 +
          8 * Math.sin(a) -
          55 * Math.pow(Math.abs(Math.cos(a * 0.35)), 72) +
          5 * Math.sin(x * y);
        const i = (y * 1024 + x) * 4;
        im.data.set([v, v - 6, v - 12, 255], i);
      }
    c.putImageData(im, 0, 0);
  });
  t.textures.push(marbleTexture);
  const marble = finish(0xf9f1de, 0.28, 0.05, marbleTexture);
  function print(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    paint: (c: CanvasRenderingContext2D) => void,
    mirror = false,
  ) {
    const tex = artwork(1024, 576, paint);
    t.textures.push(tex);
    const mat = new T.MeshBasicMaterial({ map: tex });
    t.materials.add(mat);
    put(
      new T.PlaneGeometry(w, h)
        .rotateX(Math.PI / 2)
        .rotateZ(mirror ? Math.PI : 0),
      mat,
      x,
      y,
      z,
    );
  }
  const floor = 0.94;
  // Inlaid carpet, bound edge and stitched modular sofa facing the media wall.
  slab(textile, -2.18, -4.45, 0.953, 4.06, 4.28, 0.024, 0.01);
  for (const x of [-4.14, -0.22])
    slab(brass, x, -4.45, 0.968, 0.013, 4.1, 0.004);
  for (const y of [-6.49, -2.41])
    slab(brass, -2.18, y, 0.968, 3.92, 0.013, 0.004);
  ao(-2.18, -3.22, 0.967, 5.49, 2.25);
  slab(onyx, -2.18, -3.15, 1.09, 3.18, 0.84, 0.22, 0.045);
  slab(upholstery, -2.18, -2.74, 1.5, 3.25, 0.235, 0.86, 0.103, -0.09);
  for (let i = -1; i <= 1; i++) {
    const x = -2.18 + i * 0.96;
    slab(upholstery, x, -3.25, 1.305, 0.955, 0.838, 0.255, 0.118);
    slab(upholstery, x, -2.95, 1.723, 0.956, 0.294, 0.716, 0.137, -0.17);
    if (i) {
      slab(upholstery, -2.18 + 1.54 * i, -3.17, 1.4, 0.244, 0.982, 0.59, 0.105);
      slab(
        cushion,
        x + i * 0.14,
        -3.238,
        1.677,
        0.466,
        0.208,
        0.508,
        0.094,
        -0.29,
        i * 0.26,
        i * 0.15,
      );
    }
  }
  for (const [x, y, r, h] of [
    [-2.41, -4.77, 0.61, 0.4],
    [-1.56, -4.66, 0.39, 0.51],
  ]) {
    ao(x, y, 0.972, r * 3, r * 3);
    rod(bronze, x, y, 0.991 + h / 2, r * 0.56, h, r * 0.45, 32);
    rod(brass, x, y, 0.971 + h, r, 0.046, r, 48);
    rod(marble, x, y, 1.004 + h, r, 0.044, r, 48);
  }
  function tea(x: number, y: number, z: number) {
    rod(silver, x, y, z + 0.014, 0.205, 0.027, 0.211, 40);
    rod(silver, x, y, z + 0.087, 0.082, 0.119, 0.062, 24);
    rod(silver, x, y, z + 0.157, 0.067, 0.033, 0.016);
    rod(brass, x, y, z + 0.184, 0.014, 0.022);
    put(
      new T.TorusGeometry(0.058, 0.009, 6, 24).rotateX(1.57),
      silver,
      x + 0.078,
      y,
      z + 0.104,
    );
    slab(silver, x - 0.086, y, z + 0.116, 0.112, 0.022, 0.024, 0.01, 0, 0.71);
    for (const s of [-1, 1]) {
      rod(amber, x + 0.095 * s, y + 0.102, z + 0.068, 0.026, 0.082, 0.033);
      rod(brass, x + 0.095 * s, y + 0.102, z + 0.112, 0.034, 0.005);
    }
  }
  tea(-2.44, -4.7, 1.426);
  // Fluted TV recess with a match-specific, legible emissive screen.
  for (let i = 0; i < 40; i++)
    slab(
      i % 7 ? oak : brass,
      -4.16 + i * 0.102,
      -7.39,
      2.43,
      0.069,
      0.116,
      2.96,
      0.008,
    );
  slab(onyx, -2.17, -7.15, 1.294, 4.08, 0.577, 0.55, 0.021);
  slab(amber, -2.17, -6.855, 1.107, 4.03, 0.013, 0.013);
  slab(black, -2.17, -7.209, 2.683, 2.95, 0.124, 1.682, 0.044);
  slab(black, -2.17, -6.998, 1.619, 1.71, 0.126, 0.094, 0.026);
  print(
    -2.17,
    -7.14,
    2.683,
    2.891,
    1.625,
    (c) => {
      const g = c.createLinearGradient(0, 0, 850, 525);
      g.addColorStop(0, "#0c1920");
      g.addColorStop(1, "#" + design.seat.toString(16).padStart(6, "0"));
      c.fillStyle = g;
      c.fillRect(0, 0, 1024, 576);
      c.strokeStyle = "#ffffff17";
      c.lineWidth = 2;
      for (let i = 0; i < 35; i++) {
        c.beginPath();
        c.arc(950, 570, 120 + i * 13, 0, 7);
        c.stroke();
      }
      c.fillStyle = "#f6d596";
      c.font = "bold 25px Arial";
      c.fillText("M A T C H D A Y     /     M O R O C C O   2 0 3 0", 64, 80);
      c.fillStyle = "white";
      c.font = "bold 62px Arial";
      c.fillText(fixture || venueOfBlock(block)!.name, 64, 260, 890);
      c.font = "32px Arial";
      c.fillText(venueOfBlock(block)!.name, 64, 330, 900);
      c.fillStyle = "#ffdfa1";
      c.font = "bold 25px Arial";
      c.fillText(
        suiteNames[index].toUpperCase() + "    /    " + block,
        64,
        501,
      );
    },
    true,
  );
  // Chilled cabinet, individually labelled bottles, illuminated shelving.
  const drinks = [
    finish(0x186047, 0.24),
    finish(0xa34423, 0.22),
    finish(0x318598, 0.27),
    finish(0xe19a2c, 0.27),
  ];
  function bottle(x: number, y: number, z: number, i: number) {
    const m = drinks[i % 4];
    rod(m, x, y, z + 0.114, 0.043, 0.222, 0.043, 12);
    rod(m, x, y, z + 0.246, 0.043, 0.048, 0.019, 12);
    rod(m, x, y, z + 0.301, 0.019, 0.066);
    rod(brass, x, y, z + 0.337, 0.021, 0.019);
    rod(i % 2 ? ivory : china, x, y, z + 0.138, 0.044, 0.089, 0.044, 12);
  }
  slab(black, 4.61, -6.93, 2.096, 1.27, 1.031, 2.27, 0.045);
  slab(silver, 4.61, -6.404, 2.096, 1.225, 0.06, 2.165, 0.025);
  slab(onyx, 4.61, -6.341, 2.096, 1.107, 0.07, 2.074);
  for (let i = 0; i < 5; i++) {
    const h = 1.112 + i * 0.398;
    slab(led, 4.61, -6.207, h, 1.054, 0.191, 0.023);
    for (let j = 0; j < 8; j++)
      bottle(4.15 + j * 0.132, -6.229, h + 0.012, i + j);
  }
  slab(glass, 4.61, -6.09, 2.1, 1.119, 0.025, 2.055);
  slab(silver, 5.103, -6.034, 2.1, 0.042, 0.061, 0.602, 0.019);
  // Buffet with tiled splashback, a brass lamp rail and glazed tagines.
  slab(
    marine ? onyx : tiled ? textile : walnut,
    1.973,
    -7.39,
    2.44,
    3.74,
    0.211,
    2.99,
  );
  const pearl = lit(0xd5f4ff);
  if (tiled) {
    // Eight-point zellige mosaic behind the bronze display and lanterns.
    const tile = artwork(1024, 1024, (c) => {
      c.fillStyle = style === "mosaic" ? "#142c67" : "#113332";
      c.fillRect(0, 0, 1024, 1024);
      for (let x = 0; x <= 1024; x += 128)
        for (let y = 0; y <= 1024; y += 128) {
          c.save();
          c.translate(x, y);
          c.strokeStyle = "#e2ae65";
          c.lineWidth = 3;
          for (const r of [74, 55, 30]) {
            c.beginPath();
            for (let i = 0; i < 16; i++) {
              const a = (i * Math.PI) / 8,
                v = i % 2 ? r * 0.59 : r;
              c.lineTo(Math.cos(a) * v, Math.sin(a) * v);
            }
            c.closePath();
            c.fillStyle =
              style === "mosaic"
                ? r === 55
                  ? "#d4e7ef"
                  : "#193b83"
                : r === 55
                  ? "#1e5a50"
                  : "#193532";
            c.fill();
            c.stroke();
          }
          c.restore();
        }
    });
    t.textures.push(tile);
    const zellige = finish(0xfff5e5, 0.32, 0.05, tile);
    slab(zellige, 1.97, -7.272, 2.438, 3.733, 0.019, 2.986);
    slab(zellige, 1.966, -5.932, 1.36, 3.787, 0.021, 0.689);
    for (const x of [-4.1, -0.249]) {
      for (const y of [-3.96, -5.97]) {
        rod(brass, x, y, 3.752, 0.012, 0.466);
        rod(bronze, x, y, 3.492, 0.146, 0.128, 0.019, 8);
        rod(amber, x, y, 3.231, 0.132, 0.395, 0.132, 8);
        rod(brass, x, y, 2.96, 0.018, 0.144, 0.15, 8);
        for (let j = 0; j < 8; j++)
          rod(
            bronze,
            x + 0.133 * Math.sin(j * 0.7854),
            y + 0.133 * Math.cos(j * 0.7854),
            3.236,
            0.009,
            0.411,
          );
      }
    }
    for (let j = 0; j < 3; j++) {
      const x = 0.714 + 1.252 * j;
      for (const sign of [-1, 1])
        slab(brass, x + sign * 0.596, -7.001, 2.675, 0.031, 0.074, 1.644);
      put(
        new T.TorusGeometry(0.596, 0.023, 6, 32, Math.PI).rotateX(Math.PI / 2),
        brass,
        x,
        -7.001,
        3.493,
      );
    }
    for (const y of [-2.43, -6.47])
      slab(zellige, -2.18, y, 0.977, 3.94, 0.125, 0.01);
  }
  // Architectural details stay above the walking lanes and outside the TV.
  if (style === "canopy") {
    // Benslimane. Folded ivory ceiling panels and a suspended gold spine.
    for (let i = -5; i <= 5; i++) {
      const x = i * 0.8;
      for (const side of [-1, 1])
        slab(
          ivory,
          x + side * 0.2,
          -4.18,
          3.828,
          0.44,
          5.6,
          0.047,
          0,
          0,
          side * 0.47,
        );
      slab(amber, x, -4.18, 3.89, 0.038, 5.61, 0.053);
    }
    for (const r of [0.55, 0.82, 1.08]) {
      put(
        new T.TorusGeometry(r, 0.031, 8, 48),
        brass,
        -2.18,
        -4.6,
        2.76 + r * 0.62,
      );
      put(
        new T.TorusGeometry(r, 0.018, 6, 48),
        amber,
        -2.18,
        -4.6,
        2.73 + r * 0.62,
      );
    }
    for (const side of [-1, 1])
      rod(brass, -2.18 + side * 0.54, -4.6, 3.52, 0.012, 0.86);
  }
  if (style === "riad") {
    // Marrakech. Terracotta plaster, carved cross beams and pierced lamps.
    for (let i = 0; i < 7; i++) {
      slab(walnut, 0, -1.68 - i * 0.85, 3.84, 9.27, 0.16, 0.24, 0.02);
      slab(brass, 0, -1.68 - i * 0.85, 3.71, 9.28, 0.036, 0.021);
    }
    for (const x of [-3.48, -2.18, -0.88, 3.61]) {
      const y = x > 0 ? -3.38 : -4.55;
      rod(brass, x, y, 3.71, 0.016, 0.57);
      rod(bronze, x, y, 3.36, 0.285, 0.24, 0.04, 8);
      rod(amber, x, y, 3.1, 0.236, 0.32, 0.236, 8);
      rod(bronze, x, y, 2.82, 0.018, 0.24, 0.285, 8);
      for (let i = 0; i < 8; i++)
        rod(
          brass,
          x + 0.24 * Math.sin((i * Math.PI) / 4),
          y + 0.24 * Math.cos((i * Math.PI) / 4),
          3.1,
          0.019,
          0.34,
        );
    }
  }
  if (style === "palm") {
    // Agadir. Pale cedar pergola and woven, tiered pendants.
    for (let i = -16; i <= 16; i++)
      slab(oak, i * 0.273, -4.12, 3.885, 0.102, 5.83, 0.176);
    for (const x of [-2.18, 3.61]) {
      const y = x > 0 ? -3.39 : -4.64;
      rod(bronze, x, y, 3.685, 0.009, 0.62);
      rod(amber, x, y, 3.21, 0.19, 0.34, 0.12, 24);
      for (let i = 0; i < 11; i++)
        put(
          new T.TorusGeometry(0.18 + 0.47 * Math.sin(i * 0.158), 0.021, 6, 28),
          i % 3 ? oak : brass,
          x,
          y,
          3.44 - i * 0.055,
        );
    }
  }
  if (style === "mosaic") {
    // Fès. A stepped, eight-point coffer above the salon.
    for (let n = 0; n < 5; n++)
      for (const a of [0, Math.PI / 4])
        for (let j = 0; j < 4; j++) {
          const theta = a + (j * Math.PI) / 2,
            r = 1.52 - 0.21 * n;
          slab(
            n % 2 ? brass : walnut,
            -2.14 + r * Math.cos(theta),
            -4.31 + r * Math.sin(theta),
            3.867 - n * 0.108,
            0.113,
            2 * r,
            0.127,
            0,
            0,
            0,
            theta,
          );
        }
    rod(amber, -2.14, -4.31, 3.45, 0.65, 0.043, 0.65, 8);
  }
  if (marine) {
    // Ribbed canopy and a floating two-tier ring pendant over the table.
    for (let i = -10; i <= 10; i++)
      slab(
        i % 5 ? silver : pearl,
        i * 0.45,
        -4.289,
        3.956,
        0.034,
        5.79,
        0.042,
        0.007,
      );
    for (const r of [0.55, 0.76]) {
      const z = 2.986 + r * 0.52;
      put(new T.TorusGeometry(r, 0.022, 8, 60), silver, 3.61, -3.369, z);
      put(new T.TorusGeometry(r, 0.011, 8, 60), pearl, 3.61, -3.369, z - 0.023);
      for (const s of [-1, 1])
        rod(black, 3.61 + s * r, -3.369, (z + 3.986) / 2, 0.005, 3.986 - z);
    }
    for (let j = 0; j < 6; j++)
      slab(onyx, -3.932 + j * 0.704, -7.29, 2.44, 0.696, 0.064, 2.95, 0.014);
    for (const z of [1.77, 3.593])
      slab(pearl, -2.17, -7.242, z, 3.54, 0.03, 0.012);
  }
  for (let i = 0; i < 3; i++) {
    const z = 2.108 + i * 0.588;
    slab(oak, 1.975, -7.113, z, 3.78, 0.418, 0.05);
    slab(marine ? pearl : amber, 1.975, -6.989, z - 0.03, 3.7, 0.034, 0.016);
    for (let j = 0; j < 20; j++)
      if ((j + i) % 6 < 4) bottle(0.338 + j * 0.171, -7.085, z + 0.025, i + j);
  }
  slab(onyx, 1.964, -6.52, 1.426, 3.824, 1.067, 0.934, 0.036);
  if (!tiled)
    for (let i = 0; i < 60; i++)
      slab(
        i % 10 ? (marine ? onyx : oak) : brass,
        0.115 + i * 0.063,
        -5.968,
        1.462,
        0.049,
        0.056,
        0.822,
        0.005,
      );
  slab(marble, 1.969, -6.446, 1.923, 3.979, 1.21, 0.103, 0.027);
  slab(amber, 1.968, -5.932, 1.837, 3.8, 0.02, 0.021);
  ao(1.98, -5.93, floor, 5.52, 0.941);
  for (let i = 0; i < 3; i++) {
    const x = 0.571 + i * 0.758;
    rod(china, x, -6.362, 2, 0.218, 0.049, 0.259, 36);
    rod(
      i === 1 ? textile : terracotta,
      x,
      -6.362,
      2.101,
      0.228,
      0.166,
      0.085,
      32,
    );
    rod(brass, x, -6.362, 2.211, 0.035, 0.06, 0.043);
    ao(x, -6.362, 1.977, 0.783, 0.781);
    if (marine) continue;
    rod(brass, x, -6.362, 3.644, 0.012, 0.676);
    rod(bronze, x, -6.362, 3.189, 0.206, 0.242, 0.045, 32);
    rod(led, x, -6.362, 3.066, 0.19, 0.012, 0.193, 32);
  }
  tea(2.822, -6.331, 1.975);
  for (let i = 0; i < 6; i++)
    rod(china, 3.496, -6.37, 1.989 + i * 0.024, 0.135, 0.021, 0.154, 30);
  // Small standing card with a printed menu, legible in the inspection panel.
  slab(brass, 1.301, -5.968, 2.183, 0.29, 0.034, 0.414, 0.012);
  print(
    1.301,
    -5.948,
    2.183,
    0.27,
    0.39,
    (c) => {
      c.fillStyle = "#143a32";
      c.fillRect(0, 0, 1024, 576);
      c.textAlign = "center";
      c.fillStyle = "#f6d79c";
      c.font = "bold 76px Georgia";
      c.fillText("MENU", 512, 112);
      c.font = "41px Georgia";
      c.scale(1.61, 1);
      [...dishes, ...beverages].forEach(([name, price], i) => {
        c.textAlign = "left";
        c.fillText(name, 38, 165 + 43 * i, 461);
        c.textAlign = "right";
        c.fillText("€" + price, 589, 165 + 43 * i);
      });
    },
    true,
  );
  // Contact darkening along the cabinets and the toe kicks.
  for (const [x, y, w, d] of [
    [4.61, -6.31, 2.11, 1.07],
    [-2.17, -6.891, 5.22, 0.75],
    [1.96, -6.058, 5.8, 0.851],
  ])
    ao(x, y, 0.956, w, d);
  for (const x of [-3.4, -2.97, -1.48, -1.07]) {
    const h = 0.077 + 0.105 * Math.abs(Math.sin(x * 9));
    rod(x < -2 ? brass : ivory, x, -7.05, 1.568 + h * 0.5, 0.067, h, 0.058, 24);
    rod(amber, x, -7.05, 1.574 + h, 0.052, 0.013);
  }
  // Restaurant table with settings and upholstered chairs.
  const tx = 3.61,
    ty = -3.369;
  ao(tx, ty, 0.946, 3.71, 3.06);
  rod(bronze, tx, ty, 1.321, 0.325, 0.743, 0.151, 36);
  rod(brass, tx, ty, 1.663, 0.765, 0.033, 0.765, 48);
  rod(tiled ? marble : oak, tx, ty, 1.701, 0.767, 0.054, 0.767, 48);
  for (const s of [-1, 1]) {
    const x = tx + s * 0.89;
    for (const u of [-1, 1])
      for (const v of [-1, 1])
        rod(bronze, x + u * 0.189, ty + v * 0.189, 1.164, 0.019, 0.45);
    slab(upholstery, x, ty, 1.404, 0.531, 0.588, 0.109, 0.053);
    slab(
      upholstery,
      x + s * 0.247,
      ty,
      1.609,
      0.094,
      0.596,
      0.569,
      0.045,
      0,
      s * 0.14,
    );
    rod(china, tx + s * 0.493, ty, 1.751, 0.159, 0.038, 0.179, 32);
    for (const u of [-1, 1])
      slab(
        silver,
        tx + s * 0.499,
        ty + 0.217 * u,
        1.741,
        0.199,
        0.021,
        0.014,
        0.006,
      );
    rod(glass, tx + s * 0.311, ty + 0.29, 1.823, 0.043, 0.179, 0.055);
    slab(textile, tx + s * 0.49, ty, 1.782, 0.171, 0.087, 0.023, 0.01);
  }
  tea(tx, ty, 1.73);
  // Moroccan woodwork, planted corners and private washroom door.
  for (const [x, y] of [
    [-5.89, -2.25],
    [5.719, -5.38],
    [-0.365, -6.513],
  ]) {
    ao(x, y, 0.944, 0.935, 0.865);
    rod(onyx, x, y, 1.185, 0.18, 0.48, 0.251, 28);
    rod(brass, x, y, 1.425, 0.25, 0.021);
    for (let i = 0; i < 31; i++) {
      const a = i * 2.4,
        r = 0.133 + 0.009 * i;
      const blade = new T.SphereGeometry(1, 8, 6)
        .scale(0.051, 0.014, 0.354 + i * 0.005)
        .rotateX(0.267 + i * 0.026)
        .rotateZ(a);
      put(
        blade,
        leaf,
        x + r * Math.sin(a),
        y - r * Math.cos(a),
        1.794 + 0.109 * Math.sin(i),
      );
    }
  }
  slab(walnut, 6.195, -3.38, 2.195, 0.126, 1.428, 2.494);
  slab(brass, 6.119, -3.38, 2.19, 0.021, 1.315, 2.354);
  slab(oak, 6.096, -3.38, 2.19, 0.042, 1.273, 2.312);
  slab(brass, 6.022, -2.976, 1.971, 0.123, 0.22, 0.032, 0.01);
  for (const s of [-1, 1]) {
    const y = s < 0 ? -4.734 : -1.85;
    for (let i = 0; i < (tiled ? 10 : 5); i++) {
      const z = 2.04 + i * 0.107;
      slab(brass, s * 6.214, y, z, 0.033, 0.604, 0.039, 0.01, 0.785);
      slab(brass, s * 6.214, y, z, 0.033, 0.604, 0.039, 0.01, -0.785);
    }
  }
  // Full-height glazing. The outer lanes are sliding doors.
  for (let i = -2; i <= 2; i++) {
    slab(glass, i * 1.82, -1.12, 2.46, 1.809, 0.016, 3.041);
    for (const sign of [-1, 1])
      slab(bronze, i * 1.82 + sign * 0.908, -1.12, 2.453, 0.012, 0.071, 3.049);
  }
  slab(black, 0, -1.12, 3.981, 12.59, 0.112, 0.091);
}
