"use client";
import { useEffect, useState, useRef } from "react";
import {
  ArrowUpRight,
  ArrowRight,
  Activity,
  ShieldCheck,
  Headphones,
  Ticket,
  Play,
  Pause,
  FlaskConical,
} from "lucide-react";
import { api, type Session, type Fixture } from "../lib/office";
import { Attendance } from "./admin/suite";
import Brand from "./brand";
import "./matchday.css";
import "./office.css";
import "./simulation.css";

const personas = [
  [
    "admin",
    "Admin",
    "Samir",
    "Run a minute of activity, inspect sales and watch arrivals on the 3D map.",
    ShieldCheck,
    "/simulation",
  ],
  [
    "fan",
    "Fan",
    "Yasmine",
    "Open a three-seat booking, contact support or accept an incoming ticket.",
    Ticket,
    "/?demo=tickets",
  ],
  [
    "support",
    "Support",
    "Inès",
    "Find Yasmine’s extra ticket request, reply and follow the conversation.",
    Headphones,
    "/?demo=support",
  ],
] as const;
const actions = [
  ["sale", "Book & pay"],
  ["scan", "Scan arrivals"],
  ["support", "Open a case"],
  ["reply", "Resolve a case"],
  ["retry", "Decline & retry"],
  ["risk", "Flag payment risk"],
  ["refund", "Partial refund"],
  ["full", "Full refund"],
  ["transfer", "Transfer ticket"],
  ["queue", "Test queue"],
  ["hold", "Hold & watch"],
  ["release", "Release hold"],
  ["expiry", "Expire hold"],
];
const links = [
  ["/admin", "Overview"],
  ["/admin/matchday", "Live attendance"],
  ["/admin/sales", "Sales"],
  ["/admin/payments", "Payments"],
  ["/admin/support", "Support inbox"],
  ["/admin/service", "Support analytics"],
  ["/admin/traffic", "Queues"],
  ["/admin/risk", "Risk review"],
  ["/admin/tournament", "Tournament"],
];
type State = {
  fixture: number;
  remaining: number;
  problem: string;
  events: {
    id: number;
    fixture: number;
    kind: string;
    created: string;
    detail: string;
  }[];
};

