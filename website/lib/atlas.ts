import groups from "./groups.json";
import { defaults, type Preferences, type Result } from "./finder";
import type { Fixture } from "./office";

export type Language = "en" | "fr" | "ar" | "ary";
export type Memory = {
  fixture?: number;
  prefs: Preferences;
  favorites: Record<number, number>;
  views?: Pick<Result, "price" | "metres" | "score">[];
};
export const empty: Memory = { prefs: defaults, favorites: {} };
export function normalize(text: string) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[أإآ]/g, "ا")
    .replace(/ـ/g, "");
}

const synonyms: Record<string, string> = {
  senegal: "السنغال",
  portugal: "البرتغال برتغال",
  egypt: "egypte misr مصر",
  tunisia: "tunisie tounes تونس",
  germany: "allemagne almania المانيا",
  ghana: "غانا",
  fes: "فاس",
  casablanca: "casa كازا",
  benslimane: "بن سليمان casablanca casa كازا",
  tangier: "tanger طنجة طنجه",
  rabat: "الرباط",
  marrakech: "marrakesh مراكش",
  agadir: "اكادير اغادير",
};
const numbers = [
  ["one", "une", "un", "واحد", "وحدة"],
  ["two", "deux", "جوج", "زوج", "مقعدين", "تذكرتين"],
  ["three", "trois", "ثلاثة", "ثلاث", "تلاتة"],
  ["four", "quatre", "اربعة", "اربع"],
  ["five", "cinq", "خمسة", "خمس"],
  ["six", "ستة", "ست"],
];
function contains(text: string, value: string) {
  return (" " + text.replace(/[^\p{L}\p{N}]+/gu, " ") + " ").includes(
    " " + value + " ",
  );
}

