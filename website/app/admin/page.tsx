"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChartSpline,
  BookOpen,
  ShieldAlert,
  ArrowLeft,
  CalendarDays,
  Headphones,
  History,
  Landmark,
  LayoutDashboard,
  LogOut,
  ReceiptText,
  ScanLine,
  Armchair,
  Ticket,
  Users,
  ChevronDown,
  Trophy,
  Activity,
  ChartColumn,
  Timer,
  MessagesSquare,
} from "lucide-react";
import {
  api,
  formatFixture,
  type Fixture,
  type Session,
  type Stock,
} from "../../lib/office";
import type { Order } from "../../lib/model";
import Light from "../light";
import Brand from "../brand";
import GoogleButton from "../google";
import { LanguagePicker, LanguageProvider, useLanguage } from "../language";
import { Scanner } from "../matchday";
import { Desk, Field, Inbox, submit, type Run } from "../office";
import { PaymentHistory } from "../payments";
import { LibraryPanel, ForecastPanel, RiskPanel } from "./atlas";
import Management from "./management";
import { TournamentDesk, Sales, Service, Traffic, Attendance } from "./suite";
import "./admin.css";

const pages = {
  overview: { label: "Overview", icon: LayoutDashboard },
  tournament: { label: "Tournament", icon: Trophy },
  sales: { label: "Sales analytics", icon: ChartColumn },
  matchday: { label: "Live attendance", icon: Activity },
  traffic: { label: "Waiting rooms", icon: Timer },
  service: { label: "Support analytics", icon: MessagesSquare },
  intelligence: { label: "Forecasts", icon: ChartSpline },
  knowledge: { label: "Atlas guides", icon: BookOpen },
  risk: { label: "Risk review", icon: ShieldAlert },
  matches: { label: "Matches", icon: CalendarDays },
  stadiums: { label: "Stadiums", icon: Landmark },
  seats: { label: "Seats", icon: Armchair },
  users: { label: "Users", icon: Users },
  audit: { label: "Audit", icon: History },
  bookings: { label: "Bookings", icon: Ticket },
  payments: { label: "Payments", icon: ReceiptText },
  support: { label: "Support inbox", icon: Headphones },
  scanner: { label: "Gate scanner", icon: ScanLine },
};
type Section = keyof typeof pages;
const sections = Object.keys(pages) as Section[];
const href = (section: Section) =>
  section === "overview" ? "/admin" : "/admin/" + section;

export default function AdminPage() {
  const [section, select] = useState<Section>();
  useEffect(() => {
    const slug = location.pathname.split("/")[2] || "overview";
    select(sections.find((key) => key === slug) ?? "overview");
  }, []);
  if (!section) return null;
  return (
    <LanguageProvider title={pages[section].label}>
      <Workspace section={section} />
    </LanguageProvider>
  );
}

function Menu({ section }: { section: Section }) {
  const { tr } = useLanguage();
  const [alerts, setAlerts] = useState(0);
  useEffect(() => {
    let active = true;
    const update = () =>
      api<unknown[]>("admin/risk")
        .then((r) => {
          if (active) setAlerts(r.length);
        })
        .catch(() => {});
    void update();
    const timer = setInterval(update, 30000);
    window.addEventListener("atlasReviewed", update);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("atlasReviewed", update);
    };
  }, []);
  return (
    <>
      <nav className="adminMenu" aria-label={tr("Administration")}>
        {sections.map((key) => {
          const { label, icon: Icon } = pages[key];
          return (
            <a
              key={key}
              href={href(key)}
              aria-current={section === key ? "page" : undefined}
            >
              <Icon size={18} aria-hidden="true" />
              {tr(label)}
              {key === "risk" && alerts > 0 && (
                <strong className="riskCount">{alerts}</strong>
              )}
            </a>
          );
        })}
      </nav>
      <div className="adminPicker">
        <select
          aria-label={tr("Administration")}
          value={href(section)}
          onChange={(event) => location.assign(event.target.value)}
        >
          {sections.map((key) => (
            <option value={href(key)} key={key}>
              {tr(pages[key].label)}
              {key === "risk" && alerts ? " (" + alerts + ")" : ""}
            </option>
          ))}
        </select>
        <ChevronDown size={18} aria-hidden="true" />
      </div>
    </>
  );
}

function SignIn({
  session,
  run,
  sync,
}: {
  session: Session;
  run: Run;
  sync: () => Promise<void>;
}) {
  const { tr } = useLanguage();
  return (
    <>
      {session.googleClientId && (
        <GoogleButton
          clientId={session.googleClientId}
          link={false}
          submit={(credential) =>
            run(async () => {
              await api("auth/google", { credential, link: false });
              await sync();
            })
          }
        />
      )}
      <form
        onSubmit={submit((values) =>
          run(async () => {
            await api("auth/login", values);
            await sync();
          }),
        )}
      >
        <Field
          label={tr("Email")}
          name="email"
          type="email"
          autoComplete="email"
        />
        <Field
          label={tr("Password")}
          name="password"
          type="password"
          autoComplete="current-password"
        />
        <button className="primary">{tr("Sign in")}</button>
      </form>
    </>
  );
}

