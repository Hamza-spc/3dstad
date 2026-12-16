"use client";
import { useEffect, useState, useRef, useCallback } from "react";
import {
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
  matches,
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
const nextIndex = (i: number) => (i + matches.length) % matches.length;
const money = (p: number) => "€" + p;
const flags = {
  Morocco: "ma",
  Brazil: "br",
  France: "fr",
  Spain: "es",
  Argentina: "ar",
  Japan: "jp",
};
function Flag({ team }: { team: keyof typeof flags }) {
  return (
    <img
      className="flag"
      alt=""
      draggable={false}
      src={"/flags/" + flags[team] + ".png"}
    />
  );
}
function Pair({ m }: { m: number }) {
  return (
    <span className="pair">
      <Flag team={matches[m].home} />
      <Flag team={matches[m].away} />
    </span>
  );
}
function Match({ m }: { m: number }) {
  return (
    <>
      {matches[m].home} <span className="vs">vs</span> {matches[m].away}
    </>
  );
}
function summary(m: number) {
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
  const m = matches[order.fixture];
  return (
    <article className="ticket">
      <div className="paper">
        <div className="passhead">
          <i>tifo</i> <span>DEMO TICKET</span>
          <em>№ {order.booking.slice(0, 8).toUpperCase()}</em>
        </div>
        <h2>
          <Flag team={m.home} />
          <Match m={order.fixture} />
          <Flag team={m.away} />
        </h2>
        <p>
          {m.day}, 2027 · {m.time} · {m.place}, {m.city}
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
    [blocks, setBlocks] = useState<Blocks>({});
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
  const refresh = useCallback(async () => {
    const id = ++latest.current;
    try {
      const result = await getStock(m);
      if (id !== latest.current) return;
      setSold((prev) =>
        prev.length === result.sold.length &&
        prev.every((s, i) => s === result.sold[i])
          ? prev
          : result.sold,
      );
      setTickets(result.tickets);
    } catch {
      if (id === latest.current)
        fail("Ticket office unavailable. Check your connection and reload.");
    }
  }, [m]);
  useEffect(() => {
    refresh();
    const h = setInterval(refresh, 15000);
    return () => clearInterval(h);
  }, [refresh]);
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
      if (busy) return;
      if (e.key === "Escape") back();
      if (stage === 0 && !wallet && ["ArrowLeft", "ArrowRight"].includes(e.key))
        setMatch(nextIndex(m + (e.key === "ArrowLeft" ? -1 : 1)));
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const theme = themes[m];
  useEffect(() => {
    if (stage !== 0) return;
    for (const i of [nextIndex(m + 1), nextIndex(m - 1)]) {
      const preview = new Image();
      preview.src = "/venues/" + themes[i].id + ".webp";
    }
  }, [stage, m]);
  const subtotal = cost(m, block) * selected.length;
  const unavailable = selected.some(
    (id) =>
      !seats.find((q) => code(q) === id)?.[6] ||
      sold.includes(block + "-" + id),
  );
  async function reserve() {
    if (unavailable || !selected.length) return;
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
            fixture={m}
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
            <button
              className="glass my"
              disabled={busy}
              onClick={() => {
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
                if (Math.abs(dx) > 45) setMatch(nextIndex(m - Math.sign(dx)));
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
                  const offset = nextIndex(i - m + 2) - 2;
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
                          {item.day}, 2027 · {item.time}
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
                            <Ticket size={17} /> Get tickets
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
                <span className="storyEyebrow">THE JOURNEY STARTS HERE</span>
                <h2 id="story-title">
                  More than a match.
                  <br />A whole country in play.
                </h2>
                <p>
                  From the first whistle to the last train home, discover a
                  football journey shaped by Morocco and shared with the world.
                </p>
              </div>
              <div className="storyGrid">
                <article className="storyCard storyCities">
                  <span className="storyNumber">01 / THE HOST</span>
                  <h3>One welcome.<br />Many ways to feel it.</h3>
                  <p>
                    Ocean air in Tangier. Old city walls in Rabat. The rhythm
                    of Casablanca and the warm evening light of Marrakech.
                    Five match days, a country of its own.
                  </p>
                  <div className="cityChips" aria-label="Morocco host cities">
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
                  <h3>Get closer<br />before kickoff.</h3>
                  <p>
                    Explore every section in 3D, preview the view from a seat,
                    then follow its route from the gate to your row.
                  </p>
                  <button
                    className="storyLink"
                    onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
                  >
                    Find your seat <ChevronRight size={17} />
                  </button>
                </article>
                <article className="storyCard storySpirit">
                  <span className="storyNumber">03 / THE SPIRIT</span>
                  <h3>Football brings<br />the world together.</h3>
                  <p>
                    New colours in the stands. New stories in the streets.
                    One shared love of the beautiful game.
                  </p>
                  <div className="storyFlags" aria-hidden="true">
                    {(["Morocco", "Brazil", "France", "Spain", "Argentina", "Japan"] as const).map((team) => (
                      <Flag key={team} team={team} />
                    ))}
                  </div>
                </article>
              </div>
              <footer className="storyFooter">
                <span>TIFO <i>·</i> A fan-first vision for Morocco 2030</span>
                <span>Independent concept demo <i>·</i> Not an official ticketing service</span>
              </footer>
            </section>
            </>
          )}
          {stage === 1 && (
            <Stadium
              fixture={m}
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
                      Section {block} · €{cost(m, block)} per seat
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
                    disabled={busy || unavailable}
                    className="primary"
                    onClick={reserve}
                  >
                    {busy
                      ? "Booking…"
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
              tickets.map((t) => (
                <button
                  key={t.booking}
                  className="saved"
                  onClick={() => {
                    showWallet(false);
                    setOrder(t);
                    setMatch(t.fixture);
                    change(5);
                  }}
                >
                  {summary(t.fixture)}
                  <small>
                    Section {t.block} · {rows(t.seats)}
                  </small>
                </button>
              ))
            )}
          </div>
        </div>
      )}
      {error && (
        <button role="alert" onClick={() => fail("")} className="error">
          <AlertCircle />
          {error}
          <X size={15} />
        </button>
      )}
    </main>
  );
}
