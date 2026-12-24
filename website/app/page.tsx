"use client";
import inventory from "../lib/venue-inventory.json";
import { Effects, FloatingPass } from "./cinema";
import { VipLounge } from "./vip-lounge";
import Assistant from "./assistant";
import { mediaUrl } from "../lib/media";
import TicketAccess from "./ticket-access";
import Light, { Visuals } from "./light";
import { useLanguage, LanguageProvider, LanguagePicker } from "./language";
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
  Building2,
  Columns2,
  Crown,
  SlidersHorizontal,
  Bell,
  ArrowLeftRight,
  ReceiptText,
  UserCircle,
  Ticket,
  Trophy,
  ChevronLeft,
  ChevronRight,
  Maximize,
  Minimize,
  Check,
  X,
  MapPin,
  Rotate3D,
  Footprints,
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
import Brand from "./brand";
import { Comparison, Finder } from "./seat-finder";
import { defaults, available, type Result, type Choice } from "../lib/finder";
import themes, {
  accessType,
  bankFor,
  gateCode,
  loadLayout,
  venueFor,
} from "../lib/designs";
import type { ViewControls } from "../lib/view";
import type { Spot, Pose } from "../lib/stadium";
import { useLive, passes, type SeatRef } from "./matchday";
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
import MatchAccess from "./match-access";
import { flags as teamFlags } from "../lib/team-flags";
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
const localFlags: Record<string, string> = {
  Portugal: "🇵🇹",
  Germany: "🇩🇪",
  Senegal: "🇸🇳",
  Egypt: "🇪🇬",
  Ghana: "🇬🇭",
  Tunisia: "🇹🇳",
};
function Flag({ team }: { team: string }) {
  if (Object.hasOwn(localFlags, team))
    return <span className="atlasFlag">{localFlags[team]}</span>;
  if (!Object.hasOwn(flags, team) && Object.hasOwn(teamFlags, team))
    return <span className="atlasFlag">{teamFlags[team]}</span>;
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
  const { tr } = useLanguage();

  const matches = useContext(Catalog);
  return (
    <>
      {tr(matches[m].home)} <span className="vs">{tr("vs")}</span>{" "}
      {tr(matches[m].away)}
    </>
  );
}
function Summary({ m }: { m: number }) {
  const { day } = useLanguage();

  const matches = useContext(Catalog);
  return (
    <div className="summary">
      <Pair m={m} />
      <div>
        <strong>
          <Match m={m} />
        </strong>
        <small>
          {day(matches[m])} · {matches[m].time}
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
const ignoreControls = () => {};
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
  const { tr } = useLanguage();

  const ref = useRef<HTMLCanvasElement>(null);
  const [mode, setMode] = useState("loading");
  const [showHint, setShowHint] = useState(true);

  useEffect(() => {
    if (mode !== "live" || !showHint) return;
    const timer = window.setTimeout(() => setShowHint(false), 3000);
    return () => window.clearTimeout(timer);
  }, [mode, showHint]);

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
        {tr("Unable to load this view. Go back and try again.")}
      </div>
    );
  return (
    <>
      <canvas
        ref={ref}
        tabIndex={walking ? -1 : 0}
        onPointerDown={() => setShowHint(false)}
        onKeyDown={(event) => {
          if (event.key.startsWith("Arrow")) setShowHint(false);
        }}
        aria-label={
          walking
            ? tr("Animated route from the gate to your seat")
            : tr("View from seat. Drag or use arrow keys to look around.")
        }
        className={"live " + mode}
      />
      {!walking && (mode === "loading" || showHint) && (
        <div className="help">
          {mode === "loading" ? (
            <>
              <LoaderCircle className="spin" />
              {tr("Loading seat view")}
            </>
          ) : (
            <>
              <Rotate3D />
              {tr("Drag to look around")}
            </>
          )}
        </div>
      )}
    </>
  );
}
function Pass({
  order,
  refresh,
  transfer,
}: {
  order: Order;
  refresh: () => Promise<void>;
  transfer: (ref: SeatRef) => void;
}) {
  const { tr, locale, day } = useLanguage();

  const [selected, choose] = useState(order.seats[0]);
  const seat = order.seats.includes(selected) ? selected : order.seats[0];
  const pass = passes(order)[seat];
  const matches = useContext(Catalog);
  const index = matches.findIndex((f) => f.id === order.fixture);
  const m = matches[index];
  if (!m) return null;
  return (
    <article className="ticket">
      <div className="paper">
        <div className="passhead">
          <Brand />{" "}
          <span>
            {(inventory as Record<number, { zone: number }>)[order.block]
              ?.zone === 3 && "VIP · "}
            {tr("DEMO TICKET")}
          </span>
          <em>№ {order.booking.slice(0, 8).toUpperCase()}</em>
        </div>
        <h2>
          <Flag team={m.home} />
          <Match m={index} />
          <Flag team={m.away} />
        </h2>
        <p>
          {day(m)}, {m.year} · {m.time} · {m.place}, {tr(m.city)}
        </p>
        <div className="details">
          <div>
            <small>{tr(order.block >= 5000 ? "Gate" : "Stand")}</small>
            {order.block >= 5000 ? (
              <>
                <bdi>{gateCode(order.block)}</bdi>
                {accessType(order.block, seat) && (
                  <small>{tr(accessType(order.block, seat)!)}</small>
                )}
              </>
            ) : (
              tr(regions[section(order.block)])
            )}
          </div>
          <div>
            <small>{tr("Section")}</small>
            {order.block}
          </div>
          <div>
            <small>{tr("Seats")}</small>
            {tr(rows(pass ? [seat] : order.seats))}
          </div>
          <div>
            <small>{pass ? tr("Face value") : tr("Total")}</small>
            {money(pass ? order.amount / order.seats.length : order.amount)}
          </div>
        </div>
        {pass && (
          <div className="ticketSeats">
            {order.seats.length > 1 &&
              order.seats.map((n) => (
                <button
                  key={n}
                  aria-pressed={seat === n}
                  onClick={() => choose(n)}
                >
                  {tr(rows([n]))}
                </button>
              ))}
            <TicketAccess
              key={order.booking + "-" + seat + "-" + pass.pending + "-" + pass.admitted}
              booking={order.booking}
              created={order.created}
              seat={seat}
              block={order.block}
              fixture={m}
              passCode={
                !pass.pending && !pass.admitted && Date.parse(m.kickoff) > Date.now()
                  ? pass.code
                  : null
              }
              qr={!!pass.qrSelected}
              verified={!!pass.faceVerified}
              refresh={refresh}
            />
            {!pass.bound && !pass.admitted && Date.parse(m.kickoff) > Date.now() && (
              <button
                className="transferButton"
                onClick={() => transfer({ booking: order.booking, seat })}
              >
                <ArrowLeftRight size={15} />
                {pass.pending ? tr("Manage transfer") : tr("Transfer ticket")}
              </button>
            )}
          </div>
        )}
        <small>
          {tr("Demo reservation only · No payment taken · Not valid for entry")}
        </small>
      </div>
      {pass ? (
        <div className="stub entryStub">
          {pass.admitted ? (
            <>
              <Check />
              <strong>{tr("Entry recorded")}</strong>
              <small>{new Date(pass.admitted).toLocaleString(locale)}</small>
            </>
          ) : pass.pending ? (
            <strong>{tr("Transfer pending")}</strong>
          ) : (
            pass.code && (
              <>
                <QRCodeSVG
                  value={"WC2030:" + pass.code}
                  size={148}
                  marginSize={4}
                  level="M"
                />
                <div>
                  <strong>{tr("Admit 1")}</strong>
                  <small dir="ltr" className="manualCode">
                    {pass.code}
                  </small>
                </div>
              </>
            )
          )}
        </div>
      ) : (
        <div className="stub">
          <strong>
            {tr("Admit")} {order.seats.length}
          </strong>
          <QRCodeSVG
            value={
              "WC 2030 MOROCCO DEMO " +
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
          <span>{tr("Demo pass")}</span>
        </div>
      )}
    </article>
  );
}
export default function Page() {
  return (
    <LanguageProvider>
      <Home />
    </LanguageProvider>
  );
}
function Home() {
  const { tr, day } = useLanguage();

  const [transfer, setTransfer] = useState<SeatRef>();
  const [m, setMatch] = useState(0),
    [stage, go] = useState(0);
  const [block, setBlock] = useState(114),
    [layout, setLayout] = useState<{ design: number; blocks: Blocks }>();
  const [matches, setMatches] = useState(demo),
    [session, setSession] = useState<Session>(),
    [panel, setPanel] = useState<Panel>(),
    [token, setToken] = useState(""),
    [hold, setHold] = useState<Hold>(),
    [rules, setRules] = useState<Rule[]>([]);

  // Keep the original showcase carousel compact. A calendar link adds its
  // active game while the complete catalog remains available to the wallet.
  const slides = matches.flatMap((f,i) => !f.cup_no || i===m ? [i] : []);
  const currentSlide = slides.indexOf(m);
  const nextIndex = (i: number) => slides[(currentSlide+i-m+slides.length)%slides.length];
  const active = matches[m];
  const profile = venueFor(active.design);
  const design = profile?.design ?? 0;
  const blocks = useMemo(
    () => (layout?.design === design ? applyRules(layout.blocks, rules) : {}),
    [layout, design, rules],
  );
  const entry = useRef(false);
  useEffect(() => {
    if (entry.current || !session) return;
    entry.current = true;
    const url = new URL(location.href);
    if (session.simulation && url.searchParams.has("demo")) {
      const target = url.searchParams.get("demo");
      url.searchParams.delete("demo");
      history.replaceState(null, "", url);
      if (target === "tickets") showWallet(true);
      if (target === "support") setPanel("support");
    }
    if (!url.searchParams.has("fixture")) return;
    const target = matches.findIndex(
      (f) => String(f.id) === url.searchParams.get("fixture"),
    );
    if (target < 0) return;
    setMatch(target);
    stadiumView.current =
      url.searchParams.get("view") === "exterior"
        ? { angle: 0.42, tilt: 1.05, x: 0, y: 0, zoom: 1, exterior: true }
        : null;
    url.searchParams.delete("view");
    go(1);
    url.searchParams.delete("fixture");
    history.replaceState(null, "", url);
  }, [session, matches]);
  const spring = session?.spring;
  const previewOnly = !!session?.previewOnly;
  const user = session?.user;
  function open(target?: Panel) {
    if (target === "support" && user?.role === "ADMIN") {
      window.location.assign("/admin/support");
      return;
    }
    setPanel(target);
  }
  const indexFor = (id: number) => matches.findIndex((x) => x.id === id);
  const [sold, setSold] = useState<string[]>([]),
    [selected, select] = useState<number[]>([]),
    [preview, look] = useState(0);
  const [finder, showFinder] = useState(false);
  const [prefs, setPrefs] = useState(defaults);
  const [pinned, pin] = useState<Choice>();
  const [pair, setPair] = useState<[Choice, Choice]>();
  const [stockId, setStockId] = useState<number>();
  const [adding, add] = useState(false);
  const [controls, setControls] = useState<ViewControls | null>(null);
  const [walk, setWalk] = useState(false);
  const stadiumView = useRef<Pose | null>(null);
  const [issued, setIssued] = useState(false);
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
  const [experience, setExperience] = useState<"seat" | "ticket" | "club" | "sky">(
    "seat",
  );
  const club = experience === "club" || experience === "sky";
  const [roomReady, setRoomReady] = useState(false);
  const [skyboxIndex, selectSkybox] = useState<number>();
  function showSkybox(index?: number) {
    selectSkybox(index);
    setRoomReady(false);
    setExperience("sky");
  }
  const revealRoom = useCallback(() => setRoomReady(true), []);
  function showRoom() {
    setRoomReady(false);
    setExperience("club");
  }
  // Hold the real stadium frame under the curtain while the room loads.
  const keepStadium = !club || !roomReady;
  const premium = bankFor(block)?.zone === 3;
  function change(s: number, purchased = false) {
    setIssued(purchased);
    setExperience("seat");
    fail("");
    add(false);
    showFinder(false);
    if (s !== 2) setPair(undefined);
    if (s !== 1 && s !== 2) pin(undefined);
    if (s === 0) {
      setPrefs(defaults);
      select([]);
      look(0);
      stadiumView.current = null;
    }
    go(s);
  }
  function previewGroup(c: Choice) {
    if (stadiumView.current?.focus !== c.block) {
      // The stadium renderer fits the new section to the current viewport on mount.
      stadiumView.current = {
        angle: 0,
        tilt: 0,
        zoom: 1,
        x: 0,
        y: 0,
        focus: c.block,
      };
    }
    setBlock(c.block);
    select(c.seats);
    look(c.preview);
    change(4);
  }
  function compare(a: Choice, b: Choice) {
    if (a.block === b.block && a.seats[a.preview] === b.seats[b.preview]) {
      showFinder(false);
      fail("Choose a different seat to compare.");
      return;
    }
    setPair([a, b]);
    change(2);
  }
  function suggest(c: Choice) {
    if (pinned) compare(pinned, c);
    else previewGroup(c);
  }
  function openSeat({ b, q }: Spot) {
    if (pinned)
      return compare(pinned, { block: b, seats: [code(q)], preview: 0 });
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
      const [list, pending] = await Promise.all([
        api<Fixture[]>("catalog"),
        info.user ? api<Hold>("holds") : undefined,
      ]);
      setMatches(list.map(formatFixture));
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
  const walletOnly = spring && (stage === 0 || stage === 5);
  const refresh = useCallback(async () => {
    if (!session || (walletOnly && !session.user)) return;
    if (session.previewOnly) {
      setStockId(active.id);
      setSold([]);
      setRules([]);
      return;
    }
    const id = ++latest.current;
    try {
      const result: Stock = walletOnly
        ? { tickets: await api<Stock["tickets"]>("wallet"), sold: [] }
        : session.spring
          ? await api<Stock>("stock?fixture=" + active.id)
          : await getStock(active.id);
      if (id !== latest.current) return;
      setStockId(walletOnly ? undefined : active.id);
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
      if (id === latest.current) {
        showFinder(false);
        setStockId(undefined);
        fail("Ticket office unavailable. Try reloading.");
      }
    }
  }, [session, active.id, stage, order?.booking, walletOnly]);
  const live = useLive(spring && !previewOnly, user?.id, walletOnly ? undefined : active.id, refresh, sync);
  useEffect(() => {
    sync()
      .then(() => {
        const found = window.location.hash.match(
          /^#(verify|reset)=([a-f0-9-]+)$/,
        );
        if (!found) return;
        history.replaceState(null, "", window.location.pathname);
        setToken(found[2]);
        open(found[1] === "verify" ? "verify" : "reset");
      })
      .catch(() =>
        fail("Could not connect to the ticket office. Reload to retry."),
      );
  }, [sync]);
  useEffect(() => {
    void refresh();
    return () => { ++latest.current; };
  }, [refresh]);
  useEffect(() => {
    if (previewOnly) {
      const retry = setInterval(() => {
        if (!document.hidden) void sync().catch(() => {});
      }, 60000);
      return () => clearInterval(retry);
    }
    if (walletOnly && !user) return;
    const update = () => { if (!document.hidden) void refresh(); };
    const h = setInterval(update, spring && !live.online ? 5000 : 15000);
    return () => clearInterval(h);
  }, [refresh, live.online, spring, walletOnly, user, previewOnly, sync]);
  async function finish(booking: string, release: boolean) {
    try {
      if (release) await api("release", { booking });
      if (!release) {
        const result = await api<Stock>(
          "stock?fixture=" + (hold?.fixture ?? active.id),
        );
        const t = result.tickets.find((t) => t.booking === booking);
        if (t) {
          ++latest.current;
          setMatch(indexFor(t.fixture));
          setOrder({ ...t, seats: JSON.parse(t.codes!) });
          change(5, true);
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
    if (!session || (stage !== 1 && stage !== 4) || layout?.design === design)
      return;
    const controller = new AbortController();
    loadLayout(design, controller.signal)
      .then((blocks) => {
        if (!controller.signal.aborted) setLayout({ design, blocks });
      })
      .catch(() => {
        if (!controller.signal.aborted)
          fail("Could not load seat map. Reload to retry.");
      });
    return () => controller.abort();
  }, [stage, design, layout?.design, !!session]);
  useEffect(() => {
    const sync = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", sync);
    return () => {
      document.removeEventListener("fullscreenchange", sync);
    };
  }, []);
  function back() {
    if (walk && controls) controls.finish();
    else if (wallet) showWallet(false);
    else if (experience !== "seat") setExperience("seat");
    else if (stage === 2) {
      change(1);
      if (!pinned) showFinder(true);
    } else if (pinned) previewGroup(pinned);
    else if (adding) change(4);
    else change(stage === 4 ? 1 : 0);
  }
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (busy || panel || finder || e.defaultPrevented || document.querySelector("dialog[open]")) return;
      if (e.key === "Escape") back();
      if (stage === 0 && !wallet && ["ArrowLeft", "ArrowRight"].includes(e.key))
        setMatch(nextIndex(m + (e.key === "ArrowLeft" ? -1 : 1)));
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const theme = themes[active.design];
  function previewPoster(index: number) {
    if (index === m || !matches[index]) return;
    const preview = new Image();
    preview.fetchPriority = "low";
    preview.src = mediaUrl("/venues/" + themes[matches[index].design].id + ".webp");
  }
  const subtotal = selected.length
    ? cost(m, block, active.base) * selected.length
    : 0;
  const unavailable = selected.some(
    (id) =>
      !seats.find((q) => code(q) === id)?.[6] ||
      sold.includes(block + "-" + id),
  );
  async function previewAtlas(f: Fixture, r: Result, checkout: boolean) {
    const [stock, layout] = await Promise.all([
      api<Stock>("stock?fixture=" + f.id),
      loadLayout(f.design, new AbortController().signal),
    ]);
    const live = stock.match;
    if (
      !live?.open ||
      live.design !== f.design ||
      cost(0, r.block, live.base) !== r.price ||
      !available(
        r,
        applyRules(layout, stock.overrides ?? []),
        new Set(stock.sold),
      )
    ) {
      throw Error("Seats or price changed. Search again.");
    }
    if (live.room_limit) checkout=false;
    if (checkout && user?.verified) {
      if (hold)
        throw Error("Finish or release your previous hold in My tickets.");
      const h = await api<Hold>("holds", {
        fixture: f.id,
        block: r.block,
        seats: r.seats,
        amount: r.price * r.seats.length,
      });
      setHold(h);
    }
    ++latest.current;
    setMatch(indexFor(f.id));
    setLayout({ design: f.design, blocks: layout });
    setRules(stock.overrides ?? []);
    setStockId(f.id);
    setSold(stock.sold);
    previewGroup(r);
    if (checkout)
      open(!user ? "login" : !user.verified ? "verifyCode" : "checkout");
  }
  async function reserve(choice: Choice = { block, seats: selected, preview }) {
    if (spring && user && hold) {
      open("checkout");
      return;
    }
    const { block: sectionId, seats: ids } = choice;
    if (previewOnly || !ids.length || !session || !active.open || busy) return;
    if (!available(choice, blocks, new Set(sold))) {
      fail("Seat taken");
      return;
    }
    if (spring) {
      if (!user) {
        open("login");
        return;
      }
      if (!user.verified) {
        open("verifyCode");
        return;
      }
      setBusy(true);
      fail("");
      try {
        const h = await api<Hold>("holds", {
          fixture: active.id,
          block: sectionId,
          seats: ids,
          amount: cost(m, sectionId, active.base) * ids.length,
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
        body: JSON.stringify({
          fixture: active.id,
          block: sectionId,
          seats: ids,
        }),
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
      setSold((old) => [...old, ...ids.map((id) => sectionId + "-" + id)]);
      change(5, true);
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
            "--venue-image": "url(" + mediaUrl("/venues/" + theme.id + ".webp") + ")",
            "--club": theme.primary,
            "--accent": theme.secondary,
          } as React.CSSProperties
        }
      >
        {club && (
          <VipLounge
            sky={experience === "sky"}
            skyboxIndex={skyboxIndex}
            fixture={active}
            key={active.id}
            design={design}
            base={active.base}
            blocks={blocks}
            sold={sold}
            original={{ block, seats: selected, preview }}
            offline={previewOnly || !session || stockId !== active.id}
            open={active.open}
            hold={!!hold}
            busy={busy}
            close={() => setExperience("seat")}
            ready={revealRoom}
            reserve={reserve}
          />
        )}
        <div className="theater">
          {stage !== 4 && stage !== 1 && stage !== 2 && (
            <div
              key={theme.id}
              className="backdrop"
              style={{ backgroundImage: "var(--venue-image)" }}
            />
          )}
          {stage === 4 && chosen && keepStadium && (
            <Scene
              key={m + "-" + block + "-" + code(chosen)}
              fixture={active.design}
              seat={chosen}
              blocks={blocks}
              walking={walk}
              ready={setControls}
            />
          )}
        </div>
        <div className="shade" />
        {stage !== 1 && stage !== 2 && !walk && !club && (
          <header>
            <button
              className="brand"
              aria-label={tr("WC 2030 MOROCCO home")}
              disabled={busy}
              onClick={() => change(0)}
            >
              <Brand />
            </button>

            <div className="actions">
              {session?.simulation ? <a className="simulationLink" href="/simulation">Sandbox</a> : <span className="demo">{tr("Demo")}</span>}
              <a className="glass groupsButton atlasLink" href="/stadiums">
                {tr("Stadiums")}
              </a>
              <a className="glass groupsButton" href="/groups">
                <Trophy size={17} aria-hidden="true" />
                {tr("Groups")}
              </a>
              <Light design={design} />
              {design >= 5 && <Visuals design={design} />}
              <LanguagePicker />
              {spring && user && (
                <button
                  aria-label={tr("Notifications")}
                  className="round glass bell"
                  onClick={() => {
                    void live.load().catch(() => {});
                    open("notifications");
                  }}
                >
                  <Bell size={18} />
                  {live.feed.unread > 0 && (
                    <b>{Math.min(99, live.feed.unread)}</b>
                  )}
                </button>
              )}
              {previewOnly ? (
                <button className="glass accountBtn retryOffice" onClick={() => void sync().catch(() => {})}>
                  {tr("Preview only · Retry booking")}
                </button>
              ) : spring && (
                <button
                  className="accountBtn glass"
                  aria-label={user ? user.name : tr("Sign in")}
                  disabled={busy}
                  onClick={() => open(user ? "profile" : "login")}
                >
                  <UserCircle size={17} />
                  <span>{user ? user.name : tr("Sign in")}</span>
                </button>
              )}
              {!previewOnly && <button
                className="glass my"
                aria-label={tr("My tickets")}
                disabled={busy}
                onClick={() => {
                  if (spring && !user) {
                    open("login");
                    return;
                  }
                  if (spring) sync().catch((e) => fail(e.message));
                  else void refresh();
                  showWallet(true);
                }}
              >
                <Ticket size={18} />
                {tr("My tickets")}
                {tickets.length > 0 && <b>{tickets.length}</b>}
              </button>}
              <button
                className="glass round expand"
                aria-label={full ? tr("Exit fullscreen") : tr("Fullscreen")}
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
        {keepStadium && (
          <section inert={club} className="content" key={"panel" + stage}>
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
                  <div className="switcher" role="group" aria-label={tr("Matches")}>
                    <div>
                      <button
                        className="round glass"
                        aria-label={tr("Previous match")}
                        onPointerEnter={() => previewPoster(nextIndex(m - 1))}
                        onClick={() => setMatch(nextIndex(m - 1))}
                      >
                        <ChevronLeft />
                      </button>
                      <button
                        className="round glass"
                        aria-label={tr("Next match")}
                        onPointerEnter={() => previewPoster(nextIndex(m + 1))}
                        onClick={() => setMatch(nextIndex(m + 1))}
                      >
                        <ChevronRight />
                      </button>
                    </div>
                  </div>
                  <div className="carousel">
                    {slides.map((i,slide) => {
                      const item = matches[i];
                      const half=Math.floor(slides.length/2);
                      const offset=(slide-currentSlide+slides.length+half)%slides.length-half;
                      return (
                        <button
                          className={
                            "fixture glass " + (offset === 0 ? "selected" : "")
                          }
                          key={i}
                          data-distant={Math.abs(offset) > 2 || undefined}
                          onPointerEnter={() => previewPoster(i)}
                          onFocus={() => previewPoster(i)}
                          style={{ "--offset": offset } as React.CSSProperties}
                          onClick={() => {
                            if (i === m) change(1);
                            else setMatch(i);
                          }}
                          aria-label={
                            (offset === 0
                              ? tr("Get tickets for ")
                              : tr("Select ")) +
                            tr(item.home) +
                            tr(" vs ") +
                            tr(item.away)
                          }
                          tabIndex={Math.abs(offset) > 1 ? -1 : 0}
                        >
                          <div className="cardtop">
                            <Pair m={i} />
                            <span>
                              {day(item)}, {item.year} · {item.time}
                            </span>
                          </div>
                          <strong>
                            <Match m={i} />
                          </strong>
                          <small>
                            <MapPin size={14} />
                            {item.place} · {tr(item.city)}
                          </small>
                          <div className="cardfoot">
                            <div>
                              {tr("From")} <b>{money(item.base)}</b>
                            </div>
                            {!offset ? (
                              <span className="primary">
                                <Ticket size={17} />{" "}
                                {item.open
                                  ? tr("Get tickets")
                                  : tr("Explore stadium")}
                              </span>
                            ) : (
                              <span className="pick">{tr("Select match")}</span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <div className="dots">
                    {slides.map((i) => (
                      <button
                        key={i}
                        aria-label={
                          tr("Show ") + tr(matches[i].home) + tr(" vs ") + tr(matches[i].away)
                        }
                        className={i === m ? "on" : ""}
                        onPointerEnter={() => previewPoster(i)}
                        onClick={() => setMatch(i)}
                      />
                    ))}
                  </div>
                </div>
                <div className="fanTools">
                  <a className="atlasExplore glass" href="/tournament">
                    <Trophy size={16}/>{tr("Tournament")}<ChevronRight size={17}/>
                  </a>
                  <a
                    className="atlasExplore glass"
                    href={profile ? "/stadiums/" + profile.id : "/stadiums"}
                  >
                    <MapPin size={17} />
                    {profile
                      ? tr("Stadium guide") + " · " + tr(active.city)
                      : tr("Explore Morocco’s six stadiums")}{" "}
                    <ChevronRight size={17} />
                  </a>
                </div>
                <section className="moroccoStory" aria-labelledby="story-title">
                  <div className="storyIntro">
                    <span className="storyEyebrow">
                      {tr("THE JOURNEY STARTS HERE")}
                    </span>
                    <h2 id="story-title">
                      {tr("More than a match.")} <br />
                      {tr("A whole country in play.")}
                    </h2>
                    <p>
                      {tr(
                        "From the first whistle to the last train home, discover a football journey shaped by Morocco and shared with the world.",
                      )}
                    </p>
                  </div>
                  <div className="storyGrid">
                    <article className="storyCard storyCities">
                      <span className="storyNumber">{tr("01 / THE HOST")}</span>
                      <h3>
                        {tr("One welcome.")} <br />
                        {tr("Many ways to feel it.")}
                      </h3>
                      <p>
                        {tr(
                          "Follow the Atlantic coast from Tangier to Agadir, or head inland to the medinas of Fès and Marrakech.",
                        )}
                      </p>
                      <div
                        className="cityChips"
                        aria-label={tr("Morocco host cities")}
                      >
                        {[
                          "Tangier",
                          "Rabat",
                          "Casablanca",
                          "Marrakech",
                          "Agadir",
                          "Fès",
                        ].map((city) => (
                          <span key={city}>{tr(city)}</span>
                        ))}
                      </div>
                    </article>
                    <article className="storyCard storyStadium">
                      <span className="storyNumber">
                        {tr("02 / YOUR SEAT")}
                      </span>
                      <h3>
                        {tr("Get closer")} <br />
                        {tr("before kickoff.")}
                      </h3>
                      <p>
                        {tr(
                          "Explore every section in 3D, preview the view from a seat, then follow its route from the gate to your row.",
                        )}
                      </p>
                      <button
                        className="storyLink"
                        onClick={() =>
                          window.scrollTo({ top: 0, behavior: "smooth" })
                        }
                      >
                        {tr("Find your seat")} <ChevronRight size={17} />
                      </button>
                    </article>
                    <article className="storyCard storySpirit">
                      <span className="storyNumber">
                        {tr("03 / THE SPIRIT")}
                      </span>
                      <h3>
                        {tr("Football brings")} <br />
                        {tr("the world together.")}
                      </h3>
                      <p>
                        {tr(
                          "New colours in the stands. New stories in the streets. One shared love of the beautiful game.",
                        )}
                      </p>
                      <div className="storyFlags" aria-hidden="true">
                        <Flag team="Morocco" />
                        {matches.slice(0, 6).map((match) => (
                          <Flag key={match.id} team={match.away} />
                        ))}
                      </div>
                    </article>
                  </div>
                  <footer className="storyFooter">
                    <span>
                      WC 2030 MOROCCO <i>·</i>{" "}
                      {tr("A fan-first vision for Morocco 2030")}
                    </span>
                    <span>
                      {tr("Independent concept demo")} <i>·</i>{" "}
                      {tr("Not an official ticketing service")}
                    </span>
                  </footer>
                </section>
              </>
            )}
            {stage === 2 && pair && (
              <Comparison
                choices={pair}
                choose={previewGroup}
                back={back}
                base={active.base}
                blocks={blocks}
                sold={sold}
                render={(q) => (
                  <Scene
                    fixture={active.design}
                    seat={q}
                    blocks={blocks}
                    walking={false}
                    ready={ignoreControls}
                  />
                )}
              />
            )}
            {stage === 1 && !adding && (
              <>
                {pinned && (
                  <button
                    className="comparePrompt glass"
                    onClick={() => previewGroup(pinned)}
                  >
                    <Columns2 size={16} />
                    {tr("Pick another seat to compare")} <X size={16} />
                  </button>
                )}
                <div className="seatTools">
                  <button
                    className="finderToggle glass"
                    aria-haspopup="dialog"
                    disabled={
                      stockId !== active.id || layout?.design !== design
                    }
                    onClick={() => showFinder(true)}
                  >
                    <SlidersHorizontal size={17} />
                    {tr("Find seats")}
                  </button>
                  {profile && (
                    <button
                      type="button"
                      className="clubGold vipLaunch glass"
                      disabled={
                        stockId !== active.id || layout?.design !== design
                      }
                      onClick={showRoom}
                    >
                      <Crown size={17} />
                      {tr("VIP lounge")}
                    </button>
                  )}
                  {profile && (
                    <button
                      className="glass vipLaunch skyLaunch"
                      disabled={stockId !== active.id || layout?.design !== design}
                      onClick={() => showSkybox()}
                    >
                      <Building2 size={17} /> {tr("Skyboxes")}
                    </button>
                  )}
                </div>
                {finder && stockId === active.id && (
                  <Finder
                    blocks={blocks}
                    base={active.base}
                    sold={sold}
                    prefs={prefs}
                    setPrefs={setPrefs}
                    choose={suggest}
                    compare={pinned ? undefined : compare}
                    close={() => showFinder(false)}
                  />
                )}
              </>
            )}
            {stage === 1 && spring && (
              <span className="stockSignal glass" data-online={!previewOnly && live.online}>
                {previewOnly ? tr("Preview only") : live.online ? tr("Live availability") : tr("Refreshing seats")}
              </span>
            )}
            {stage === 1 && (
              <Stadium
                key={active.id}
                fixture={active.design}
                base={active.base}
                blocks={blocks}
                sold={sold}
                view={stadiumView}
                selected={selected.map((i) => block + "-" + i)}
                onSeat={openSeat}
                onSkybox={profile && !adding && stockId === active.id && layout?.design === design
                  ? showSkybox : undefined}
                back={back}
              />
            )}
            {stage === 4 && chosen && walk && controls && (
              <button
                autoFocus
                className="walkSkip glass"
                onClick={controls.finish}
                aria-label={tr("Skip to seat")}
              >
                {tr("Skip")} <SkipForward size={16} aria-hidden="true" />
              </button>
            )}
            {stage === 4 && chosen && !walk && experience === "ticket" && (
              <FloatingPass>
                <div>
                  <Brand />
                  <b>
                    {premium ? "VIP · " : ""}
                    {tr("Preview")}
                  </b>
                </div>
                <h2>
                  <Match m={m} />
                </h2>
                <p>
                  {day(active)} · {active.time} · {active.place}
                </p>
                <div className="passLine">
                  <span>
                    {tr("Gate")} <bdi>{gateCode(block)}</bdi>
                  </span>
                  <span>
                    {tr("Section")} {block}
                  </span>
                  <strong>{tr(rows([code(chosen)]))}</strong>
                </div>
                <div>
                  <span>
                    {unavailable ? tr("Seat taken") : tr("Ticket preview")}
                  </span>
                  <strong>
                    {selected.length} × {money(cost(m, block, active.base))}
                  </strong>
                </div>
              </FloatingPass>
            )}
            {stage === 4 && chosen && !walk && !club && (
              <footer className="pointDock glass">
                <Effects
                  open={experience === "ticket"}
                  ticket={() =>
                    setExperience(experience === "ticket" ? "seat" : "ticket")
                  }
                  tour={profile && !busy ? showRoom : undefined}
                />
                <div className="pointIdentity">
                  <button
                    className="round glass"
                    disabled={busy}
                    onClick={back}
                    aria-label={tr("Back to seats")}
                    title={tr("Back to seats")}
                  >
                    <ChevronLeft />
                  </button>
                  <div>
                    <strong>{tr(rows([code(chosen)]))}</strong>
                    <small>
                      {tr("Section")} {block} · €{cost(m, block, active.base)}{" "}
                      {tr("per seat")}
                      {accessType(block, code(chosen)) && (
                        <> · {tr(accessType(block, code(chosen))!)}</>
                      )}
                      {profile && (
                        <>
                          {" "}
                          · {tr("Gate")} <bdi>{gateCode(block)}</bdi>
                        </>
                      )}
                    </small>
                  </div>
                  <button
                    className="walkStart"
                    title={tr(
                      accessType(block, code(chosen))
                        ? "Level route"
                        : "Walk from the gate to this seat",
                    )}
                    disabled={busy || !controls}
                    onClick={() => {
                      setExperience("seat");
                      controls?.start(block, setWalk);
                    }}
                  >
                    <Footprints size={16} aria-hidden="true" />
                    {accessType(block, code(chosen))
                      ? tr("Level route")
                      : tr("naviguate")}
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
                        aria-label={tr("Preview ") + tr(rows([id]))}
                      >
                        {i + 1}
                      </button>
                    ))}
                    <button
                      disabled={busy}
                      aria-label={tr("Remove this seat")}
                      title={tr("Remove this seat")}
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
                  <button
                    className="compareStart"
                    aria-label={tr("Compare views")}
                    title={tr("Compare views")}
                    disabled={busy}
                    onClick={() => {
                      stadiumView.current = null;
                      pin({ block, seats: selected, preview });
                      change(1);
                    }}
                  >
                    <Columns2 size={17} aria-hidden="true" />
                    <span>{tr("Compare views")}</span>
                  </button>
                  {!unavailable && selected.length < 6 && (
                    <button
                      className="more"
                      disabled={busy}
                      onClick={() => {
                        change(1);
                        add(true);
                      }}
                    >
                      {tr("Add seat")}
                    </button>
                  )}
                  <button
                    disabled={
                      busy ||
                      !session ||
                      previewOnly ||
                      (!hold && (unavailable || !active.open))
                    }
                    className="primary"
                    onClick={() => void reserve()}
                  >
                    {previewOnly ? tr("Booking offline") : busy
                      ? tr("Booking…")
                      : hold
                        ? tr("Resume checkout")
                        : !active.open
                          ? tr("Sales closed")
                          : unavailable
                            ? tr("Seat taken")
                            : tr("Book ") +
                              (selected.length > 1
                                ? selected.length + tr(" seats")
                                : tr("seat")) +
                              " · " +
                              money(subtotal)}
                  </button>
                </div>
              </footer>
            )}
            {stage === 5 && order && (
              <div className="success" data-issued={issued}>
                <h1>
                  <Check />
                  {tr("Reservation confirmed")}
                </h1>
                <Pass
                  key={order.booking}
                  order={order}
                  refresh={refresh}
                  transfer={(ref) => {
                    setTransfer(ref);
                    open("transfers");
                  }}
                />
                <div className="ticketActions">
                  <button className="glass" onClick={() => change(0)}>
                    {tr("Browse matches")}
                  </button>
                  <button className="primary" onClick={() => window.print()}>
                    <Printer size={18} />
                    {tr("Print ticket")}
                  </button>
                </div>
              </div>
            )}
          </section>
        )}
        {stage === 0 && spring && !previewOnly && !panel && !wallet && (
          <Assistant
            key={user?.id ?? "guest"}
            user={user}
            matches={matches}
            current={active}
            preview={previewAtlas}
            account={(support) => {
              if (!user) open("login");
              else if (support) open("support");
              else {
                void refresh();
                showWallet(true);
              }
            }}
          />
        )}
        {wallet && (
          <div className="overlay" onClick={() => showWallet(false)}>
            <div
              className="wallet glass"
              role="dialog"
              aria-modal="true"
              aria-label={tr("My tickets")}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="switcher">
                <h2>{tr("My tickets")}</h2>
                {session?.simulation && <a className="simulationLink" href="/simulation">Sandbox</a>}
                <button
                  className="round glass"
                  aria-label={tr("Close")}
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
                  {tr("Review held seats · €")}
                  {hold.amount}
                </button>
              )}
              {spring && user && (
                <button
                  className="glass walletAction"
                  onClick={() => {
                    showWallet(false);
                    open("payments");
                  }}
                >
                  <ReceiptText size={16} /> {tr("Payment history")}
                </button>
              )}
              {spring && user?.verified && (
                <button
                  className="glass walletAction"
                  onClick={() => {
                    showWallet(false);
                    setTransfer(undefined);
                    open("transfers");
                  }}
                >
                  <ArrowLeftRight size={16} /> {tr("Ticket transfers")}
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
                  {tr("Contact support")}
                </button>
              )}
              {!tickets.length ? (
                <div className="empty">
                  <Ticket size={40} />
                  <strong>{tr("No tickets yet")}</strong>
                  <p>{tr("Your demo bookings will appear here.")}</p>
                  <button
                    className="primary"
                    onClick={() => {
                      showWallet(false);
                      change(0);
                    }}
                  >
                    {tr("Browse matches")}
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
                        {tr("Section")} {t.block} · {tr(rows(t.seats))}
                      </small>
                    </button>
                  ))
              )}
            </div>
          </div>
        )}
        {spring &&
          !previewOnly &&
          (stage === 1 || stage === 4) &&
          active.open &&
          !panel &&
          !walk &&
          !hold &&
          !finder && (
            <MatchAccess
              key={active.id + "-" + user?.id}
              match={active}
              user={user}
              map={stage === 1 && !club}
              login={() => open(user ? "verifyCode" : "login")}
              exit={() => change(0)}
            />
          )}
        {panel && (
          <Office
            key={panel}
            panel={panel}
            live={live}
            transfer={transfer}
            refresh={refresh}
            wallet={() => {
              open(undefined);
              void refresh();
              showWallet(true);
            }}
            token={token}
            user={user}
            simulation={session?.simulation}
            googleClientId={session?.googleClientId}
            googleLinked={session?.googleLinked}
            matches={matches}
            orders={tickets}
            hold={hold}
            finish={finish}
            sync={sync}
            open={open}
            close={() => {
              setTransfer(undefined);
              open(undefined);
            }}
          />
        )}
        {error && (
          <button role="alert" onClick={() => fail("")} className="error">
            <AlertCircle />
            {tr(error)}
            <X size={15} />
          </button>
        )}
      </main>
    </Catalog.Provider>
  );
}
