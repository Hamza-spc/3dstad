import { accessType, bankFor } from "./designs";
import { code, cost, type Blocks, type Seat } from "./model";

export type Preferences = {
  count: number;
  sort: "view" | "price" | "near";
  budget: string;
  distance: string;
  access: "standard" | "level" | "bay";
};
export const defaults: Preferences = {
  count: 1,
  sort: "view",
  budget: "",
  distance: "",
  access: "standard",
};
export type Choice = { block: number; seats: number[]; preview: number };
export type Result = Choice & { price: number; metres: number; score: number };

// Horizontal distance to the nearest point of the 105 × 68 m playing area.
export function distance(q: Seat) {
  return Math.hypot(
    Math.max(0, Math.abs(q[2]) - 52.5),
    Math.max(0, Math.abs(q[3]) - 34),
  );
}

// Favour views of both goals from near halfway, with moderate elevation.
function quality(q: Seat, metres: number) {
  const radius = Math.hypot(q[2], q[3]);
  const angle = Math.atan2(q[4] + 1.19, radius);
  return (
    100 -
    (38 * Math.abs(q[2])) / radius -
    30 * Math.min(1, Math.abs(angle - 0.24) / 0.24) -
    32 * Math.min(1, metres / 90)
  );
}

export function available(choice: Choice, blocks: Blocks, sold: Set<string>) {
  const list = blocks[choice.block];
  return (
    !!list &&
    choice.seats.every(
      (id) =>
        !sold.has(choice.block + "-" + id) &&
        list.some((q) => code(q) === id && q[6]),
    )
  );
}

export function recommend(
  blocks: Blocks,
  sold: Set<string>,
  base: number,
  prefs: Preferences,
) {
  const { count, sort, access } = prefs;
  const maxPrice = prefs.budget === "" ? Infinity : Number(prefs.budget);
  const maxDistance = prefs.distance === "" ? Infinity : Number(prefs.distance);
  const results: Result[] = [];
  if (
    !Number.isInteger(count) ||
    count < 1 ||
    count > 6 ||
    !(maxPrice >= 0 && maxDistance >= 0)
  )
    return results;
  const compare = (a: Result, b: Result) =>
    (sort === "price"
      ? a.price - b.price
      : sort === "near"
        ? a.metres - b.metres
        : 0) ||
    b.score - a.score ||
    a.price - b.price ||
    a.block - b.block;
  // One rolling window per section. Keep one result per section so fans
  // see different angles instead of many overlapping runs of chairs.
  for (const [key, list] of Object.entries(blocks)) {
    const block = Number(key),
      bank = bankFor(block);
    if (!bank || (access !== "standard" && bank.level !== 0)) continue;
    const price = cost(0, block, base);
    if (price > maxPrice) continue;
    let best: Result | undefined,
      run = 0,
      sum = 0;
    const scores = new Array<number>(count),
      ranges = new Array<number>(count);
    for (let i = 0; i < list.length; i++) {
      const q = list[i],
        prev = list[i - 1];
      if (!prev || q[0] !== prev[0] || q[1] !== prev[1] + 1) run = 0;
      const level = accessType(block, code(q));
      const bay = level === "Wheelchair space";
      if (
        !q[6] ||
        (access !== "standard" && !level) ||
        (access !== "bay" && bay) ||
        (sold.size && sold.has(key + "-" + code(q)))
      ) {
        run = 0;
        continue;
      }
      const metres = distance(q);
      if (metres > maxDistance) {
        run = 0;
        continue;
      }
      if (!run) sum = 0;
      const slot = run % count;
      if (run >= count) sum -= scores[slot];
      scores[slot] = quality(q, metres);
      ranges[slot] = metres;
      sum += scores[slot];
      if (++run < count || (access === "bay" && q[1] !== count)) continue;
      const farthest = Math.max(...ranges);
      const score = sum / count;
      if (
        best &&
        (sort === "near"
          ? farthest > best.metres ||
            (farthest === best.metres && score <= best.score)
          : score <= best.score)
      )
        continue;
      best = {
        block,
        price,
        score,
        metres: farthest,
        preview: 0,
        seats: list.slice(i + 1 - count, i + 1).map(code),
      };
    }
    if (best) results.push(best);
  }
  return results.sort(compare).slice(0, 6);
}
