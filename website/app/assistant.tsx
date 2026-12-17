"use client";
import { useEffect, useRef, useState } from "react";
import {
  Bot,
  ArrowUp,
  ArrowUpRight,
  X,
  RotateCcw,
  Sparkles,
  Columns2,
  Ticket,
  Headphones,
  Trophy,
} from "lucide-react";
import { useLanguage } from "./language";
import {
  api,
  applyRules,
  type Fixture,
  type Stock,
  type User,
} from "../lib/office";
import { gateCode, loadLayout } from "../lib/designs";
import { recommend, type Result } from "../lib/finder";
import { rows } from "../lib/model";
import {
  empty,
  parse,
  rankMatches,
  personalize,
  type Memory,
  type Language,
} from "../lib/atlas";
import "./assistant.css";

type Source = {
  topic: string;
  title: string;
  part: number;
  id: number;
  text: string;
};
type Answer = { action: string; source?: Source };
type Mine = {
  fixture: number;
  status: string;
  block: number;
  price: number;
  seats: string;
};
type Turn = {
  query: string;
  response: string;
  source?: Source;
  action?: string;
  fixture?: number;
  results?: Result[];
  matches?: ReturnType<typeof rankMatches>;
  private?: boolean;
  explain?: string;
};
type Props = {
  matches: Fixture[];
  current: Fixture;
  user?: User;
  preview: (f: Fixture, result: Result, checkout: boolean) => Promise<void>;
  account: (support: boolean) => void;
};
export default function Assistant({
  matches,
  current,
  user,
  preview,
  account,
}: Props) {
  const { lang: appLang } = useLanguage();
  const [lang, language] = useState<Language>(appLang);
  const { tr, teams, day } = useLanguage(lang === "ary" ? "ar" : lang);
  const key = "atlas.1." + (user?.id || "guest");
  const [memory, remember] = useState<Memory>(empty);
  const [turns, history] = useState<Turn[]>([]);
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmation, confirm] = useState<{ f: Fixture; r: Result }>();
  const abort = useRef<AbortController | null>(null);
  useEffect(() => {
    language(
      (sessionStorage.getItem("atlas.lang." + appLang) as Language) || appLang,
    );
  }, [appLang]);
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) || "{}");
      remember(saved.memory || empty);
      history(saved.turns || []);
    } catch {
      sessionStorage.removeItem(key);
    }
    return () => abort.current?.abort();
  }, [key]);
  useEffect(() => {
    if (log.current) {
      const box = log.current;
      box.scrollTop =
        confirmation || busy
          ? box.scrollHeight
          : Math.max(
              0,
              (box.lastElementChild as HTMLElement)?.offsetTop - 12 || 0,
            );
    }
  }, [turns, busy, confirmation, error]);
  const l = (en: string, fr: string, ar: string, ary: string) =>
    ({ en, fr, ar, ary })[lang];
  const find = (id?: number) => matches.find((f) => f.id === id);
  const title = l(
    "What can I help you find?",
    "Que recherchez-vous ?",
    "كيف أساعدك؟",
    "على اش كتقلب؟",
  );
  const askSeats = l(
    "Two seats under €100",
    "Deux places à moins de 100 €",
    "مقعدين بأقل من 100 يورو",
    "جوج بلايص بقل من 100 اورو",
  );
  const askMatch = l(
    "Recommend a match",
    "Quels matchs ?",
    "عرض المباريات",
    "وريني الماتشات",
  );
  const askWallet = l("My tickets", "Mes billets", "تذاكري", "تيكيات ديالي");
  const askHelp = l(
    "Contact support",
    "Contacter un agent",
    "أريد موظف الدعم",
    "بغيت نهضر مع موظف",
  );
  const askPred = l(
    "Match predictions",
    "Pronostics",
    "توقعات المباريات",
    "توقعات الماتشات",
  );
  const menu = [askSeats, askMatch, askWallet, askHelp, askPred];
  const save = (m: Memory, next: Turn[]) => {
    remember(m);
    history(next);
    sessionStorage.setItem(
      key,
      JSON.stringify({ memory: m, turns: next.filter((t) => !t.private) }),
    );
  };
  async function ask(raw: string) {
    const query = raw.trim();
    if (!query || busy) return;
    confirm(undefined);
    setBusy(true);
    setError("");
    if (input.current) input.current.value = "";
    const controller = (abort.current = new AbortController());
    try {
      const parsed = parse(query, matches, memory);
      const response = parsed.action
        ? ({ action: parsed.action } as Answer)
        : await api<Answer>("atlas/ask", { text: query, lang });
      const t: Turn = { query, response: "", action: response.action };
      let state = { ...memory };
      if (response.action === "answer" && response.source) {
        t.response = response.source.text;
        t.source = response.source;
        if (["refund", "account", "payment"].includes(t.source.topic))
          t.action = "human";
      } else if (response.action === "seats") {
        const f = find(parsed.fixture) ?? current;
        if (parsed.prefs.count < 1 || parsed.prefs.count > 6) {
          t.response = l(
            "Choose one to six seats.",
            "Choisissez une à six places.",
            "اختر من مقعد إلى ستة.",
            "اختار بين بلاصة وستة.",
          );
        } else {
          const [stock, layout] = await Promise.all([
            api<Stock>("stock?fixture=" + f.id),
            loadLayout(f.design, controller.signal),
          ]);
          const live = stock.match ?? f;
          const results = live.open
            ? recommend(
                applyRules(layout, stock.overrides || []),
                new Set(stock.sold),
                live.base,
                parsed.prefs,
              )
            : [];
          t.fixture = f.id;
          t.results = personalize(results, memory, parsed.prefs).slice(0, 3);
          t.response =
            teams(f) +
            " · " +
            day(f) +
            "\n" +
            (!live.open
              ? l("Sales closed", "Ventes fermées", "البيع مغلق", "البيع مسدود")
              : results.length
                ? l(
                    "Live options, total for ",
                    "Options en direct, total pour ",
                    "خيارات متاحة، المجموع لـ ",
                    "بلايص متاحة، المجموع ل ",
                  ) + parsed.prefs.count
                : l(
                    "No seats meet those limits. Try fewer seats or a higher budget.",
                    "Aucun résultat. Essayez moins de places ou un budget supérieur.",
                    "لا توجد مقاعد مطابقة. جرب ميزانية أعلى.",
                    "ما كايناش بلايص، جرب تزّيد فالثمن.",
                  ));
          t.explain = l(
            "View score · 38% central angle, 30% elevation, 32% proximity.",
            "Vue · 38% angle central, 30% hauteur, 32% proximité.",
            "الرؤية · 38٪ الزاوية، 30٪ الارتفاع، 32٪ القرب.",
            "الشوفة · 38٪ الزاوية، 30٪ العلو، 32٪ القرب.",
          );
          if (memory.views?.length && parsed.prefs.sort === "view")
            t.explain +=
              " " +
              l(
                "Ranking blends 80% view with 20% similarity to your previews.",
                "Classement selon la vue (80 %) et vos aperçus (20 %).",
                "الترتيب حسب الرؤية 80٪ والتشابه مع المعاينات 20٪.",
                "الترتيب 80٪ للشوفة و20٪ بحال البلايص اللي شفتي.",
              );
          state = {
            ...memory,
            fixture: f.id,
            prefs: parsed.prefs,
            favorites: {
              ...memory.favorites,
              [f.id]: (memory.favorites[f.id] || 0) + 1,
            },
          };
        }
      } else if (
        response.action === "matches" ||
        response.action === "unlisted"
      ) {
        state = { ...memory, prefs: parsed.prefs };
        t.matches = rankMatches(matches, state);
        t.response = t.matches.length
          ? l(
              "Open matches ranked by budget and your recent searches.",
              "Matchs ouverts selon le budget et vos recherches.",
              "مباريات حسب الميزانية والبحث السابق.",
              "الماتشات على حساب الميزانية والبحث ديالك.",
            )
          : l(
              "No match in budget.",
              "Aucun match dans ce budget.",
              "لا توجد مباراة بهذا السعر.",
              "ما كاينش ماتش بهاد الثمن.",
            );
        if (response.action === "unlisted")
          t.response =
            l(
              "No matching fixture. ",
              "Aucun match correspondant. ",
              "لا توجد مباراة مطابقة. ",
              "ما كاينش هاد الماتش. ",
            ) + t.response;
        t.explain = l(
          "45 points for open sales, up to 30 for recent interest and 25 for price.",
          "45 points pour la vente ouverte, jusqu’à 30 pour les recherches et 25 pour le prix.",
          "45 نقطة للبيع، 30 للاهتمام و25 للسعر.",
          "45 للبيع، 30 للاهتمام و25 للثمن.",
        );
      } else if (response.action === "wallet") {
        t.private = true;
        const mine = user ? await api<Mine[]>("atlas/mine") : [];
        t.response = !user
          ? l(
              "Sign in to see your reservations.",
              "Connectez-vous pour vos réservations.",
              "سجل الدخول لعرض الحجوزات.",
              "دخل لحسابك باش تشوف الحجوزات.",
            )
          : mine
              .map(
                (o) =>
                  teams(find(o.fixture)) +
                  " · " +
                  tr(o.status) +
                  "\n" +
                  o.block +
                  " · " +
                  tr(rows(o.seats.slice(1, -1).split(",").map(Number))) +
                  " · €" +
                  o.price * o.seats.split(",").length,
              )
              .join("\n\n") ||
            l(
              "No current tickets or holds.",
              "Aucune réservation.",
              "لا توجد حجوزات حالية.",
              "ما عندك حتى حجز.",
            );
      } else if (response.action === "human") {
        t.response = user
          ? l(
              "Open a request for a support agent. You choose what to send.",
              "Ouvrez une demande avec votre message.",
              "افتح طلبا وأرسل رسالتك لفريق الدعم.",
              "حل طلب وصيفط المساج ديالك للدعم.",
            )
          : l(
              "Sign in to contact support.",
              "Connectez-vous pour écrire au support.",
              "سجل الدخول للتواصل مع الدعم.",
              "دخل لحسابك باش تهضر مع الدعم.",
            );
      } else if (response.action === "predict") {
        t.response = l(
          "Explore the independent tournament simulation.",
          "Explorez la simulation indépendante.",
          "استكشف المحاكاة المستقلة.",
          "شوف المحاكاة ديال البطولة.",
        );
      } else if (response.action === "hello") {
        t.response = title;
      } else {
        t.response = l(
          "I couldn’t verify that in the guides. Ask about tickets, seats or your booking.",
          "Aucune source fiable. Essayez une question sur les billets ou les places.",
          "لم أجد مصدرا موثوقا. اسأل عن المقاعد أو الحجز.",
          "ما لقيتش جواب مؤكد. سولني على التذاكر والحجز.",
        );
        t.action = "human";
      }
      if (!controller.signal.aborted) save(state, [...turns, t].slice(-20));
    } catch (err) {
      if (!controller.signal.aborted) setError((err as Error).message);
    } finally {
      setBusy(false);
      input.current?.focus();
    }
  }
  async function go(f: Fixture, r: Result, checkout = false) {
    setError("");
    setBusy(true);
    try {
      await preview(f, r, checkout);
      const { price, metres, score } = r;
      save(
        {
          ...memory,
          views: [...(memory.views || []), { price, metres, score }].slice(-8),
        },
        turns,
      );
      dialog.current?.close();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
      confirm(undefined);
    }
  }
  function close() {
    dialog.current?.close();
    confirm(undefined);
  }
  return (
    <>
      <button
        type="button"
        className="askAtlas"
        aria-label="Atlas AI"
        onClick={() => {
          dialog.current?.showModal();
          input.current?.focus();
        }}
        aria-haspopup="dialog"
      >
        <svg viewBox="0 0 32 32" fill="currentColor" aria-hidden="true">
          <path
            fillRule="evenodd"
            d="M16 2.5C8.3 2.5 2 8.2 2 15.4c0 3.1 1.2 5.9 3.2 8.1L3.8 29a.8.8 0 0 0 1.1.95l6.3-2.5c1.5.54 3.1.83 4.8.83 7.7 0 14-5.7 14-12.88S23.7 2.5 16 2.5ZM15.75 7.2c-1.5 5.54-2.5 6.6-7.8 8.05 5.3 1.45 6.3 2.51 7.8 8.05 1.5-5.54 2.5-6.6 7.8-8.05-5.3-1.45-6.3-2.51-7.8-8.05Z"
          />
        </svg>
      </button>
      <dialog
        ref={dialog}
        className="atlasChat"
        dir={lang === "ar" || lang === "ary" ? "rtl" : "ltr"}
        aria-label="Atlas AI"
        onKeyDown={(e) => e.stopPropagation()}
        onCancel={() => confirm(undefined)}
      >
        <div className="chatHead">
          <Bot />
          <strong>Atlas AI</strong>
          <select
            value={lang}
            aria-label="Atlas language"
            onChange={(e) => {
              language(e.target.value as Language);
              sessionStorage.setItem("atlas.lang." + appLang, e.target.value);
            }}
          >
            <option value="en">EN</option>
            <option value="fr">FR</option>
            <option value="ar">العربية</option>
            <option value="ary">الدارجة</option>
          </select>
          <button
            disabled={busy}
            title={l("Clear history", "Effacer", "مسح", "مسح")}
            onClick={() => {
              save(empty, []);
              confirm(undefined);
              setError("");
            }}
          >
            <RotateCcw />
          </button>
          <button onClick={close} aria-label={tr("Close")}>
            <X />
          </button>
        </div>
        <div ref={log} className="chatLog" aria-live="polite">
          {!turns.length && (
            <div className="chatIntro">
              <Sparkles />
              <h2>{title}</h2>
              <p>
                {teams(current)} · {tr(current.city)}
              </p>
              <small>
                {l(
                  "Try “Two seats near the pitch for Tunisia under €90 each.”",
                  "Essayez « Deux places près du terrain contre la Tunisie à moins de 90 € chacune ».",
                  "جرب «مقعدين قريبين لمباراة تونس بأقل من 90 يورو للفرد»",
                  "جرب «جوج بلايص قراب ضد تونس ب 90 اورو للواحد»",
                )}
              </small>
            </div>
          )}
          {turns.map((t, i) => (
            <div className="turn" key={i}>
              <p className="query" dir="auto">
                {t.query}
              </p>
              <p dir="auto">{t.response}</p>
              {t.source && (
                <small>
                  ↳ {t.source.title} · #{t.source.id} / §{t.source.part}
                </small>
              )}
              {t.matches?.map((item) => {
                const f = find(item.id);
                return (
                  f && (
                    <button
                      className="chatMatch"
                      disabled={busy}
                      key={item.id}
                      onClick={() => ask(f.away)}
                    >
                      <span>
                        {teams(f)}
                        <small>
                          {item.preferred ? "★ " : ""}
                          {item.score}/100 · {tr(f.city)} · {day(f)}
                        </small>
                      </span>
                      €{f.base}+ <ArrowUpRight />
                    </button>
                  )
                );
              })}
              {t.results?.map((r) => {
                const f = find(t.fixture);
                return (
                  f && (
                    <article key={r.block}>
                      <b>{tr(rows(r.seats))}</b>
                      <strong>€{r.price * r.seats.length}</strong>
                      <small>
                        {r.block} · {gateCode(r.block)} · {Math.ceil(r.metres)}{" "}
                        m · {Math.round(r.score)}/100
                      </small>
                      <div>
                        <button disabled={busy} onClick={() => go(f, r)}>
                          <Columns2 />
                          {l("View in 3D", "Vue 3D", "عرض 3D", "شوف 3D")}
                        </button>
                        <button
                          disabled={busy}
                          onClick={() => confirm({ f, r })}
                        >
                          <Ticket />
                          {l("Book", "Réserver", "احجز", "حجز")}
                        </button>
                      </div>
                    </article>
                  )
                );
              })}
              {!!(t.results?.length || t.matches?.length) && (
                <small>{t.explain}</small>
              )}
              {["human", "wallet"].includes(t.action || "") && (
                <button
                  className="chatMatch"
                  onClick={() => {
                    close();
                    account(t.action === "human");
                  }}
                >
                  <Headphones />
                  {t.action === "human" ? askHelp : askWallet}
                  <ArrowUpRight />
                </button>
              )}
              {t.action === "predict" && (
                <a className="chatMatch" href="/groups#predictions">
                  <Trophy />
                  {askPred}
                  <ArrowUpRight />
                </a>
              )}
            </div>
          ))}
          {busy && <p>Atlas ···</p>}
          {confirmation && (
            <article>
              <b>{teams(confirmation.f)}</b>
              <small>
                {tr(rows(confirmation.r.seats))} · {confirmation.r.block} · €
                {confirmation.r.seats.length * confirmation.r.price}
              </small>
              <div>
                <button disabled={busy} onClick={() => confirm(undefined)}>
                  {tr("Cancel")}
                </button>
                <button
                  disabled={busy}
                  onClick={() => go(confirmation.f, confirmation.r, true)}
                >
                  {user
                    ? l(
                        "Confirm & review checkout",
                        "Confirmer et vérifier",
                        "تأكيد ومراجعة الدفع",
                        "أكد وشوف الخلاص",
                      )
                    : tr("Sign in")}
                </button>
              </div>
            </article>
          )}
          {error && <p role="alert">{tr(error)}</p>}
        </div>
        <div className="chatMenu">
          {menu.map((s) => (
            <button key={s} disabled={busy} onClick={() => ask(s)}>
              {s}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void ask(input.current?.value || "");
          }}
        >
          <input
            ref={input}
            maxLength={500}
            dir="auto"
            aria-label="Message Atlas"
            placeholder={l(
              "Ask Atlas…",
              "Demandez à Atlas…",
              "اسأل أطلس…",
              "سول أطلس…",
            )}
          />
          <button aria-label={tr("Send")} disabled={busy}>
            <ArrowUp />
          </button>
        </form>
      </dialog>
    </>
  );
}
