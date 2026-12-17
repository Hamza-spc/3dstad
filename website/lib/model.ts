import { bankFor, profiles, venueOfBlock } from "./designs";

// Standalone preview uses the same stable fixture IDs and base prices as Spring.
const sampleGames = [
  ["Portugal", "2030-06-12T20:00:00+01:00", 75],
  ["Senegal", "2030-06-15T18:00:00+01:00", 55],
  ["Egypt", "2030-06-18T20:00:00+01:00", 40],
  ["Germany", "2030-06-21T20:00:00+01:00", 65],
  ["Ghana", "2030-06-24T18:00:00+01:00", 35],
  ["Tunisia", "2030-06-27T18:00:00+01:00", 30],
] as const;

export const matches = profiles.map((venue, i) => {
  const [away, kickoff, base] = sampleGames[i];
  return {
    id: i + 5,
    home: "Morocco",
    away,
    kickoff,
    base,
    place: venue.name,
    city: venue.city,
    design: venue.design,
  };
});
export type Seat = [number, number, number, number, number, number, number];
export type Blocks = Record<number, Seat[]>;
export const regions = [
  "West",
  "Southwest",
  "South",
  "Southeast",
  "East",
  "Northeast",
  "North",
  "Northwest",
];
export function section(b: number) {
  const bank = bankFor(b);
  if (bank) return bank.side;
  if (b < 300) return 0;
  if (b < 800) return (Math.floor(b / 100) - 3) * 2;
  return (Math.floor((b - 800) / 30) * 2 + 7) % 8;
}
export function tier(b: number) {
  if (b >= 5000) return Math.floor(b / 100) % 10;
  if (b < 300) return b < 110 ? 2 : b < 200 ? 0 : 1;
  return b < 800
    ? Math.floor((b % 100) / 20)
    : Math.floor(((b - 800) % 30) / 10);
}
export const levels = ["Lower tier", "Club level", "Upper tier"];
export function cost(
  m: number,
  b: number,
  base = Number(matches[m]?.base ?? 0),
) {
  const venue = venueOfBlock(b);
  if (venue) {
    const bank = bankFor(b);
    if (!bank) throw Error("Load the venue layout before quoting this seat.");
    return base + venue.prices[bank.zone];
  }
  const side = section(b) % 4 === 0;
  return (
    base +
    [
      [55, 165, 0],
      [115, 215, 75],
    ][Number(side)][tier(b)]
  );
}
export function code(q: Seat) {
  return q[0] * 1000 + q[1];
}
export type Order = {
  passes?: string;
  booking: string;
  fixture: number;
  block: number;
  seats: number[];
  amount: number;
  created: number;
};
export function rows(ids: number[]) {
  return Array.from(new Set(ids.map((i) => Math.floor(i / 1000))))
    .sort((a, b) => a - b)
    .map((row) => {
      const seats = ids
        .filter((i) => Math.floor(i / 1000) === row)
        .map((i) => i % 1000)
        .sort((a, b) => a - b);
      return (
        "Row " +
        row +
        " · Seat" +
        (seats.length === 1 ? "" : "s") +
        " " +
        seats.join(", ")
      );
    })
    .join("   /   ");
}
