import * as T from "three";
import {
  FontLoader,
  type FontData,
} from "three/examples/jsm/loaders/FontLoader.js";
import helvetiker from "three/examples/fonts/helvetiker_bold.typeface.json";
import type { Venue } from "./venues";
import type { Walk } from "./walk";
import { levels } from "./model";

const font = new FontLoader().parse(helvetiker as unknown as FontData);

// Construct one vertex-colored mesh in the chosen aisle's coordinate system.
// x runs to the visitor's right, y is forward, and the threshold is y = 0.
export function entrance(route: Walk, theme: Venue) {
  const { right, out, gate, gateName, level } = route;
  const positions: number[] = [],
    colors: number[] = [];
  const cube = new T.BoxGeometry().toNonIndexed();
  const position = new T.Vector3();
  const basis = new T.Matrix4()
    .makeBasis(right, out.clone().negate(), new T.Vector3(0, 0, 1))
    .setPosition(gate);
  function append(shape: T.BufferGeometry, hex: number, transform: T.Matrix4) {
    const p = shape.attributes.position,
      indices = shape.index;
    const matrix = new T.Matrix4().multiplyMatrices(basis, transform);
    const c = [(hex >> 16) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
    for (let i = 0; i < (indices?.count ?? p.count); i++) {
      position
        .fromBufferAttribute(p, indices ? indices.getX(i) : i)
        .applyMatrix4(matrix);
      positions.push(position.x, position.y, position.z);
      colors.push(c[0], c[1], c[2]);
    }
  }
  function box(
    col: number,
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
    h: number,
    angle = 0,
    lean = 0,
  ) {
    const m = new T.Matrix4()
      .makeRotationZ(angle)
      .multiply(new T.Matrix4().makeRotationY(lean))
      .scale(new T.Vector3(w, d, h))
      .setPosition(x, y, z);
    append(cube, col, m);
  }
  function text(
    str: string,
    y: number,
    z: number,
    width: number,
    color: number,
    x = 0,
  ) {
    const geo = new T.ShapeGeometry(font.generateShapes(str, 1), 4);
    geo.computeBoundingBox();
    const size = geo.boundingBox!.getSize(new T.Vector3());
    geo.center();
    const scale = width / size.x;
    append(
      geo,
      color,
      new T.Matrix4()
        .makeRotationX(Math.PI / 2)
        .scale(new T.Vector3(scale, scale, scale))
        .setPosition(x, y, z),
    );
    geo.dispose();
  }
  const black = 0x111a2a,
    steel = 0x465468,
    white = 0xf3faff,
    color = parseInt(theme.primary.slice(1), 16),
    trim = parseInt(theme.trim.slice(1), 16),
    contrast = parseInt(theme.secondary.slice(1), 16);
  box(0x41495b, 0, -14.65, -0.07, 22, 13.5, 0.16);
  const underDeck = "prefix" in theme && level < 2;
  if (underDeck) {
    // Finish the underside of the upper terrace over the concourse.
    box(black, 0, -11.65, 4.04, 18, 7.5, 0.17);
    for (const x of [-3.5, -1.2, 1.2, 3.5])
      box(trim, x, -11.65, 3.94, 0.07, 7.5, 0.04);
  }
  // Slatted canopy, exterior lane dividers and recessed strip lights.
  for(const side of [-1,1]){
    for(const y of [-15.14,-12.86,-10.58]){
      const x=side*1.47;
      box(steel,x,y,.51,.072,.072,.98);
      box(black,x,y,.036,.271,.271,.037);
      box(white,x,y,.989,.082,.082,.043);
      if(y< -11){
        box(black,x,y+1.14,.863,.036,2.28,.109);
        box(trim,x,y+1.14,.888,.039,2.28,.014);
      }
    }
    if(underDeck){
      box(steel,side*5.561,-15.1,1.976,.291,.337,3.94);
      box(white,side*5.398,-15.1,2.019,.021,.182,3.402);
      for(let j=0;j<7;j++){
        const y=-9.087-j*.957;
        box(0x283242,side*2.922,y,3.921,5.83,.036,.074);
        box(j%2?trim:white,side*2.27,y,3.871,1.575,.059,.028);
      }
    }
  }
  box(0x535e70, 0, -4, 0.005, 3.62, 8.35, 0.04);
  box(black, 0, -4.05, 2.79, 3.7, 8.25, 0.16);
  if (route.accessible) {
    // A continuous gallery extends from the wide gate to the rear of the bay.
    // Keep its surface 12 mm above the existing terrace to avoid flicker.
    box(0x445666, 1.7, 0.76, -0.023, 7.5, 2.1, 0.07);
  }
  // Entry arch, illuminated lane markers and flanking scanners.
  for (const side of [-1, 1]) {
    box(0x1d293e, side * 5.34, -8.08, 2.4, 7.24, 0.36, 4.8);
    for (let i = 0; i < 28; i++)
      box(0x374760, side * (1.91 + i * 0.24), -8.3, 2.2, 0.044, 0.16, 4.4);
    if ("prefix" in theme) {
      // Pair the aisle code with a city sign and a facade motif for this venue.
      const x = side * 3.62;
      const stone = theme.id === "marrakech" || theme.id === "agadir";
      box(stone ? 0xb66b49 : black, x, -8.44, 2.18, 3.23, 0.18, 4.36);
      box(color, x, -8.56, 1.73, 3.18, 0.08, 1.37);
      const city = theme.city
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toUpperCase();
      text(city, -8.62, 1.75, 2.12, white, x);
      for (let i = 0; i < 8; i++) {
        const col = i % 2 ? trim : contrast;
        if (theme.id === "rabat" || theme.id === "fes") {
          box(col, x - 0.98 + 0.28 * i, -8.58, 3.39, 0.07, 0.06, 1.51, 0, 0.62);
          box(
            col,
            x - 0.98 + 0.28 * i,
            -8.58,
            3.39,
            0.07,
            0.06,
            1.51,
            0,
            -0.62,
          );
        } else if (theme.id === "tangier" || theme.id === "agadir") {
          box(
            theme.id === "tangier" ? (i < 4 ? 0x1261a2 : 0xd4e4f0) : col,
            x,
            -8.57,
            2.63 + i * 0.21,
            3.18 - i * 0.09,
            0.08,
            0.097,
          );
        } else {
          const height =
            theme.id === "hassan-ii"
              ? 1.8 - 0.31 * Math.abs(i - 3.5)
              : i % 2 === 0
                ? 0.7
                : 1.25;
          box(
            col,
            x - 1.26 + i * 0.36,
            -8.58,
            2.57 + height / 2,
            0.155,
            0.09,
            height,
          );
        }
      }
    }
    box(contrast, side * 1.77, -8.21, 1.85, 0.36, 0.62, 3.7);
    box(color, side * 1.74, -8.54, 1.8, 0.26, 0.045, 3.6);
    box(trim, side * 1.59, -8.52, 1.4, 0.035, 0.08, 2.8);
    const scanner = route.accessible ? 1.19 : 0.83;
    box(black, side * scanner, -8.66, 0.51, 0.44, 1.4, 1.02);
    box(steel, side * scanner, -8.66, 1, 0.45, 1.45, 0.14);
    box(black, side * scanner, -9.06, 1.11, 0.28, 0.39, 0.11);
    box(0x51ffc1, side * scanner, -9.37, 0.82, 0.25, 0.03, 0.055);
    box(0x60fdd4, side * scanner, -9.06, 1.173, 0.17, 0.22, 0.016);
    box(color, side * (scanner - 0.26), -8.68, 0.53, 0.035, 1.29, 0.78);
    box(trim, side * (scanner - 0.28), -8.68, 0.93, 0.04, 1.29, 0.021);
    for (let i = 0; i < 4; i++)
      box(0x768397, side * (0.64 + 1.3 * i), -11, 0.014, 0.012, 5.4, 0.006);
    // Leave the final metre open so the landing has a clear sightline
    // across the rear row when the camera turns towards the waypoint.
    for (let i = 0; i < 7; i++) {
      const y = -7.5 + i;
      box(i % 2 ? 0x353f55 : 0x39465d, side * 1.75, y, 1.36, 0.13, 0.99, 2.71);
      box(black, side * 1.66, y, 0.44, 0.12, 0.98, 0.88);
      box(steel, side * 1.59, y, 1.17, 0.12, 0.065, 0.24);
      box(color, side * 1.67, y, 1.69, 0.06, 0.99, 0.29);
      box(contrast, side * 1.66, y, 1.45, 0.035, 0.98, 0.018);
      box(white, side * 1.57, y, 0.24, 0.06, 0.85, 0.035);
      box(steel, side * 1.57, y + 0.5, 1.41, 0.15, 0.054, 2.78);
    }
    box(0xaab8ca, side * 1.45, -4.5, 0.99, 0.063, 7, 0.068);
    box(steel, side * 0.54, -4.05, 0.032, 0.024, 8.1, 0.012);
    box(white, side * 1.27, -4, 2.68, 0.07, 8.05, 0.046);
    for (let i = 0; i < 3; i++) {
      box(0x293447, side * (2.4 + i * 1.45), -9.8, 0.64, 0.18, 0.18, 1.28);
      box(trim, side * (2.4 + i * 1.45), -9.8, 1.14, 0.19, 0.19, 0.08);
    }
  }
  box(black, 0, -8.19, 3.73, 3.8, 0.58, 2.1);
  box(0x101521, 0, -8.56, 3.14, 3.73, 0.08, 0.94);
  box(trim, 0, -8.61, 2.65, 3.73, 0.04, 0.032);
  text("GATE " + gateName, -8.62, 3.14, 2.7, white);
  text(
    route.accessible ? "LEVEL ACCESS" : levels[level].toUpperCase(),
    -8.535,
    underDeck ? 3.78 : 3.94,
    1.9,
    white,
  );
  for (let i = 0; i < 8; i++) {
    box(0x242e43, 0, -7.5 + i, 2.68, 3.14, 0.092, 0.084);
    box(0x2b364e, 0, -7.5 + i, 0.028, 3.4, 0.016, 0.004);
    if (i % 2 === 0) box(white, 0, -7.5 + i, 2.625, 1.37, 0.23, 0.052);
  }
  box(black, 0, -1.4, 2.46, 2.62, 0.13, 0.42);
  text("SECTION " + route.block, -1.48, 2.45, 1.75, white);
  cube.dispose();
  const mesh = new T.BufferGeometry();
  mesh.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  mesh.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  mesh.computeVertexNormals();
  return mesh;
}

// The Blender export has continuous rear walls. Omit the pieces intersecting
// this temporary access tunnel, leaving the cached seat-view geometry intact.
export function openGate(bowl: T.BufferGeometry, walk: Walk) {
  const indices: number[] = [],
    p = bowl.attributes.position;
  const q = new T.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    let outside = 63;
    for (let j = 0; j < 3 && outside; j++) {
      q.fromBufferAttribute(p, i + j).sub(walk.gate);
      const x = q.dot(walk.right),
        d = q.dot(walk.out);
      outside &=
        (x < -2.4 ? 1 : x > 2.4 ? 2 : 0) |
        (d < -0.08 ? 4 : d > 20 ? 8 : 0) |
        (q.z < 0.01 ? 16 : q.z > 3.45 ? 32 : 0);
    }
    if (walk.accessible && outside) {
      // Clear the rear rail across the gallery, including the turn into the bay.
      let clear = 63;
      for (let j = 0; j < 3; j++) {
        q.fromBufferAttribute(p, i + j).sub(walk.gate);
        const x = q.dot(walk.right),
          d = q.dot(walk.out);
        clear &=
          (x < -1 ? 1 : x > 5.5 ? 2 : 0) |
          (d < -3 ? 4 : d > 1 ? 8 : 0) |
          (q.z < 0.01 ? 16 : q.z > 1.25 ? 32 : 0);
      }
      if (!clear) continue;
    }
    if (outside) indices.push(i, i + 1, i + 2);
  }
  // Independent buffers allow the portal to be disposed without deleting
  // the GPU attributes still used by the seated view.
  const g = bowl.clone();
  g.setIndex(indices);
  return g;
}
