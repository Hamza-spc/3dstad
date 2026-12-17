"use client";
import {
  createContext,
  useContext,
  useMemo,
  useEffect,
  useState,
  useRef,
  useCallback,
} from "react";
import {
  UserCircle,
  Ticket,
  ChevronLeft,
  ChevronRight,
  Maximize,
  Minimize,
  Check,
  X,
  MapPin,
  Rotate3D,
  Navigation,
  Pause,
  Play,
  SkipForward,
  Printer,
  AlertCircle,
  LoaderCircle,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import {
  cost,
  regions,
  section,
  code,
  rows,
  type Blocks,
  type Seat,
  type Order,
} from "../lib/model";

import Stadium from "./stadium";
import themes from "../lib/venues.json";
import type { ViewControls, WalkProgress } from "../lib/view";
import type { Spot, Pose } from "../lib/stadium";
import Office, { type Panel } from "./office";
import {
  api,
  demo,
  formatFixture,
  applyRules,
  type Session,
  type Fixture,
  type Rule,
  type Stock,
  type Hold,
} from "../lib/office";
const Catalog = createContext(demo);
const money = (p: number) => "€" + p;
const flags = {
  Morocco: "ma",
  Brazil: "br",
  France: "fr",
  Spain: "es",
  Argentina: "ar",
  Japan: "jp",
};
function Flag({ team }: { team: string }) {
  if (!Object.hasOwn(flags, team))
    return <span className="teamCode">{team.slice(0, 3).toUpperCase()}</span>;
  return (
    <img
      className="flag"
      alt=""
      draggable={false}
      src={"/flags/" + flags[team as keyof typeof flags] + ".png"}
    />
  );
}
function Pair({ m }: { m: number }) {
  const matches = useContext(Catalog);
  return (
    <span className="pair">
      <Flag team={matches[m].home} />
      <Flag team={matches[m].away} />
    </span>
  );
}
function Match({ m }: { m: number }) {
  const matches = useContext(Catalog);
  return (
    <>
      {matches[m].home} <span className="vs">vs</span> {matches[m].away}
    </>
  );
}
function Summary({ m }: { m: number }) {
  const matches = useContext(Catalog);
  return (
    <div className="summary">
      <Pair m={m} />
      <div>
        <strong>
          <Match m={m} />
        </strong>
        <small>
          {matches[m].day} · {matches[m].time}
        </small>
      </div>
    </div>
  );
}
function headers() {
  let key = localStorage.getItem("tifo-device");
  if (!key) {
    key = crypto.randomUUID();
    localStorage.setItem("tifo-device", key);
  }
  return { "x-guest-key": key, "content-type": "application/json" };
}
async function getStock(m: number) {
  const res = await fetch("/api/reservations?fixture=" + m, {
    headers: headers(),
    cache: "no-store",
  });
  if (!res.ok) throw Error("Unable to reach the ticket office.");
  return res.json() as Promise<{ sold: string[]; tickets: Order[] }>;
}
function Scene({
  fixture,
  seat,
  blocks,
  walking,
  ready,
}: {
  fixture: number;
  seat: Seat;
  blocks: Blocks;
  walking: boolean;
  ready: (controls: ViewControls | null) => void;
}) {
  const marker = useRef<HTMLDivElement>(null);
  const ref = useRef<HTMLCanvasElement>(null);
  const [mode, setMode] = useState("loading");

  useEffect(() => {
    const controller = new AbortController();
    setMode("loading");
    import("../lib/view")
      .then(async ({ viewer }) => {
        if (ref.current && !controller.signal.aborted) {
          const controls = await viewer(
            ref.current,
            seat,
            blocks,
            controller.signal,
            marker.current,
            fixture,
          );
          if (!controller.signal.aborted && controls) {
            setMode("live");
            ready(controls);
          }
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setMode("fallback");
      });
    return () => {
      controller.abort();
      ready(null);
    };
  }, [seat, blocks, ready, fixture]);
  if (mode === "fallback")
    return (
      <div className="help">
        Unable to load this view. Go back and try again.
      </div>
    );
  return (
    <>
      <canvas
        ref={ref}
        tabIndex={walking ? -1 : 0}
        aria-label={
          walking
            ? "Animated route from the gate to your seat"
            : "View from seat. Drag or use arrow keys to look around."
        }
        className={"live " + mode}
      />
      <div ref={marker} className="walkMarker" aria-hidden="true">
        Seat {seat[1]}
      </div>
      {!walking && (
        <div className="help">
          {mode === "loading" ? (
            <>
              <LoaderCircle className="spin" />
              Loading seat view
            </>
          ) : (
            <>
              <Rotate3D />
              Drag to look around
            </>
          )}
        </div>
      )}
    </>
  );
}
function WalkPlayer({
  state,
  api,
  block,
  seat,
}: {
  state: WalkProgress;
  api: ViewControls;
  block: number;
  seat: Seat;
}) {
  const { seconds, duration, paused, phase } = state;
  return (
    <div className="walkPlayer">
      <div className="walkDestination glass">
        <Navigation size={17} aria-hidden="true" />
        Section {block} · Row {seat[0]} · Seat {seat[1]}
      </div>
      <footer className="walkBar glass">
        <button
          autoFocus
          className="round glass"
          aria-label={paused ? "Resume walkthrough" : "Pause walkthrough"}
          onClick={api.toggle}
        >
          {paused ? <Play /> : <Pause />}
        </button>
        <div className="walkTimeline">
          <div>
            <strong aria-live="polite">{phase}</strong>
            <small>{Math.ceil(duration - seconds)}s</small>
          </div>
          <input
            aria-label="Walkthrough progress"
            type="range"
            min={0}
            max={duration}
            step="any"
            value={seconds}
            onChange={(e) => api.seek(e.currentTarget.valueAsNumber)}
          />
        </div>
        <button
          className="walkSkip"
          onClick={api.finish}
          aria-label="Skip to seat"
        >
          Skip <SkipForward size={16} />
        </button>
      </footer>
    </div>
  );
}
function Pass({ order }: { order: Order }) {
  const matches = useContext(Catalog);
  const index = matches.findIndex((f) => f.id === order.fixture);
  const m = matches[index];
  if (!m) return null;
  return (
    <article className="ticket">
      <div className="paper">
        <div className="passhead">
          <i>tifo</i> <span>DEMO TICKET</span>
          <em>№ {order.booking.slice(0, 8).toUpperCase()}</em>
        </div>
        <h2>
          <Flag team={m.home} />
          <Match m={index} />
          <Flag team={m.away} />
        </h2>
        <p>
          {m.day}, {m.year} · {m.time} · {m.place}, {m.city}
        </p>
        <div className="details">
          <div>
            <small>Stand</small>
            {regions[section(order.block)]}
          </div>
          <div>
            <small>Section</small>
            {order.block}
          </div>
          <div>
            <small>Seats</small>
            {rows(order.seats)}
          </div>
          <div>
            <small>Total</small>
            {money(order.amount)}
          </div>
        </div>
        <small>
          Demo reservation only · No payment taken · Not valid for entry
        </small>
      </div>
      <div className="stub">
        <strong>Admit {order.seats.length}</strong>
        <QRCodeSVG
          value={
            "TIFO DEMO " +
            order.booking +
            " / " +
            order.fixture +
            " / " +
            order.block +
            " / " +
            rows(order.seats)
          }
          size={132}
          marginSize={3}
        />
        <span>Demo pass</span>
      </div>
    </article>
  );
}
export default function Page() {
  const [m, setMatch] = useState(0),
    [stage, go] = useState(0);
  const [block, setBlock] = useState(114),
    [layout, setBlocks] = useState<Blocks>({});
  const [matches, setMatches] = useState(demo),
    [session, setSession] = useState<Session>(),
    [panel, open] = useState<Panel>(),
    [token, setToken] = useState(""),
    [hold, setHold] = useState<Hold>(),
    [rules, setRules] = useState<Rule[]>([]);
  const blocks = useMemo(() => applyRules(layout, rules), [layout, rules]);
  const nextIndex = (i: number) => (i + matches.length) % matches.length;
  const active = matches[m];
  const spring = session?.spring;
  const user = session?.user;
  const indexFor = (id: number) => matches.findIndex((x) => x.id === id);
  const [sold, setSold] = useState<string[]>([]),
    [selected, select] = useState<number[]>([]),
    [preview, look] = useState(0);
  const [adding, add] = useState(false);
  const [controls, setControls] = useState<ViewControls | null>(null);
  const [walk, setWalk] = useState<WalkProgress | null>(null);
  const stadiumView = useRef<Pose | null>(null);
  const [tickets, setTickets] = useState<Order[]>([]),
    [order, setOrder] = useState<Order | null>(null);
  const [wallet, showWallet] = useState(false),
    [busy, setBusy] = useState(false),
    [error, fail] = useState(""),
    [full, setFull] = useState(false);
  const touch = useRef(0),
    latest = useRef(0);
  const seats = blocks[block] || [],
    chosen = seats.find((q) => code(q) === selected[preview]);
  function change(s: number) {
    fail("");
    add(false);
    if (s === 0) {
      select([]);
      look(0);
      stadiumView.current = null;
    }
    go(s);
  }
  function openSeat({ b, q }: Spot) {
    const id = code(q);
    if (adding && b === block) {
      if (selected.includes(id)) {
        look(selected.indexOf(id));
      } else {
        look(selected.length);
        select([...selected, id]);
      }
    } else {
      setBlock(b);
      look(0);
      select([id]);
    }
    change(4);
  }
  const sync = useCallback(async () => {
    const info = await api<Session>("session");
    if (!info.user && info.spring) {
      setTickets([]);
      setHold(undefined);
    }
    if (info.spring) {
      const list = await api<Fixture[]>("catalog");
      setMatches(list.map(formatFixture));
      const pending = info.user ? await api<Hold>("holds") : undefined;
      setHold(pending?.booking ? pending : undefined);
    }
    setSession(info);
  }, []);
  useEffect(() => {
    if (!session?.spring) return;
    const update = () =>
      sync().catch(() => fail("Could not refresh your account."));
    window.addEventListener("focus", update);
    return () => window.removeEventListener("focus", update);
  }, [session?.spring, sync]);
  const refresh = useCallback(async () => {
    if (!session) return;
    const id = ++latest.current;
    try {
      const result: Stock = session.spring
        ? await api<Stock>("stock?fixture=" + active.id)
        : await getStock(active.id);
      if (id !== latest.current) return;
      setSold((prev) =>
        prev.length === result.sold.length &&
        prev.every((s, i) => s === result.sold[i])
          ? prev
          : result.sold,
      );
      setRules((prev) =>
        JSON.stringify(prev) === JSON.stringify(result.overrides || [])
          ? prev
          : result.overrides || [],
      );
      if (result.match) {
        const match = formatFixture(result.match);
        setMatches((prev) => prev.map((f) => (f.id === match.id ? match : f)));
      }
      const orders = result.tickets.map((t) =>
        t.codes ? { ...t, seats: JSON.parse(t.codes) } : t,
      );
      setTickets(orders);
      if (stage === 5 && order) {
        const live = orders.find((t) => t.booking === order.booking);
        if (live) setOrder(live);
        else {
          setOrder(null);
          change(0);
        }
      }
    } catch {
      if (id === latest.current)
        fail("Ticket office unavailable. Try reloading.");
    }
  }, [session, active.id, stage, order?.booking]);
  useEffect(() => {
    sync()
      .then(() => {
        const found = window.location.hash.match(
          /^#(verify|reset|paid|return)=([a-f0-9-]+)$/,
        );
        if (!found) return;
        history.replaceState(null, "", window.location.pathname);
        setToken(found[2]);
        if (found[1] === "verify" || found[1] === "reset") open(found[1]);
        else if (found[1] === "paid")
          api("confirm", { booking: found[2] })
            .then(sync)
            .then(() => showWallet(true))
            .catch((e) => fail(e.message));
        else showWallet(true);
      })
      .catch(() =>
        fail("Could not connect to the ticket office. Reload to retry."),
      );
  }, [sync]);
  useEffect(() => {
    refresh();
    const h = setInterval(refresh, 15000);
    return () => {
      ++latest.current;
      clearInterval(h);
    };
  }, [refresh]);
  async function finish(booking: string, release: boolean) {
    try {
      await api(release ? "release" : "confirm", { booking });
      if (!release) {
        const result = await api<Stock>("stock?fixture=" + active.id);
        const t = result.tickets.find((t) => t.booking === booking);
        if (t) {
          ++latest.current;
          setMatch(indexFor(t.fixture));
          setOrder({ ...t, seats: JSON.parse(t.codes!) });
          change(5);
        }
      }
      open(undefined);
    } catch (e) {
      open(undefined);
      fail((e as Error).message);
    } finally {
      await sync();
    }
  }
  useEffect(() => {
    import("../lib/view").then((v) => v.preload()).catch(() => {});
    import("../lib/stadium").then((v) => v.prepare()).catch(() => {});
    fetch("/seats.json")
      .then((r) => r.json() as Promise<Blocks>)
      .then(setBlocks)
      .catch(() => fail("Could not load seat map. Reload to retry."));
    const sync = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", sync);
    return () => {
      document.removeEventListener("fullscreenchange", sync);
    };
  }, []);
  function back() {
    if (walk && controls) controls.finish();
    else if (wallet) showWallet(false);
    else if (adding) change(4);
    else change(stage === 4 ? 1 : 0);
  }
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (busy || panel) return;
      if (e.key === "Escape") back();
      if (stage === 0 && !wallet && ["ArrowLeft", "ArrowRight"].includes(e.key))
        setMatch(nextIndex(m + (e.key === "ArrowLeft" ? -1 : 1)));
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const theme = themes[active.design];
  useEffect(() => {
    if (stage !== 0) return;
    for (const i of [nextIndex(m + 1), nextIndex(m - 1)]) {
      const preview = new Image();
      preview.src = "/venues/" + themes[matches[i].design].id + ".webp";
    }
  }, [stage, m, active.design]);
  const subtotal = cost(m, block, active.base) * selected.length;
  const unavailable = selected.some(
    (id) =>
      !seats.find((q) => code(q) === id)?.[6] ||
      sold.includes(block + "-" + id),
  );
  async function reserve() {
    if (unavailable || !selected.length || !session) return;
    if (spring) {
      if (!user) {
        open("login");
        return;
      }
      if (!user.verified) {
        open("profile");
        return;
      }
      if (hold) {
        open("checkout");
        return;
      }
      setBusy(true);
      fail("");
      try {
        const h = await api<Hold>("holds", {
          fixture: active.id,
          block,
          seats: selected,
          amount: subtotal,
        });
        setHold(h);
        open("checkout");
      } catch (e) {
        fail((e as Error).message);
        await refresh();
        await sync().catch(() => {});
      } finally {
        setBusy(false);
      }
      return;
    }
    setBusy(true);
    fail("");
    try {
      const res = await fetch("/api/reservations", {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ fixture: m, block, seats: selected }),
      });
      const result = (await res.json()) as Order & { error?: string };
      if (!res.ok) {
        if (res.status === 409) {
          change(1);
          select([]);
          await refresh();
        }
        fail(result.error || "Please try again.");
        return;
      }
      ++latest.current;
      setTickets((t) => [result, ...t]);
      setOrder(result);
      setSold((old) => [...old, ...selected.map((id) => block + "-" + id)]);
      change(5);
    } catch {
      fail("Could not confirm. Check My tickets before trying again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Catalog.Provider value={matches}>
      <main
        className={"step" + stage + (walk ? " walking" : "")}
        style={
          {
            "--venue-image": "url(/venues/" + theme.id + ".webp)",
            "--club": theme.primary,
            "--accent": theme.secondary,
          } as React.CSSProperties
        }
      >
        <div className="theater">
          {stage !== 4 && stage !== 1 && (
            <div
              key={theme.id}
              className="backdrop"
              style={{ backgroundImage: "var(--venue-image)" }}
            />
          )}
          {stage === 4 && chosen && (
            <Scene
              key={m + "-" + block + "-" + code(chosen)}
              fixture={active.design}
              seat={chosen}
              blocks={blocks}
              walking={!!walk}
              ready={setControls}
            />
          )}
        </div>
        <div className="shade" />
        {stage !== 1 && !walk && (
          <header>
            <button
              className="brand"
              aria-label="Tifo home"
              disabled={busy}
              onClick={() => change(0)}
            >
              tifo
            </button>

            <div className="actions">
              <span className="demo">Demo</span>
              {spring && (
                <button
                  className="accountBtn glass"
                  disabled={busy}
                  onClick={() => open(user ? "profile" : "login")}
                >
                  <UserCircle size={17} />
                  <span>{user ? user.name : "Sign in"}</span>
                </button>
              )}
              <button
                className="glass my"
                disabled={busy}
                onClick={() => {
                  if (spring && !user) {
                    open("login");
                    return;
                  }
                  if (spring) sync().catch((e) => fail(e.message));
                  refresh();
                  showWallet(true);
                }}
              >
                <Ticket size={18} />
                My tickets{tickets.length > 0 && <b>{tickets.length}</b>}
              </button>
              <button
                className="glass round expand"
                aria-label={full ? "Exit fullscreen" : "Fullscreen"}
                onClick={() =>
                  full
                    ? document.exitFullscreen()
                    : document.documentElement.requestFullscreen?.()
                }
              >
                {full ? <Minimize /> : <Maximize />}
              </button>
            </div>
          </header>
        )}
        {
          <section className="content" key={"panel" + stage}>
            {stage === 0 && (
              <>
                <div
                  className="home"
                  onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
                  onTouchEnd={(e) => {
                    let dx = e.changedTouches[0].clientX - touch.current;
                    if (Math.abs(dx) > 45)
                      setMatch(nextIndex(m - Math.sign(dx)));
                  }}
                >
                  <div className="switcher">
                    <h1>Select a match</h1>
                    <div>
                      <button
                        className="round glass"
                        aria-label="Previous match"
                        onClick={() => setMatch(nextIndex(m - 1))}
                      >
                        <ChevronLeft />
                      </button>
                      <button
                        className="round glass"
                        aria-label="Next match"
                        onClick={() => setMatch(nextIndex(m + 1))}
                      >
                        <ChevronRight />
                      </button>
                    </div>
                  </div>
                  <div className="carousel">
                    {matches.map((item, i) => {
                      const offset =
                        nextIndex(i - m + Math.floor(matches.length / 2)) -
                        Math.floor(matches.length / 2);
                      return (
                        <button
                          className={
                            "fixture glass " + (offset === 0 ? "selected" : "")
                          }
                          key={i}
                          style={{ "--offset": offset } as React.CSSProperties}
                          onClick={() => {
                            if (i === m) change(1);
                            else setMatch(i);
                          }}
                          aria-label={
                            (offset === 0 ? "Get tickets for " : "Select ") +
                            item.home +
                            " vs " +
                            item.away
                          }
                          tabIndex={Math.abs(offset) > 1 ? -1 : 0}
                        >
                          <div className="cardtop">
                            <Pair m={i} />
                            <span>
                              {item.day}, {item.year} · {item.time}
                            </span>
                          </div>
                          <strong>
                            <Match m={i} />
                          </strong>
                          <small>
                            <MapPin size={14} />
                            {item.place} · {item.city}
                          </small>
                          <div className="cardfoot">
                            <div>
                              From <b>{money(item.base)}</b>
                            </div>
                            {!offset ? (
                              <span className="primary">
                                <Ticket size={17} />{" "}
                                {item.open ? "Get tickets" : "Explore stadium"}
                              </span>
                            ) : (
                              <span className="pick">Select match</span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <div className="dots">
                    {matches.map((v, i) => (
                      <button
                        key={i}
                        aria-label={"Show " + v.home + " vs " + v.away}
                        className={i === m ? "on" : ""}
                        onClick={() => setMatch(i)}
                      />
                    ))}
                  </div>
                </div>
                <section className="moroccoStory" aria-labelledby="story-title">
                  <div className="storyIntro">
                    <span className="storyEyebrow">
                      THE JOURNEY STARTS HERE
                    </span>
                    <h2 id="story-title">
                      More than a match.
                      <br />A whole country in play.
                    </h2>
                    <p>
                      From the first whistle to the last train home, discover a
                      football journey shaped by Morocco and shared with the
                      world.
                    </p>
                  </div>
                  <div className="storyGrid">
                    <article className="storyCard storyCities">
                      <span className="storyNumber">01 / THE HOST</span>
                      <h3>
                        One welcome.
                        <br />
                        Many ways to feel it.
                      </h3>
                      <p>
                        Ocean air in Tangier. Old city walls in Rabat. The
                        rhythm of Casablanca and the warm evening light of
                        Marrakech. Five match days, a country of its own.
                      </p>
                      <div
                        className="cityChips"
                        aria-label="Morocco host cities"
                      >
                        {[
                          "Tangier",
                          "Rabat",
                          "Casablanca",
                          "Marrakech",
                          "Agadir",
                        ].map((city) => (
                          <span key={city}>{city}</span>
                        ))}
                      </div>
                    </article>
                    <article className="storyCard storyStadium">
                      <span className="storyNumber">02 / YOUR SEAT</span>
                      <h3>
                        Get closer
                        <br />
                        before kickoff.
                      </h3>
                      <p>
                        Explore every section in 3D, preview the view from a
                        seat, then follow its route from the gate to your row.
                      </p>
                      <button
                        className="storyLink"
                        onClick={() =>
                          window.scrollTo({ top: 0, behavior: "smooth" })
                        }
                      >
                        Find your seat <ChevronRight size={17} />
                      </button>
                    </article>
                    <article className="storyCard storySpirit">
                      <span className="storyNumber">03 / THE SPIRIT</span>
                      <h3>
                        Football brings
                        <br />
                        the world together.
                      </h3>
                      <p>
                        New colours in the stands. New stories in the streets.
                        One shared love of the beautiful game.
                      </p>
                      <div className="storyFlags" aria-hidden="true">
                        {(
                          [
                            "Morocco",
                            "Brazil",
                            "France",
                            "Spain",
                            "Argentina",
                            "Japan",
                          ] as const
                        ).map((team) => (
                          <Flag key={team} team={team} />
                        ))}
                      </div>
                    </article>
                  </div>
                  <footer className="storyFooter">
                    <span>
                      TIFO <i>·</i> A fan-first vision for Morocco 2030
                    </span>
                    <span>
                      Independent concept demo <i>·</i> Not an official
                      ticketing service
                    </span>
                  </footer>
                </section>
              </>
            )}
            {stage === 1 && (
              <Stadium
                fixture={active.design}
                base={active.base}
                blocks={blocks}
                sold={sold}
                view={stadiumView}
                selected={selected.map((i) => block + "-" + i)}
                onSeat={openSeat}
                back={back}
              />
            )}
            {stage === 4 && chosen && walk && controls && (
              <WalkPlayer
                state={walk}
                api={controls}
                block={block}
                seat={chosen}
              />
            )}
            {stage === 4 && chosen && !walk && (
              <>
                <footer className="pointDock glass">
                  <div className="pointIdentity">
                    <button
                      className="round glass"
                      disabled={busy}
                      onClick={back}
                      aria-label="Back to seats"
                      title="Back to seats"
                    >
                      <ChevronLeft />
                    </button>
                    <div>
                      <strong>{rows([code(chosen)])}</strong>
                      <small>
                        Section {block} · €{cost(m, block, active.base)} per
                        seat
                      </small>
                    </div>
                    <button
                      className="walkStart"
                      title="Walk from the gate to this seat"
                      disabled={busy || !controls}
                      onClick={() => controls?.start(block, setWalk)}
                    >
                      <Navigation size={16} aria-hidden="true" />
                      naviguate
                    </button>
                  </div>
                  {selected.length > 1 && (
                    <div className="previewButtons">
                      {selected.map((id, i) => (
                        <button
                          disabled={busy}
                          key={id}
                          className={preview === i ? "here" : ""}
                          onClick={() => look(i)}
                          aria-label={"Preview " + rows([id])}
                        >
                          {i + 1}
                        </button>
                      ))}
                      <button
                        disabled={busy}
                        aria-label="Remove this seat"
                        title="Remove this seat"
                        onClick={() => {
                          select(selected.filter((_, i) => i !== preview));
                          look(0);
                        }}
                      >
                        <X size={16} />
                      </button>
                    </div>
                  )}
                  <div className="pointActions">
                    {!unavailable && selected.length < 6 && (
                      <button
                        className="more"
                        disabled={busy}
                        onClick={() => {
                          change(1);
                          add(true);
                        }}
                      >
                        Add seat
                      </button>
                    )}
                    <button
                      disabled={busy || unavailable || !active.open || !session}
                      className="primary"
                      onClick={reserve}
                    >
                      {busy
                        ? "Booking…"
                        : !active.open
                          ? "Sales closed"
                          : unavailable
                            ? "Seat taken"
                            : "Book " +
                              (selected.length > 1
                                ? selected.length + " seats"
                                : "seat") +
                              " · " +
                              money(subtotal)}
                    </button>
                  </div>
                </footer>
              </>
            )}
            {stage === 5 && order && (
              <div className="success">
                <h1>
                  <Check />
                  Reservation confirmed
                </h1>
                <Pass order={order} />
                <div className="ticketActions">
                  <button className="glass" onClick={() => change(0)}>
                    Browse matches
                  </button>
                  <button className="primary" onClick={() => window.print()}>
                    <Printer size={18} />
                    Print ticket
                  </button>
                </div>
              </div>
            )}
          </section>
        }
        {wallet && (
          <div className="overlay" onClick={() => showWallet(false)}>
            <div
              className="wallet glass"
              role="dialog"
              aria-modal="true"
              aria-label="My tickets"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="switcher">
                <h2>My tickets</h2>
                <button
                  className="round glass"
                  aria-label="Close"
                  onClick={() => showWallet(false)}
                >
                  <X />
                </button>
              </div>
              {spring && hold && (
                <button
                  className="glass walletAction"
                  onClick={() => {
                    showWallet(false);
                    open("checkout");
                  }}
                >
                  Review held seats · €{hold.amount}
                </button>
              )}
              {spring && user?.verified && (
                <button
                  className="glass walletAction"
                  onClick={() => {
                    showWallet(false);
                    open("support");
                  }}
                >
                  Contact support
                </button>
              )}
              {!tickets.length ? (
                <div className="empty">
                  <Ticket size={40} />
                  <strong>No tickets yet</strong>
                  <p>Your demo bookings will appear here.</p>
                  <button
                    className="primary"
                    onClick={() => {
                      showWallet(false);
                      change(0);
                    }}
                  >
                    Browse matches
                  </button>
                </div>
              ) : (
                tickets
                  .filter((t) => indexFor(t.fixture) >= 0)
                  .map((t) => (
                    <button
                      key={t.booking}
                      className="saved"
                      onClick={() => {
                        showWallet(false);
                        setOrder(t);
                        setMatch(indexFor(t.fixture));
                        change(5);
                      }}
                    >
                      <Summary m={indexFor(t.fixture)} />
                      <small>
                        Section {t.block} · {rows(t.seats)}
                      </small>
                    </button>
                  ))
              )}
            </div>
          </div>
        )}
        {panel && (
          <Office
            key={panel}
            panel={panel}
            token={token}
            user={user}
            googleClientId={session?.googleClientId}
            googleLinked={session?.googleLinked}
            matches={matches}
            orders={tickets}
            hold={hold}
            finish={finish}
            sync={sync}
            open={open}
            close={() => open(undefined)}
          />
        )}
        {error && (
          <button role="alert" onClick={() => fail("")} className="error">
            <AlertCircle />
            {error}
            <X size={15} />
          </button>
        )}
      </main>
    </Catalog.Provider>
  );
}
