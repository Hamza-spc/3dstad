"use client";
import { refName, zone } from "../lib/cup";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import dictionary from "../lib/translations.json";
import type { Fixture } from "../lib/office";

type Language = "en" | "fr" | "ar";
const locales = { en: "en-GB", fr: "fr-FR", ar: "ar-MA" };
const Context = createContext<{
  lang: Language;
  change: (lang: Language) => void;
}>({ lang: "en", change: () => {} });
export function LanguageProvider({
  children,
  title = "Stadium tickets",
}: {
  children: ReactNode;
  title?: string;
}) {
  const [lang, set] = useState<Language>("en");
  useEffect(() => {
    const stored = localStorage.getItem("wc2030.language");
    if (stored === "ar" || stored === "fr") set(stored);
  }, []);
  useEffect(() => {
    if (document.documentElement) {
      document.documentElement.lang = lang;
      document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
      const translated = words[title];
      document.title =
        "WC 2030 MOROCCO · " +
        (lang === "en"
          ? title
          : (translated?.[lang === "fr" ? 0 : 1] ?? title));
    }
  }, [lang, title]);
  return (
    <Context.Provider
      value={{
        lang,
        change: (l) => {
          localStorage.setItem("wc2030.language", l);
          set(l);
        },
      }}
    >
      {children}
    </Context.Provider>
  );
}

const words: Record<string, string[]> = dictionary;
export function useLanguage(override?: Language) {
  const { lang: current, change } = useContext(Context);
  const lang = override ?? current;
  const locale = locales[lang];
  function word(s: string) {
    return lang === "en" || !Object.hasOwn(words, s)
      ? s
      : words[s][lang === "fr" ? 0 : 1];
  }
  function tr(s: string): string {
    if (!s || lang === "en") return s;
    if (Object.hasOwn(words, s.trim()))
      return s.replace(s.trim(), word(s.trim()));
    if (/^(Row |Gate |Seat |Section |Turn )/.test(s))
      return s.replace(/Turn left|Turn right|Row|Seats?|Section|Gate/g, word);
    return s;
  }
  function day(f: Fixture) {
    if (!f || lang === "en") return f?.day;
    const value = new Date(f.kickoff || f.day + ", " + f.year);
    return Number.isNaN(value.getTime())
      ? f.day
      : value.toLocaleDateString(locale, {
          timeZone: f.cup_no ? zone : undefined,
          weekday: "short",
          day: "numeric",
          month: "short",
        });
  }
  function teams(f?: Fixture) {
    return f ? refName(f.home, tr) + " " + tr("vs") + " " + refName(f.away, tr) : "";
  }
  return { lang, locale, change, tr, day, teams };
}
export function LanguagePicker() {
  const { lang, change } = useLanguage();
  return (
    <select
      className="language glass"
      dir="ltr"
      aria-label="Language / Langue / اللغة"
      value={lang}
      onChange={(e) => change(e.target.value as Language)}
    >
      <option value="en">EN</option>
      <option value="fr">FR</option>
      <option value="ar">عربي</option>
    </select>
  );
}
