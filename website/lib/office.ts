import { zone } from "./cup";
import { matches, type Blocks, type Order } from "./model";

// Copied addresses can carry Unicode line separators or directional marks.
// Clean the field before native email validation runs, including on autofill.
export function cleanEmailInput({ currentTarget: input }: { currentTarget: HTMLInputElement }) {
  const clean = input.value.replace(/[\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g, "").trim();
  if (clean !== input.value) input.value = clean;
}

export type User = {
  id: string;
  email: string;
  name: string;
  role: "ADMIN" | "SUPPORT" | "CUSTOMER";
  verified: boolean;
};
export type Session = {
  simulation?: boolean;
  previewOnly?: boolean;
  spring: boolean;
  user?: User;
  csrf?: string;
  googleClientId?: string;
  googleLinked?: boolean;
};
export type Fixture = {
  cup_no?: number | null;
  room_limit?: number;
  id: number;
  home: string;
  away: string;
  day: string;
  time: string;
  year: number;
  place: string;
  city: string;
  base: number;
  design: number;
  open: boolean;
  venue: number;
  kickoff: string;
  opens: string;
  closes: string;
  selling: boolean;
  cancel_hours: number;
};
export const demo: Fixture[] = matches.map((m, i) =>
  formatFixture({
    ...m,
    year: 2030,
    day: "",
    time: "",
    open: true,
    venue: i + 6,
    opens: "2026-01-01T00:00:00Z",
    closes: m.kickoff,
    selling: true,
    cancel_hours: 24,
  }),
);
export type Hold = {
  booking: string;
  fixture: number;
  block: number;
  codes: string;
  amount: number;
  expires: string;
};
export type Rule = {
  venue: number;
  block: number;
  seat: number;
  available: boolean;
};
export type Stock = {
  sold: string[];
  tickets: (Order & { codes?: string })[];
  overrides?: Rule[];
  match?: Fixture;
};
let csrf = "";
export async function api<T = void>(
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const image = body instanceof Blob;
  const r = await fetch("/api/tifo/" + path, {
    cache: "no-store",
    signal,
    method: body === undefined ? "GET" : "POST",
    headers:
      body === undefined
        ? {}
        : {
            "Content-Type": image ? "image/jpeg" : "application/json",
            "X-XSRF-TOKEN": csrf,
          },
    body: image ? body : body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    throw Error("Ticket office unavailable. Try again shortly.");
  }
  if (!r.ok)
    throw Error(
      data?.error ||
        (r.status === 401
          ? "Sign in to continue."
          : r.status === 403
            ? "Access denied or session expired. Reload and try again."
            : "Could not complete your request."),
    );
  if (path === "session") csrf = data.csrf;
  return data as T;
}
export function formatFixture(f: Fixture) {
  const date = new Date(f.kickoff);
  const timeZone = f.cup_no ? zone : undefined;
  return {
    ...f,
    day: date.toLocaleDateString("en-US", {
      timeZone,
      weekday: "short",
      month: "short",
      day: "numeric",
    }),
    year: f.cup_no
      ? +date.toLocaleDateString("en-GB", { timeZone, year: "numeric" })
      : date.getFullYear(),
    time: date.toLocaleTimeString("en-GB", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
    }),
  };
}
export function applyRules(blocks: Blocks, rules: Rule[]): Blocks {
  if (!rules.length) return blocks;
  const out = { ...blocks };
  for (const b of new Set(rules.map((r) => r.block))) {
    const map = new Map(
      rules.filter((r) => r.block === b).map((r) => [r.seat, r.available]),
    );
    if (blocks[b])
      out[b] = blocks[b].map((q) => [
        q[0],
        q[1],
        q[2],
        q[3],
        q[4],
        q[5],
        Number(map.get(0) !== false && (map.get(q[0] * 1000 + q[1]) ?? q[6])),
      ]);
  }
  return out;
}
