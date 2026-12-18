export type Team = {
  code: string;
  name: string;
  federation: string;
  pool: string;
  seed: number;
};
export type Row = {
  team: Team;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  gf: number;
  ga: number;
  gd: number;
  points: number;
  qualified: boolean;
};
export type Game = {
  number: number;
  fixture: number;
  stage: string;
  pool: string | null;
  home_ref: string;
  away_ref: string;
  home: string;
  away: string;
  ready: boolean;
  hg: number | null;
  ag: number | null;
  hp: number | null;
  ap: number | null;
  kickoff: string;
  city: string;
  place: string;
  design: number;
  base: number;
  open: boolean;
};
export type Cup = {
  revision: number;
  games: Game[];
  tables: Record<string, Row[]>;
  thirds: Row[];
  champion: string | null;
};
export const zone = "Africa/Casablanca";
export function cupDate(g: Game) {
  return new Date(g.kickoff).toLocaleDateString("sv-SE", { timeZone: zone });
}
export function when(g: Game, locale = "en-GB", full = false) {
  return new Date(g.kickoff).toLocaleString(locale, {
    timeZone: zone,
    day: "numeric",
    month: full ? "long" : "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
}
export function refName(key: string, tr: (s: string) => string = (s) => s) {
  const map: Record<string, string> = {
    "1": "Winner",
    "2": "Runner-up",
    W: "Winner",
    L: "Loser",
    T: "Best third",
  };
  if (!/^(?:[12][A-L]|[WLT]\d+)$/.test(key)) return tr(key);
  return (
    tr(map[key[0]]) +
    " " +
    (key[0] === "W" || key[0] === "L" ? "#" : "") +
    key.slice(1)
  );
}
export function result(g: Game) {
  return g.hg === null
    ? ""
    : g.hg +
        " – " +
        g.ag +
        (g.hp !== null ? " (" + g.hp + " – " + g.ap + ")" : "");
}
