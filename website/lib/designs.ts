import { mediaUrl } from "./media";
import originals from "./venues.json";
import morocco from "./morocco.json";
import type { Blocks, Seat } from "./model";

type Design = (typeof originals)[number] | (typeof morocco)[number];
const designs: Design[] = [...originals, ...morocco];
export default designs;
export const profiles = morocco;
export const zoneLights = ["#916aff","#20d6ed","#ff4254","#ffbe44"];
export const zones = [
  "Upper ends",
  "Ends & corners",
  "Sidelines",
  "Premium central",
];
export const venueFor = (design: number) =>
  profiles.find((p) => p.design === design);
export const venueOfBlock = (block: number) =>
  venueFor(Math.floor(block / 1000));
export const scaleFor = (design: number) => {
  const profile = venueFor(design);
  return profile ? profile.extent / 105 : 1;
};
// The wheelchair bay and six adjoining places on each lower gallery share the level entrance.
export function accessType(block: number, id: number) {
  if (
    id % 1000 > 7 ||
    Math.floor(block / 100) % 10 !== 0 ||
    Math.floor(id / 1000) !== venueOfBlock(block)?.accessRow
  )
    return;
  return id % 1000 === 1 ? "Wheelchair space" : "Step-free seat";
}
export function gateCode(b: number) {
  return (
    (venueOfBlock(b)?.prefix ?? "") +
    ((Math.floor(b / 100) % 10) + 1) +
    "-" +
    String(b % 100).padStart(2, "0")
  );
}

export type Bank = {
  block: number;
  level: number;
  zone: number;
  side: number;
  gate: string;
  rise: number;
  z: number;
  corners: [number, number][];
  counts: number[];
  finishes?: string[];
};
const banks = new Map<number, Bank>();
export const bankFor = (b: number) => banks.get(b);
export const venueBanks = (design: number) =>
  Array.from(banks.values())
    .filter((b) => Math.floor(b.block / 1000) === design)
    .sort((a, b) => a.block - b.block);
export function expandLayout(design: number, data: Bank[]): Blocks {
  const venue = venueFor(design);
  if (!venue || data.length !== venue.sections) throw Error("Unknown layout");
  const result: Blocks = {};
  let total = 0;
  for (const s of data) {
    if (
      Math.floor(s.block / 1000) !== design ||
      s.gate !== gateCode(s.block) ||
      result[s.block]
    )
      throw Error("Inconsistent section");
    const [A, B, C, D] = s.corners;
    const list: Seat[] = [];
    for (let k = 0; k < s.counts.length; k++) {
      const n = s.counts[k],
        t = (k + 0.5) / s.counts.length;
      const x = A[0] + (C[0] - A[0]) * t,
        y = A[1] + (C[1] - A[1]) * t;
      const dx = B[0] + (D[0] - B[0]) * t - x,
        dy = B[1] + (D[1] - B[1]) * t - y;
      const width = Math.hypot(dx, dy),
        step = (width - 1.65) / n;
      const yaw = Math.atan2(-dy, -dx),
        z = s.z + k * s.rise;
      for (let i = 0; i < n; i++) {
        const part = (0.825 + (i + 0.5) * step) / width;
        list.push([k + 1, i + 1, x + dx * part, y + dy * part, z, yaw, 1]);
      }
      total += n;
    }
    result[s.block] = list;
    banks.set(s.block, s);
  }
  if (total !== venue.capacity) throw Error("Incomplete venue");
  return result;
}
// Only the immutable layout is reused. Each stock response applies its own
// closures and reservations, even when switching between games at one venue.
let layoutCache: { design: number; blocks: Blocks } | undefined;
export async function loadLayout(design: number, signal: AbortSignal) {
  signal.throwIfAborted();
  if (layoutCache?.design === design) return layoutCache.blocks;
  const profile = venueFor(design);
  const response = await fetch(
    mediaUrl(profile ? "/venues/" + profile.id + "-layout.json" : "/seats.json"),
    { signal },
  );
  if (!response.ok) throw Error("Unable to load seat data");
  const data = await response.json();
  signal.throwIfAborted();
  const blocks = profile ? expandLayout(design, data as Bank[]) : (data as Blocks);
  layoutCache = { design, blocks };
  return blocks;
}