export function parse(text: string, matches: Fixture[], memory: Memory) {
  const q = normalize(text);
  const mentions = (label: string) => {
    const name = normalize(label);
    return (
      contains(q, name) ||
      (synonyms[name] || "")
        .split(" ")
        .some((word) => !!word && contains(q, word))
    );
  };
  // Keep the featured fixture as the tie-breaker for a single named team.
  // An exact tournament pairing takes priority over either team on its own.
  const available = matches.filter((f) => f.open);
  const named =
    available.find((f) => mentions(f.home) && mentions(f.away)) ??
    available.find(
      (f) => mentions(f.away) || (f.home !== "Morocco" && mentions(f.home)),
    ) ??
    available.find((f) => mentions(f.city) || mentions(f.place));
  const requestedOther =
    !named &&
    (groups.flat().some((t) => t !== "Morocco" && contains(q, normalize(t))) ||
      /bresil|espagne|argentine|japon|البرازيل|اسبانيا|فرنسا|الارجنتين|اليابان/.test(
        q,
      ));
  const prefs = { ...memory.prefs };
  const range = q.match(/(\d{1,3})\s*(?:m\b|metres?|meters?|متر)/);
  const withoutDistance = q.replace(range?.[0] || "", "");
  const price =
    withoutDistance.match(/(\d{1,5})\s*(?:€|euros?|eur|اورو|يورو)/) ??
    withoutDistance.match(
      /(?:under|below|budget|maximum|max|moins de|jusqu.a|اقل من|حتى|باقل من|€)\s*(\d{1,5})/,
    );
  const count = q
    .replace(price?.[0] || "", "")
    .replace(range?.[0] || "", "")
    .match(/(?:^|\s)(\d{1,2})(?=\s|$)/);
  const word =
    numbers.findIndex((words) => words.some((w) => contains(q, w))) + 1;
  const companion = /companion|accompagn|مرافق/.test(q);
  const seats =
    (count ? Number(count[1]) : word) +
    (companion && /wheelchair|fauteuil|كرسي متحرك/.test(q) ? 1 : 0);
  if (seats || count) prefs.count = seats;
  if (price) prefs.budget = String(+price[1]);
  if (range) prefs.distance = String(+range[1]);
  if (/no budget|any price|sans limite|بدون حد/.test(q)) prefs.budget = "";
  if (/any distance|sans limite|بدون حد/.test(q)) prefs.distance = "";
  if (/wheelchair|fauteuil|كرسي متحرك|كراسي متحركة/.test(q))
    prefs.access = "bay";
  else if (
    /step.free|accessible|sans marche|sans escalier|بلا درج|دون درج|ولوج/.test(
      q,
    )
  )
    prefs.access = "level";
  else if (/standard|regular|ordinaire|عادي/.test(q)) prefs.access = "standard";
  if (/cheap|lowest|budget|moins cher|econom|رخي|ارخص|ثمن/.test(q))
    prefs.sort = "price";
  else if (/near|close|front|pres du|proche|قريب/.test(q)) prefs.sort = "near";
  else if (/best|angle|view|vue|منظر|رؤية/.test(q)) prefs.sort = "view";
  const fixture = named?.id ?? memory.fixture;
  const help =
    /refund|cancel|weather|meteo|restaurants?|flights?|where is|how (do|can|to|long)|why |transfer|verif|expir|declin|problem|rembours|comment |annul|erreur|استرج|الغي|نرجع|زايدة|كيفاش|كيف |تحويل|مشكل/.test(
      q,
    );
  const action =
    /^(hi|hello|hey|bonjour|salut|salam|سلام|مرحبا|السلام عليكم)[!.؟ ]*$/.test(
      q,
    )
      ? "hello"
      : /my (tickets|reservations|bookings)|mes (billets|reservations)|تذاكري|حجوزاتي|تيكيات ديالي/.test(
            q,
          ) && !help
        ? "wallet"
        : /contact support|human|customer service|agent|service client|موظف|نهضر مع/.test(
              q,
            )
          ? "human"
          : /predict|pronostic|win the cup|توقع|يربح الكاس/.test(q)
            ? "predict"
            : help
              ? undefined
              : requestedOther
                ? "unlisted"
                : /(?:recommend|available|show|all|which|list|upcoming|quels|les) (?:me )?(?:a |des )?(?:match|game|fixture)|programme|المباريات|الماتشات/.test(
                      q,
                    ) && !named
                  ? "matches"
                  : named ||
                      seats ||
                      price ||
                      range ||
                      /seat|ticket|book|adjacent|together|wheelchair|cheap|closer|best view|any price|no budget|any distance|billet|place|reserver|fauteuil|moins cher|proche|sans limite|بلاص|تذكر|تذاكر|مقعد|تيكي|حجز|حد بعض/.test(
                        q,
                      )
                    ? "seats"
                    : undefined;
  return { action, named, fixture, prefs, help };
}

// Nearest previously previewed seat in price, pitch distance and viewing angle.
// Explicit price or proximity requests always keep the finder's ordering.
export function personalize(
  results: Result[],
  memory: Memory,
  prefs: Preferences,
) {
  const history = memory.views ?? [];
  if (!history.length || prefs.sort !== "view") return results;
  const fit = (r: Result) => {
    const distance = Math.min(
      ...history.map((h) =>
        Math.hypot(
          (h.metres - r.metres) / 40,
          (h.price - r.price) / 80,
          (h.score - r.score) / 25,
        ),
      ),
    );
    return 0.8 * r.score + 20 * Math.exp(-distance);
  };
  return [...results].sort((a, b) => fit(b) - fit(a));
}
export function rankMatches(matches: Fixture[], memory: Memory) {
  const max = Math.max(1, ...Object.values(memory.favorites));
  return matches
    .filter(
      (f) =>
        f.open &&
        (!memory.prefs.budget || f.base <= Number(memory.prefs.budget)),
    )
    .map((f) => {
      const interest = (memory.favorites[f.id] || 0) / max;
      const value = 1 - f.base / Math.max(...matches.map((m) => m.base), 1);
      const score = Math.round(45 + interest * 30 + value * 25);
      return { id: f.id, score, preferred: interest > 0 };
    })
    .sort((a, b) => b.score - a.score || a.id - b.id);
}