function Studio() {
  const [matches, load] = useState<Fixture[]>([]);
  const [state, update] = useState<State>();
  const [id, pick] = useState(8);
  const [busy, work] = useState(false),
    [error, fail] = useState("");
  const revision = useRef(0);
  useEffect(() => {
    let active = true;
    let timer: number;
    let first = true;
    const refresh = async () => {
      const version = revision.current;
      try {
        const [v, m] = await Promise.all([
          api<State>("admin/simulation"),
          first ? api<Fixture[]>("catalog") : undefined,
        ]);
        if (active && version === revision.current) {
          if (m) {
            load(m.filter((x) => x.open));
            pick(v.fixture);
            first = false;
          }
          update(v);
        }
      } catch (e) {
        if (active) fail((e as Error).message);
      } finally {
        if (active) timer = window.setTimeout(refresh, 2500);
      }
    };
    void refresh();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);
  const running = !!state?.remaining;
  const active = running
    ? state.fixture
    : (matches.find((m) => m.id === id)?.id ?? matches[0]?.id);
  async function send(action: string) {
    work(true);
    fail("");
    revision.current++;
    try {
      const v = await api<State>("admin/simulation", {
        action,
        fixture: active,
      });
      update(v);
      pick(v.fixture);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      revision.current++;
      work(false);
    }
  }
  return (
    <>
      <div className="simHeading">
        <h1>Matchday simulator</h1>
        <span className="simBadge">
          <Activity size={16} />
          {running ? state.remaining + " events left" : "Ready"}
        </span>
      </div>
      <div className="simLinks">
        {links.map(([url, name]) => (
          <a
            key={url}
            href={
              url + (name === "Live attendance" ? "?fixture=" + active : "")
            }
          >
            {name}
            <ArrowUpRight size={14} />
          </a>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
      {state?.problem && <p role="alert">{state.problem}</p>}
      {active && (
        <div className="simGrid">
          <div className="simControls">
            <section>
              <h2>Fan activity</h2>
              <label>
                Match
                <select
                  aria-label="Select simulation match"
                  disabled={busy || running}
                  value={active}
                  onChange={(e) => pick(+e.target.value)}
                >
                  {matches.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.cup_no ? "#" + f.cup_no + " · " : ""}
                      {f.home} vs {f.away} · {f.city}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="simGo"
                disabled={busy}
                onClick={() => send(running ? "pause" : "run")}
              >
                {running ? <Pause size={17} /> : <Play size={17} />}{" "}
                {running ? "Stop run" : "Run 20 events"}
              </button>
              <p>
                One event every three seconds. The run continues if you leave
                this page.
              </p>
              <details>
                <summary>Trigger a single event</summary>
                <div className="simButtons">
                  {actions.map(([action, text]) => (
                    <button
                      disabled={busy || running}
                      key={action}
                      onClick={() => send(action)}
                    >
                      {text}
                    </button>
                  ))}
                </div>
                <p>
                  Use Hold &amp; watch before Release hold. Queue tests
                  temporarily use one place on a match with the room switched
                  off.
                </p>
              </details>
            </section>
            <section className="simEvents">
              <h2>Recent activity</h2>
              <ol>
                {state?.events.map((e) => (
                  <li key={e.id}>
                    <div>
                      <b>{e.kind}</b>
                      <time>
                        {matches.find((f) => f.id === e.fixture)?.city} ·{" "}
                        {new Date(e.created).toLocaleTimeString("en-GB")}
                      </time>
                    </div>
                    {e.detail}
                  </li>
                ))}
              </ol>
            </section>
          </div>
          <div className="office simReport">
            <Attendance matches={matches} pinned={active} key={active} />
          </div>
        </div>
      )}
    </>
  );
}

export default function SimulationPage() {
  const [session, set] = useState<Session>(),
    [busy, work] = useState(false),
    [message, fail] = useState("");
  useEffect(() => {
    document.title = "Matchday sandbox · WC 2030 Morocco";
    const load = () =>
      api<Session>("session")
        .then(set)
        .catch((e) => fail(e.message));
    void load();
    window.addEventListener("pageshow", load);
    window.addEventListener("focus", load);
    return () => {
      window.removeEventListener("pageshow", load);
      window.removeEventListener("focus", load);
    };
  }, []);
  const admin = session?.user?.role === "ADMIN";
  async function enter(handle: string, url: string) {
    work(true);
    fail("");
    try {
      const current = await api<Session>("session");
      if (!current.simulation)
        throw Error("Use the separate simulator on port 8090.");
      // Normal password authentication for public, fictional local-only accounts.
      const email = handle + "@example.test";
      if (current.user?.email !== email)
        await api("auth/login", { email, password: "StadiumRehearsal2030" });
      location.assign(url);
    } catch (e) {
      fail((e as Error).message);
      work(false);
    }
  }
  return (
    <main className="simPage">
      <div className="simInner">
        <div className="simTop">
          <a href="/">
            <Brand />
          </a>
          <span className="simBadge">
            <FlaskConical size={16} />
            Local sandbox
          </span>
          {session?.user && (
            <a href="/">
              Open app <ArrowUpRight size={16} />
            </a>
          )}
        </div>
        {message && <p role="alert">{message}</p>}
        {!session && !message && <p>Loading…</p>}
        {session && !session.simulation && (
          <p>Launch the separate simulator with ./run.sh --simulate.</p>
        )}
        {session?.simulation && (
          <>
            {!admin && (
              <div className="simIntro">
                <div>
                  <span>WC 2030 MOROCCO · TEST ENVIRONMENT</span>
                  <h1>Rehearse matchday</h1>
                  <p>
                    Try all three roles in one shared rehearsal. Tickets,
                    transactions and messages stay in this local sandbox.
                  </p>
                </div>
              </div>
            )}
            <div className={"simRoles" + (admin ? " simCompact" : "")}>
              {personas.map(([handle, role, name, hint, Icon, url]) => (
                <button
                  key={handle}
                  onClick={() => enter(handle, url)}
                  disabled={busy}
                  aria-pressed={
                    session.user?.email === handle + "@example.test"
                  }
                >
                  <Icon size={admin ? 17 : 25} />
                  <strong>
                    {role}
                    <span> · {name}</span>
                  </strong>
                  {!admin && (
                    <>
                      <p>{hint}</p>
                      <b>
                        Enter as {role.toLowerCase()} <ArrowRight size={17} />
                      </b>
                    </>
                  )}
                </button>
              ))}
            </div>
            {admin ? (
              <Studio />
            ) : (
              <div className="simTip">
                <strong>Try the refund request</strong>
                <p>
                  Start as Support and reply to “One extra ticket for Tangier”.
                  Return here with Sandbox and choose Fan → Contact support to
                  see your reply.
                </p>
              </div>
            )}
            <footer>
              Local test accounts only · No real payments or outgoing email ·
              Separate from the app on port 8080
            </footer>
          </>
        )}
      </div>
    </main>
  );
}
