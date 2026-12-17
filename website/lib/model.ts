export const matches = [
  {
    home: "Morocco",
    away: "Brazil",
    day: "Sat, Jan 16",
    time: "20:45",
    place: "Allianz Arena",
    city: "Munich",
    base: 65,
  },
  {
    home: "Morocco",
    away: "France",
    day: "Sun, Jan 24",
    time: "17:30",
    place: "Etihad Stadium",
    city: "Manchester",
    base: 70,
  },
  {
    home: "Morocco",
    away: "Spain",
    day: "Sat, Feb 6",
    time: "18:30",
    place: "Emirates Stadium",
    city: "London",
    base: 80,
  },
  {
    home: "Morocco",
    away: "Argentina",
    day: "Wed, Feb 17",
    time: "21:00",
    place: "Allianz Arena",
    city: "Munich",
    base: 95,
  },
  {
    home: "Morocco",
    away: "Japan",
    day: "Sun, Feb 28",
    time: "21:00",
    place: "Bernabéu",
    city: "Madrid",
    base: 110,
  },
] as const;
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
  if (b < 300) return 0;
  if (b < 800) return (Math.floor(b / 100) - 3) * 2;
  return (Math.floor((b - 800) / 30) * 2 + 7) % 8;
}
export function tier(b: number) {
  if (b < 300) return b < 110 ? 2 : b < 200 ? 0 : 1;
  return b < 800
    ? Math.floor((b % 100) / 20)
    : Math.floor(((b - 800) % 30) / 10);
}
export const levels = ["Lower tier", "Club level", "Upper tier"];
export function cost(m: number, b: number, base = Number(matches[m].base)) {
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
