import * as T from "three";
import { mediaUrl } from "./media";
import type { Seat } from "./model";
import themes, { bankFor } from "./designs";

export function bayModel() {
  const g = new T.BoxGeometry(0.72, 1.1, 0.026)
    .toNonIndexed()
    .translate(0.13, 0.22, 0.025);
  const colors = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < colors.length; i += 3) colors.set([0.07, 0.74, 0.91], i);
  g.setAttribute("color", new T.BufferAttribute(colors, 3));
  return g;
}

// Decode compact triangle lists exported from Blender in stadium metres.
export async function geometry(name: string, scale: number) {
  const res = await fetch(mediaUrl("/" + name + ".bin"));
  if (!res.ok) throw Error("Geometry failed to load");
  const buf = await new Response(
    res.body!.pipeThrough(new DecompressionStream("gzip")),
  ).arrayBuffer();
  return decodeGeometry(buf, scale);
}
export function decodeGeometry(buf: ArrayBuffer, scale: number) {
  const v = new DataView(buf),
    positions = new Float32Array(v.byteLength / 3),
    colors = new Float32Array(positions.length);
  for (let i = 0, j = 0; i < v.byteLength; i += 9) {
    for (let k = 0; k < 3; k++, j++) {
      positions[j] = v.getInt16(i + k * 2, true) / scale;
      colors[j] = v.getUint8(i + 6 + k) / 255;
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.BufferAttribute(positions, 3));
  geo.setAttribute("color", new T.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

export type Venue = (typeof themes)[number];
export function rgb(hex: string) {
  const code = parseInt(hex.slice(1), 16);
  return [(code >> 16) / 255, ((code >> 8) & 255) / 255, (code & 255) / 255];
}

export function seatPalette(design: number) {
  const theme = themes[design];
  return ("upholstery" in theme && theme.upholstery) || [theme.primary, theme.secondary];
}

export function seatFinish(design: number, block: number, q: Seat) {
  const finish = bankFor(block)?.finishes?.[q[0] - 1]?.[q[1] - 1];
  return finish === undefined ? Number(accent(design, block, q)) : Number(finish);
}

// Same parametric upholstery masks as scripts/venues.py. Keep row and seat
// identities independent of material, picking and the reservation ledger.
export function accent(fixture: number, b: number, q: Seat) {
  const [r, n] = q;
  if (fixture >= 5)
    return (n + 2 * r + b) % [24, 19, 8, 30, 13, 22][fixture - 5] < 3;
  switch (fixture) {
    case 0:
      return r === 4 || r === 13 || r === 14 || (n + r) % 28 < 2;
    case 1:
      return (n + 2 * r) % 22 < 5;
    case 2:
      return (Math.floor((n - 1) / 5) + Math.floor((r - 1) / 5)) % 3 === 0;
    case 3:
      return r === 3 || r === 4 || r === 9 || r === 15;
    default:
      return (b + Math.floor((n - 1) / 8)) % 2 === 0;
  }
}

export function recolor(
  source: T.BufferGeometry,
  replacements: Record<number, string>,
) {
  const mesh = source.clone(),
    c = mesh.attributes.color;
  const palette = new Map(
    Object.entries(replacements).map(([from, to]) => [Number(from), rgb(to)]),
  );
  for (let i = 0; i < c.count; i++) {
    const id =
      (Math.round(c.getX(i) * 255) << 16) |
      (Math.round(c.getY(i) * 255) << 8) |
      Math.round(c.getZ(i) * 255);
    const color = palette.get(id);
    if (color) c.setXYZ(i, color[0], color[1], color[2]);
  }
  return mesh;
}
export function interior(source: T.BufferGeometry, theme: Venue) {
  return recolor(source, {
    0xeb1834: theme.primary,
    0xff213d: theme.primary,
    0xb30b28: theme.secondary,
    0xb3a696: "#85838a",
    0xbd7051: "#4c4755",
  });
}

// A direct seat preview never needs the exterior or surrounding district.
let roofCache: { design: number; data: Promise<T.BufferGeometry> } | undefined;
export function venueRoof(design: number) {
  if (roofCache?.design !== design) {
    const data = geometry("venues/" + themes[design].id + "-roof", 100);
    roofCache = { design, data };
    data.catch(() => {
      if (roofCache?.data === data) roofCache = undefined;
    });
  }
  return roofCache.data;
}

// Hold one district at a time. The browser can reuse the compressed assets
// after a match switch without retaining five full sets of GPU buffers.
let current: { index: number; meshes: Promise<T.BufferGeometry[]> } | undefined;
export function venueMeshes(fixture: number) {
  if (!current || current.index !== fixture) {
    const id = themes[fixture].id;
    const meshes = Promise.all([
      geometry("venues/" + id + "-shell", 100),
      venueRoof(fixture),
      geometry("venues/" + id + "-district", 100),
    ]);
    current = { index: fixture, meshes };
    meshes.catch(() => {
      if (current?.meshes === meshes) current = undefined;
    });
  }
  return current.meshes;
}

// The 3D picker and POV share one decoded bowl, without preloading other venues.
let bowlCache: { design: number; data: Promise<T.BufferGeometry> } | undefined;
export function venueBowl(design: number) {
  if (bowlCache?.design !== design) {
    const data = geometry("venues/" + themes[design].id + "-bowl", 100);
    bowlCache = { design, data };
    data.catch(() => {
      if (bowlCache?.data === data) bowlCache = undefined;
    });
  }
  return bowlCache.data;
}
let chairCache: Promise<T.BufferGeometry> | undefined;
let tangierChair: Promise<T.BufferGeometry> | undefined;
export function chairModel(design?: number) {
  if (design === 8) {
    return (tangierChair ??= geometry("venues/tangier-chair", 10000).catch(e => {
      tangierChair = undefined;
      throw e;
    }));
  }
  if (!chairCache) {
    chairCache = geometry("chair", 10000);
    chairCache.catch(() => {
      chairCache = undefined;
    });
  }
  return chairCache;
}