function Workspace({ section }: { section: Section }) {
  const { tr } = useLanguage();
  const [session, setSession] = useState<Session>();
  const [matches, setMatches] = useState<Fixture[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [error, fail] = useState("");
  const [busy, setBusy] = useState(false);
  const revision = useRef(0);
  const user = session?.user;
  const admin = user?.role === "ADMIN";

  const sync = useCallback(async () => {
    const request = ++revision.current;
    const info = await api<Session>("session");
    if (request !== revision.current) return;
    if (info.user?.role !== "ADMIN") {
      setSession(info);
      setMatches([]);
      setOrders([]);
      return;
    }
    const list = await api<Fixture[]>("catalog");
    const stock =
      section === "support" && list.length
        ? await api<Stock>("stock?fixture=" + list[0].id)
        : undefined;
    if (request !== revision.current) return;
    setMatches(list.map(formatFixture));
    setOrders(
      stock?.tickets.map((t) =>
        t.codes ? { ...t, seats: JSON.parse(t.codes) } : t,
      ) ?? [],
    );
    setSession(info);
  }, [section]);

  useEffect(() => {
    const update = () => void sync().catch((e) => fail(e.message));
    const restore = (e: PageTransitionEvent) => {
      if (e.persisted) location.reload();
    };
    update();
    window.addEventListener("focus", update);
    window.addEventListener("pageshow", restore);
    return () => {
      ++revision.current;
      window.removeEventListener("focus", update);
      window.removeEventListener("pageshow", restore);
    };
  }, [sync]);

  const run: Run = async (action) => {
    if (busy) return;
    setBusy(true);
    fail("");
    try {
      await action();
    } catch (e) {
      fail((e as Error).message);
      if (admin) await sync().catch(() => {});
    } finally {
      setBusy(false);
    }
  };
  const signOut = () =>
    run(async () => {
      await api("auth/logout", {});
      location.replace("/");
    });

  return (
    <div className="adminPage">
      <div className="adminTop">
        <a href="/" aria-label={tr("WC 2030 MOROCCO home")}>
          <Brand />
        </a>
        <div className="adminActions">
          {session?.simulation && <a className="simulationLink" href="/simulation">Sandbox</a>}
          <a
            className="adminReturn"
            href="/"
            aria-label={tr("Back to matches")}
          >
            <ArrowLeft size={17} /> <span>{tr("Back to matches")}</span>
          </a>
          <Light />
          <LanguagePicker />
          {user && (
            <button
              onClick={signOut}
              disabled={busy}
              aria-label={tr("Sign out")}
              className="glass"
            >
              <LogOut size={17} /> <span>{tr("Sign out")}</span>
            </button>
          )}
        </div>
      </div>
      <main className={admin ? "adminLayout" : "adminAccess"}>
        {admin && <Menu section={section} />}
        <section className="office adminShell" aria-labelledby="admin-heading">
          <div className="adminHeading">
            <span>{tr("Administration")}</span>
            <h1 id="admin-heading">
              {tr(
                admin
                  ? pages[section].label
                  : user
                    ? "Admin dashboard"
                    : "Sign in",
              )}
            </h1>
          </div>
          {error && <p role="alert">{tr(error)}</p>}
          <fieldset
            className="officeBody"
            disabled={busy}
            key={user?.id ?? "guest"}
          >
            {!session ? (
              error ? (
                <button onClick={() => run(sync)}>{tr("Refresh")}</button>
              ) : (
                <p>{tr("Please wait…")}</p>
              )
            ) : !session.spring ? (
              <p>{tr("Ticket office unavailable. Try again shortly.")}</p>
            ) : !user ? (
              <SignIn {...{ session, run, sync }} />
            ) : !admin ? (
              <p role="alert">
                {tr("This page requires an administrator account.")}
              </p>
            ) : section === "tournament" ? (
              <TournamentDesk run={run} />
            ) : section === "sales" ? (
              <Sales matches={matches} />
            ) : section === "matchday" ? (
              <Attendance matches={matches} />
            ) : section === "traffic" ? (
              <Traffic matches={matches} run={run} sync={sync} />
            ) : section === "service" ? (
              <Service />
            ) : section === "intelligence" ? (
              <ForecastPanel run={run} />
            ) : section === "knowledge" ? (
              <LibraryPanel run={run} />
            ) : section === "risk" ? (
              <RiskPanel run={run} />
            ) : section === "support" ? (
              <Inbox {...{ orders, matches, user, run }} />
            ) : section === "bookings" ? (
              <Desk {...{ matches, run, sync }} />
            ) : section === "payments" ? (
              <PaymentHistory admin run={run} />
            ) : section === "scanner" ? (
              <Scanner {...{ matches, run }} />
            ) : (
              <Management {...{ section, user, matches, run, sync }} />
            )}
          </fieldset>
        </section>
      </main>
    </div>
  );
}
