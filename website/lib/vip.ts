import {
  accessType,
  bankFor,
  gateCode,
  venueBanks,
  type Bank,
} from "./designs";
import { code, type Blocks, type Seat } from "./model";

// A box occupies a stable window of two real rows. Room coordinates describe
// the larger interior furnishings. The field camera always uses the seat tuple.
export type VipChair = {
  q: Seat;
  id: number;
  slot: number;
  x: number;
  y: number;
  z: number;
  bay: boolean;
};
export type VipBox = {
  suite?: number;
  key: string;
  block: number;
  gate: string;
  levelAccess: boolean;
  chairs: VipChair[];
};
export const maxVipSeats = 6; // Booking.Selection
export const vipStep = 0.94;
export const vipPitch = 1.7;
export const vipGap = 2.17;

function makeBox(bank: Bank, list: Seat[], levelAccess: boolean): VipBox {
  const chairs: VipChair[] = [];
  for (const rear of [false, true]) {
    const row = bank.counts.length - (rear ? 0 : 1);
    const slots = rear ? 6 : 5;
    const first = levelAccess
      ? 1
      : Math.floor((bank.counts[row - 1] - slots) / 2) + 1;
    for (let i = 0; i < slots; i++) {
      const id = row * 1000 + first + i;
      const q = list.find((q) => code(q) === id);
      if (!q) throw Error("Incomplete VIP seating layout");
      chairs.push({
        id,
        slot: chairs.length,
        q,
        x: (i - (slots - 1) / 2) * (rear ? vipPitch : 1.83),
        y: rear ? -vipGap : 0.45,
        z: rear ? vipStep : 0,
        bay: accessType(bank.block, id) === "Wheelchair space",
      });
    }
  }
  return {
    key: bank.block + (levelAccess ? "-access" : ""),
    block: bank.block,
    gate: gateCode(bank.block),
    levelAccess,
    chairs,
  };
}
export function vipBoxes(design: number, blocks: Blocks): VipBox[] {
  const banks = venueBanks(design).filter(
    (b) => b.zone === 3 && blocks[b.block],
  );
  // Start near halfway. A box's number and seat mapping never depend on sales.
  const centre = (b: Bank) => Math.abs(b.corners[2][0] + b.corners[3][0]);
  banks.sort(
    (a, b) => a.level - b.level || centre(a) - centre(b) || a.block - b.block,
  );
  return [
    ...banks.map((b) => makeBox(b, blocks[b.block], false)),
    ...banks
      .filter((b) => b.level === 0)
      .map((b) => makeBox(b, blocks[b.block], true)),
  ];
}
export const suiteNames = ["Executive", "Royal", "Panoramic"];
// Use five central places in the row immediately below the two VIP rows.
// The booking API, seat map and suite all address the very same inventory.
function rankedBanks(design: number, blocks: Blocks) {
  const centre = (b: Bank) => Math.abs(b.corners[2][0] + b.corners[3][0]);
  return venueBanks(design)
    .filter((b) => b.zone === 3 && blocks[b.block])
    .sort(
      (a, b) =>
        Math.abs(a.level - 1) - Math.abs(b.level - 1) ||
        centre(a) - centre(b) ||
        a.block - b.block,
    );
}

export function skyboxes(design: number, blocks: Blocks): VipBox[] {
  const banks = rankedBanks(design, blocks);
  if (!banks.length) return [];
  const first = banks[0];
  // Three adjacent bays on the same tier, keeping the original two central suites.
  return banks
    .filter(
      (b) => b.level === first.level && Math.abs(b.block - first.block) <= 1,
    )
    .map((bank, suite) => makeSuite(bank, suite, blocks));
}

function makeSuite(
  { block, counts }: Bank,
  suite: number,
  blocks: Blocks,
): VipBox {
  const row = counts.length - 2;
  const first = Math.floor((counts[row - 1] - 5) / 2) + 1;
  const chairs = Array.from({ length: 5 }, (_, slot) => {
    const id = row * 1000 + first + slot;
    const q = blocks[block].find((q) => code(q) === id);
    if (!q) throw Error("Missing skybox seat");
    return { q, id, slot, x: (slot - 2) * 1.83, y: 0.45, z: 0, bay: false };
  });
  return {
    suite,
    key: block + "-suite",
    block,
    chairs,
    levelAccess: false,
    gate: gateCode(block),
  };
}

// Booking.created is in epoch milliseconds. Preserve the original floor plan
// for tickets issued before the gallery opened, including ordinary seats.
// The public and local databases switched at different times. Keep both
// cutoffs fixed across subsequent builds. Never use the visitor's clock.
export function galleryCutover(host: string) {
  return Date.parse(
    host === "wc2030-morocco.pages.dev" || host.endsWith(".wc2030-morocco.pages.dev")
      ? "2026-12-24T18:05:03Z"
      : "2026-12-24T16:39:00Z",
  );
}
export const galleryOpened = galleryCutover(
  typeof location === "undefined" ? "" : location.hostname,
);

export function boxForSeat(
  block: number,
  id: number,
  blocks: Blocks,
  created?: number,
) {
  const b = bankFor(block);
  if (b?.zone === 3 && Math.floor(id / 1000) === b.counts.length - 2) {
    const design = Math.floor(block / 1000);
    const legacy = created !== undefined && created < galleryOpened;
    const box = legacy
      ? rankedBanks(design, blocks)
          .slice(0, 3)
          .map((bank, suite) => makeSuite(bank, suite, blocks))
          .find((room) => room.block === block)
      : skyboxes(design, blocks).find((room) => room.block === block);
    const chair = box?.chairs.find((c) => c.id === id);
    return box && chair ? { box, chair } : undefined;
  }
  if (
    !b ||
    b.zone !== 3 ||
    !blocks[block] ||
    Math.floor(id / 1000) < b.counts.length - 1
  )
    return;
  const access = id % 1000 <= 6;
  if (access && b.level !== 0) return;
  const box = makeBox(b, blocks[block], access);
  const chair = box.chairs.find((c) => c.id === id);
  if (chair) return { box, chair };
}
export function openVipSeat(
  box: VipBox,
  chair: VipChair,
  sold: ReadonlySet<string>,
) {
  return !!chair.q[6] && !sold.has(box.block + "-" + chair.id);
}
export function firstBox(
  boxes: VipBox[],
  sold: ReadonlySet<string>,
  block: number,
  ids: number[],
) {
  const same = boxes.findIndex(
    (b) =>
      b.block === block && ids.some((id) => b.chairs.some((c) => c.id === id)),
  );
  if (same >= 0) return same;
  const stepFree = ids.some((id) => accessType(block, id));
  const needsBay = ids.some(
    (id) => accessType(block, id) === "Wheelchair space",
  );
  const available = boxes.findIndex(
    (b) =>
      b.levelAccess === stepFree &&
      b.chairs.filter(
        (c) =>
          openVipSeat(b, c, sold) &&
          (!stepFree || c.z > 0) &&
          (needsBay || !c.bay),
      ).length >= Math.max(1, ids.length) &&
      (!needsBay || b.chairs.some((c) => c.bay && openVipSeat(b, c, sold))),
  );
  if (available >= 0) return available;
  const any = boxes.findIndex(
    (b) =>
      b.levelAccess === stepFree &&
      b.chairs.some((c) => openVipSeat(b, c, sold)),
  );
  return any >= 0
    ? any
    : Math.max(
        0,
        boxes.findIndex((b) => b.levelAccess === stepFree),
      );
}
