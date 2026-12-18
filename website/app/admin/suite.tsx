"use client";
import { useState, useEffect, useRef, type ReactNode } from "react";
import { ArrowUpRight, RefreshCw, Minus, Plus, Scan } from "lucide-react";
import {
  type Cup,
  type Game,
  refName,
  when,
  result,
  zone,
} from "../../lib/cup";
import { api, type Fixture } from "../../lib/office";
import { flags } from "../../lib/team-flags";
import { loadLayout, gateCode } from "../../lib/designs";
import type { Run } from "../office";
import type { stadium } from "../../lib/stadium";
import "./suite.css";

type List = { matches: Fixture[] };
const count = (v: number) => v.toLocaleString("en-GB");
const money = (n: number) =>
  "€" + n.toLocaleString("en-GB", { maximumFractionDigits: 2 });
const pct = (n: number, total: number) =>
  total ? ((100 * n) / total).toFixed(1) + "%" : "—";
function title(f: Fixture) {
  return (
    (f.cup_no ? "#" + f.cup_no + " · " : "") +
    refName(f.home) +
    " vs " +
    refName(f.away) +
    " · " +
    f.city
  );
}
function matchName(matches: Fixture[], id: number) {
  const f = matches.find((m) => m.id === id);
  return f ? title(f) : "#" + id;
}
function Picker({
  matches,
  id,
  select,
  all = false,
}: List & { id: number; select: (n: number) => void; all?: boolean }) {
  return (
    <select
      aria-label="Match"
      value={id}
      onChange={(e) => select(+e.target.value)}
    >
      {all && <option value={-1}>All matches</option>}
      {matches.map((f) => (
        <option key={f.id} value={f.id}>
          {title(f)}
        </option>
      ))}
    </select>
  );
}
function Tiles({ items }: { items: [string, ReactNode][] }) {
  return (
    <div className="suiteTiles">
      {items.map(([key, value]) => (
        <div key={key}>
          <small>{key}</small>
          <strong>{typeof value === "number" ? count(value) : value}</strong>
        </div>
      ))}
    </div>
  );
}
function Grid({ columns, rows }: { columns: string[]; rows: ReactNode[][] }) {
  return (
    <div className="operatorGrid">
      <table>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((cell, j) => (
                <td key={j}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <p>No activity for this selection.</p>}
    </div>
  );
}
function useReport<T>(url: string, ms = 0) {
  const [state, set] = useState<{ url: string; value: T; time: Date }>();
  const [error, fail] = useState("");
  const [cycle, reload] = useState(0);
  useEffect(() => {
    let active = true;
    let timer: number;
    async function refresh() {
      try {
        const value = await api<T>(url);
        if (active) {
          set({ url, value, time: new Date() });
          fail("");
        }
      } catch (e) {
        if (active) fail((e as Error).message);
      } finally {
        if (active && ms) timer = window.setTimeout(refresh, ms);
      }
    }
    void refresh();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [url, cycle, ms]);
  const data = state?.url === url ? state.value : undefined;
  const status = (
    <div className="reportStatus">
      {error ? (
        <p role="alert">{error}</p>
      ) : (
        <small>
          {data
            ? "Updated " +
              state?.time.toLocaleTimeString() +
              (ms ? " · Every " + ms / 1000 + "s" : "")
            : "Loading…"}
        </small>
      )}
      <button onClick={() => reload((v) => v + 1)}>
        <RefreshCw size={15} /> Refresh
      </button>
    </div>
  );
  return { data, status, refresh: () => reload((v) => v + 1) };
}

function ScoreForm({
  g,
  save,
}: {
  g: Game;
  save: (score: Record<string, number | null>) => void;
}) {
  const [a, setA] = useState(g.hg?.toString() ?? ""),
    [b, setB] = useState(g.ag?.toString() ?? "");
  const shootout = !g.pool && !!a && !!b && +a === +b;
  return (
    <form
      className="scoreForm"
      onSubmit={(e) => {
        e.preventDefault();
        const values = new FormData(e.currentTarget);
        save({
          hg: +a,
          ag: +b,
          hp: shootout ? Number(values.get("hp")) : null,
          ap: shootout ? Number(values.get("ap")) : null,
        });
      }}
    >
      <div className="scoreTeams">
        {[g.home, g.away].map((name, i) => (
          <label key={i}>
            <span>
              {flags[name]} {name}
            </span>
            <input
              aria-label={name + " goals"}
              required
              type="number"
              min={0}
              max={99}
              value={i ? b : a}
              onChange={(e) => (i ? setB : setA)(e.target.value)}
            />
          </label>
        ))}
        {shootout &&
          ["hp", "ap"].map((k, i) => (
            <label key={k}>
              Penalties · {i ? g.away : g.home}
              <input
                required
                type="number"
                min={0}
                max={99}
                name={k}
                defaultValue={(i ? g.ap : g.hp) ?? ""}
              />
            </label>
          ))}
      </div>
      <div className="officeTools">
        <button className="primary">
          {g.hg === null ? "Publish result" : "Correct result"}
        </button>
        {g.hg !== null && (
          <button
            type="button"
            onClick={() => {
              if (confirm("Clear this result and recalculate progression?"))
                save({ hg: null, ag: null, hp: null, ap: null });
            }}
          >
            Clear result
          </button>
        )}
      </div>
    </form>
  );
}
export function TournamentDesk({ run }: { run: Run }) {
  const [cup, set] = useState<Cup>(),
    [number, pick] = useState(1),
    [stage, filter] = useState(""),
    [message, tell] = useState("");
  async function reload() {
    set(await api<Cup>("tournament"));
  }
  useEffect(() => {
    void run(reload);
  }, []);
  if (!cup) return <button onClick={() => run(reload)}>Load tournament</button>;
  const teams = Object.values(cup.tables).flat(),
    played = cup.games.filter((g) => g.hg !== null).length;
  const list = cup.games.filter(
    (g) => !stage || g.stage === stage || g.pool === stage,
  );
  const game = list.find((g) => g.number === number) ?? list[0];
  function save(path: string, body: object) {
    void run(async () => {
      tell("");
      const next = await api<Cup>("admin/tournament/" + path, {
        ...body,
        revision: cup!.revision,
      });
      set(next);
      tell(
        path === "score"
          ? "Result saved. Standings and bracket updated."
          : "Draw updated.",
      );
    });
  }
  return (
    <>
      <Tiles
        items={[
          ["Teams", teams.length],
          ["Played", played + " / 104"],
          ["Qualified", teams.filter((t) => t.qualified).length + " / 32"],
          ["Champion", cup.champion ?? "Undecided"],
        ]}
      />
      <div className="officeTools">
        <a className="officeLink" href="/tournament">
          Calendar <ArrowUpRight size={15} />
        </a>
        <a className="officeLink" href="/tournament/bracket">
          Bracket <ArrowUpRight size={15} />
        </a>
        <button onClick={() => run(reload)}>Refresh</button>
      </div>
      <div className="reportFilters">
        <label>
          Group or round
          <select
            value={stage}
            onChange={(e) => {
              filter(e.target.value);
              tell("");
            }}
          >
            <option value="">All matches</option>
            {Object.keys(cup.tables).map((p) => (
              <option key={p} value={p}>
                Group {p}
              </option>
            ))}
            {[...new Set(cup.games.map((g) => g.stage))].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label>
          Match
          <select
            value={game.number}
            onChange={(e) => {
              pick(+e.target.value);
              tell("");
            }}
          >
            {list.map((g) => (
              <option key={g.number} value={g.number}>
                #{g.number} · {refName(g.home)} vs {refName(g.away)} {result(g)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <section className="officeBox">
        <div className="deskLine">
          <strong>
            #{game.number} · {game.pool ? "Group " + game.pool : game.stage}
          </strong>
          <a
            className="officeLink"
            href={"/admin/matches?fixture=" + game.fixture}
          >
            Edit schedule & sales ↗
          </a>
        </div>
        <p>
          {when(game)} · {game.place} · {game.city}
        </p>
        {game.ready ? (
          <ScoreForm
            key={game.number + "-" + cup.revision}
            g={game}
            save={(score) => save("score", { number: game.number, ...score })}
          />
        ) : (
          <p>
            {refName(game.home)} vs {refName(game.away)} · Waiting for
            qualification.
          </p>
        )}
        {message && <p role="status">{message}</p>}
        <small>
          Publishing closes sales. A correction cannot replace teams with active
          tickets or a recorded result.
        </small>
      </section>
      <details className="drawEditor">
        <summary>Manage the 12 groups</summary>
        {!played ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const v = new FormData(e.currentTarget);
              save("swap", { first: v.get("first"), second: v.get("second") });
            }}
          >
            <p>Swap two draw positions. Each team keeps three group matches.</p>
            <div className="reportFilters">
              {["first", "second"].map((key, i) => (
                <label key={key}>
                  {i ? "Second team" : "First team"}
                  <select name={key} defaultValue={teams[i * 4].team.code}>
                    {teams.map(({ team: t }) => (
                      <option value={t.code} key={t.code}>
                        {t.pool}
                        {t.seed} · {t.name}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <button>Swap teams</button>
          </form>
        ) : (
          <p>Draw locked after the first result.</p>
        )}
        <Grid
          columns={["Group", "Teams"]}
          rows={Object.entries(cup.tables).map(([p, group]) => [
            p,
            group.map((t) => t.team.name).join(" · "),
          ])}
        />
      </details>
      <h3>Results and fixtures</h3>
      <Grid
        columns={["No.", "Stage", "Home", "Away", "Score", "Kickoff"]}
        rows={list.map((g) => [
          <button
            onClick={() => {
              pick(g.number);
              tell("");
              window.scrollTo(0, 0);
            }}
          >
            #{g.number}
          </button>,
          g.pool || g.stage,
          refName(g.home),
          refName(g.away),
          result(g) || "—",
          when(g),
        ])}
      />
    </>
  );
}

type Sale = {
  day: string;
  method: string;
  fixture: number;
  orders: number;
  declined: number;
  gross: number;
  refunded: number;
  sold: number;
  returned: number;
};
function total(rows: Sale[]) {
  return rows.reduce(
    (s, v) => ({
      orders: s.orders + v.orders,
      declined: s.declined + v.declined,
      gross: s.gross + v.gross,
      refunded: s.refunded + v.refunded,
      sold: s.sold + v.sold,
      returned: s.returned + v.returned,
    }),
    { orders: 0, declined: 0, gross: 0, refunded: 0, sold: 0, returned: 0 },
  );
}
function by(rows: Sale[], key: "day" | "method" | "fixture") {
  const groups = new Map<string, Sale[]>();
  for (const r of rows) {
    const id = String(r[key]);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id)!.push(r);
  }
  return Array.from(groups, ([id, items]) => ({ id, ...total(items) }));
}
export function Sales({ matches }: List) {
  const day = (offset: number) =>
    new Date(Date.now() + offset * 86400000).toLocaleDateString("sv-SE", {
      timeZone: zone,
    });
  const [from, start] = useState(day(-29)),
    [to, end] = useState(day(0)),
    [id, select] = useState(-1),
    [method, filter] = useState("");
  const { data, status } = useReport<Sale[]>(
    "admin/sales?from=" + (from || day(-29)) + "&to=" + (to || day(0)),
  );
  const rows = (data || []).filter(
    (r) => (id < 0 || id === r.fixture) && (!method || r.method === method),
  );
  const t = total(rows),
    days = by(rows, "day"),
    max = Math.max(1, ...days.flatMap((d) => [d.gross, d.refunded]));
  const [dimension, setDimension] = useState<"method" | "fixture" | "day">(
    "fixture",
  );
  return (
    <>
      {status}
      <div className="reportFilters">
        <label>
          From
          <input
            type="date"
            value={from}
            max={to}
            onChange={(e) => start(e.target.value || day(-29))}
          />
        </label>
        <label>
          Through
          <input
            type="date"
            value={to}
            min={from}
            onChange={(e) => end(e.target.value || day(0))}
          />
        </label>
        <label>
          Payment method
          <select value={method} onChange={(e) => filter(e.target.value)}>
            <option value="">All methods</option>
            {["VISA", "MASTERCARD", "PAYPAL"].map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
      </div>
      <Picker {...{ matches, id, select }} all />
      <Tiles
        items={[
          ["Net sales", money(t.gross - t.refunded)],
          ["Gross", money(t.gross)],
          ["Refunds", money(t.refunded)],
          ["Orders", t.orders],
          ["Tickets sold", t.sold],
          ["Returned", t.returned],
          ["Avg. order", t.orders ? money(t.gross / t.orders) : "—"],
          ["Approval rate", pct(t.orders, t.orders + t.declined)],
        ]}
      />
      <h3>Daily sales and refunds</h3>
      <small>
        Simulated payments · Moroccan dates · Refunds count on the day issued.
      </small>
      <div className="salesChart">
        {days.map((d) => (
          <div key={d.id}>
            <span>{d.id}</span>
            <div>
              <i style={{ width: (100 * d.gross) / max + "%" }} />
              <i style={{ width: (100 * d.refunded) / max + "%" }} />
            </div>
            <b>
              {money(d.gross)} / {money(d.refunded)}
            </b>
          </div>
        ))}
        {!days.length && <p>No transactions during this period.</p>}
      </div>
      <div className="officeTools">
        {(["fixture", "method", "day"] as const).map((d) => (
          <button
            aria-pressed={d === dimension}
            key={d}
            onClick={() => setDimension(d)}
          >
            By {d}
          </button>
        ))}
      </div>
      <Grid
        columns={[
          "Breakdown",
          "Orders",
          "Declines",
          "Tickets",
          "Refunds",
          "Net",
        ]}
        rows={by(rows, dimension).map((r) => [
          dimension === "fixture" ? matchName(matches, +r.id) : r.id,
          r.orders,
          r.declined,
          r.sold,
          money(r.refunded),
          money(r.gross - r.refunded),
        ])}
      />
    </>
  );
}

type Agent = {
  agent: string;
  topic: string;
  total: number;
  resolved: number;
  urgent: number;
  awaiting: number;
  overdue: number;
  response: number | null;
  resolution: number | null;
};
const duration = (n: number | null) =>
  n === null ? "—" : n < 60 ? n + " min" : (n / 60).toFixed(1) + " h";
export function Service() {
  const { data, status } = useReport<Agent[]>("admin/service", 30000);
  const rows = data || [],
    sum = (k: "total" | "resolved" | "urgent" | "awaiting" | "overdue") =>
      rows.reduce((n, r) => n + r[k], 0);
  return (
    <>
      {status}
      <Tiles
        items={[
          ["Requests", sum("total")],
          ["Resolved", pct(sum("resolved"), sum("total"))],
          ["Awaiting reply", sum("awaiting")],
          ["Open over 24h", sum("overdue")],
        ]}
      />
      <div className="deskLine">
        <h3>Agent performance</h3>
        <a className="officeLink" href="/admin/support">
          Inbox · {sum("urgent")} priority
        </a>
      </div>
      <Grid
        columns={[
          "Agent",
          "Topic",
          "Total",
          "Resolved",
          "Awaiting",
          "First reply",
          "Resolution",
        ]}
        rows={rows.map((a) => [
          a.agent,
          a.topic,
          a.total,
          a.resolved,
          a.awaiting,
          duration(a.response),
          duration(a.resolution),
        ])}
      />
      <small>
        All requests by current assignee and Atlas category. Reply and
        resolution times are averages for cases that reached each milestone.
      </small>
    </>
  );
}

type Room = {
  id: number;
  room_limit: number;
  waiting: number;
  inside: number;
  watching: number;
};
export function Traffic({
  matches,
  run,
  sync,
}: List & { run: Run; sync: () => Promise<void> }) {
  const [id, select] = useState(matches[0].id),
    [message, tell] = useState("");
  const { data, status, refresh } = useReport<Room[]>("admin/rooms", 5000);
  const r = data?.find((m) => m.id === id);
  return (
    <>
      {status}
      <Picker
        {...{ matches, id }}
        select={(id) => {
          select(id);
          tell("");
        }}
      />
      {r && (
        <>
          <Tiles
            items={[
              ["In queue", r.waiting],
              ["Admitted", r.inside],
              ["Capacity", r.room_limit || "Off"],
              ["Waitlist", r.watching],
            ]}
          />
          <form
            key={id + "-" + r.room_limit}
            onSubmit={(e) => {
              e.preventDefault();
              const places = Number(
                new FormData(e.currentTarget).get("places"),
              );
              void run(async () => {
                await api("admin/rooms", { fixture: id, places });
                refresh();
                await sync();
                tell(
                  places ? "Admission limit saved." : "Waiting room disabled.",
                );
              });
            }}
          >
            <label>
              Concurrent reservation places
              <input
                name="places"
                type="number"
                required
                defaultValue={r.room_limit}
                min="0"
                max="5000"
              />
            </label>
            <small>
              Use 0 to disable the queue. Admissions last ten minutes or until a
              hold is placed. Reducing capacity honours existing admissions.
            </small>
            <button className="primary">Save waiting room</button>
            {message && <p role="status">{message}</p>}
          </form>
        </>
      )}
      <h3>Active rooms and waitlists</h3>
      <Grid
        columns={["Match", "Inside", "Waiting", "Watching"]}
        rows={(data || [])
          .filter((x) => x.room_limit || x.watching)
          .map((x) => [
            <button
              onClick={() => {
                select(x.id);
                tell("");
              }}
            >
              {matchName(matches, x.id)}
            </button>,
            x.inside,
            x.waiting,
            x.watching,
          ])}
      />
      <small>
        Fans can join the ticket waitlist on the stadium map for an in-app alert
        when a ticket or hold is released. Alerts do not reserve seats.
      </small>
    </>
  );
}
type Sector = {
  block: number;
  capacity: number;
  sellable: number;
  sold: number;
  held: number;
  admitted: number;
  recent: number;
  latest: string | null;
};
type EntryData = {
  sections: Sector[];
  arrivals: { minute: string; arrivals: number }[];
};
const palette = ["#415888", "#29cbff", "#20edb0", "#ffc247", "#ff405b"];
function Heat({ design, rows }: { design: number; rows: Sector[] }) {
  const [metric, measure] = useState<"sold" | "admitted">("admitted");
  const [block, inspect] = useState(0),
    [error, fail] = useState(""),
    [ready, show] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null),
    overlay = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<Awaited<ReturnType<typeof stadium>>>(undefined);
  const previous = useRef(rows);
  const [changes, note] = useState<
    { block: number; sold: number; admitted: number }[]
  >([]);
  useEffect(() => {
    const before = new Map(previous.current.map((s) => [s.block, s]));
    previous.current = rows;
    note(
      rows
        .map((s) => {
          const old = before.get(s.block) ?? s;
          return {
            block: s.block,
            sold: s.sold - old.sold,
            admitted: s.admitted - old.admitted,
          };
        })
        .filter((s) => s.sold || s.admitted),
    );
  }, [rows]);
  useEffect(() => {
    renderer.current?.activity(
      changes.filter((s) => s[metric]).map((s) => s.block),
    );
  }, [changes, metric, ready]);
  const latest = changes.filter((s) => s[metric]);
  const key = JSON.stringify(
    Object.fromEntries(
      rows.map((x) => [
        x.block,
        x[metric]
          ? Math.min(4, 1 + Math.floor((4 * x[metric]) / x.capacity))
          : 0,
      ]),
    ),
  );
  const bands = useRef(key);
  useEffect(() => {
    bands.current = key;
    renderer.current?.availability([], JSON.parse(key));
  }, [key]);
  useEffect(() => {
    const ctrl = new AbortController(),
      { signal } = ctrl;
    async function load() {
      const [lib, blocks] = await Promise.all([
        import("../../lib/stadium"),
        loadLayout(design, signal),
      ]);
      if (signal.aborted || !canvas.current || !overlay.current) return;
      const el = canvas.current;
      const view = await lib.stadium(
        el,
        lib.indexSeats(blocks, []),
        lib.initial(el.clientWidth < el.clientHeight),
        [],
        signal,
        (s) => inspect(s.b),
        () => {},
        overlay.current,
        (sel) => {
          if (sel) inspect(sel.b);
        },
        design,
        undefined,
        { palette, bands: JSON.parse(bands.current) },
      );
      if (signal.aborted || !view) return;
      renderer.current = view;
      view.availability([], JSON.parse(bands.current));
      show(true);
    }
    void load().catch((e) => {
      if (!signal.aborted) fail(e.message);
    });
    return () => {
      ctrl.abort();
      renderer.current = undefined;
    };
  }, [design]);
  const active =
    rows.find((s) => s.block === block) ??
    rows.reduce((a, b) => (a[metric] >= b[metric] ? a : b));
  return (
    <section className="heatPanel">
      <div className="deskLine">
        <h3>3D occupancy</h3>
        <div className="officeTools">
          {(["admitted", "sold"] as const).map((m) => (
            <button
              key={m}
              aria-pressed={metric === m}
              onClick={() => measure(m)}
            >
              {m === "sold" ? "Sold" : "Checked in"}
            </button>
          ))}
        </div>
      </div>
      <small role="status" className="heatChanges">
        {latest.length
          ? (metric === "sold" ? "Sold" : "Checked in") +
            " · " +
            latest
              .slice(0, 3)
              .map(
                (s) =>
                  "Section " +
                  s.block +
                  " " +
                  (s[metric] > 0 ? "+" : "") +
                  s[metric],
              )
              .join(" · ") +
            (latest.length > 3 ? " · " + (latest.length - 3) + " more" : "")
          : "White outlines mark sections with changes since the last refresh."}
      </small>
      <div className="heatCanvas">
        <canvas ref={canvas} aria-label="3D section occupancy" />
        <canvas aria-hidden ref={overlay} />
        {!ready && <p>{error || "Loading stadium…"}</p>}
        <div className="heatTools">
          {(
            [
              [Plus, "Zoom in", 1.35],
              [Minus, "Zoom out", 0.74],
              [Scan, "Reset camera", 0],
            ] as const
          ).map(([Icon, label, factor]) => (
            <button
              key={label}
              aria-label={label}
              onClick={() =>
                factor
                  ? renderer.current?.zoom(factor)
                  : renderer.current?.reset()
              }
            >
              <Icon size={18} />
            </button>
          ))}
        </div>
      </div>
      <div className="heatKey">
        {["Empty", "<25%", "25–49%", "50–74%", "75–100%"].map((bin, i) => (
          <span key={bin}>
            <i style={{ background: palette[i] }} />
            {bin}
          </span>
        ))}
      </div>
      <div className="deskLine">
        <strong>
          Section {active.block} · Gate {gateCode(active.block)}
        </strong>
        <span>
          {count(active[metric])} / {count(active.capacity)} ·{" "}
          {pct(active[metric], active.capacity)}
        </span>
      </div>
      <small>
        Hover or tap a section to inspect it. Drag to orbit. Colours show the
        share of physical seats.
      </small>
    </section>
  );
}
export function Attendance({ matches, pinned }: List & { pinned?: number }) {
  const [selected, select] = useState(
    () =>
      matches.find(
        (m) =>
          m.id === Number(new URLSearchParams(location.search).get("fixture")),
      )?.id ?? matches[0].id,
  );
  const id = pinned ?? selected,
    [query, search] = useState("");
  const { data, status } = useReport<EntryData>(
    "admin/attendance?fixture=" + id,
    5000,
  );
  const rows = data?.sections || [],
    f = matches.find((m) => m.id === id);
  const sum = (k: "capacity" | "sold" | "held" | "admitted" | "recent") =>
    rows.reduce((n, s) => n + s[k], 0);
  const sold = sum("sold"),
    entered = sum("admitted"),
    volume = data?.arrivals || [];
  const entries = new Map(
    volume.map((r) => [Math.floor(Date.parse(r.minute) / 60000), r.arrivals]),
  );
  const peak = Math.max(1, ...entries.values());
  const gates = rows
    .filter((s) =>
      (gateCode(s.block) + " " + s.block).includes(query.trim().toUpperCase()),
    )
    .sort(
      (a, b) => b.sold - a.sold || b.admitted - a.admitted || a.block - b.block,
    );
  return (
    <>
      {status}
      {!pinned && (
        <Picker
          {...{ matches, id }}
          select={(x) => {
            select(x);
            search("");
          }}
        />
      )}
      {rows.length > 0 && f && (
        <>
          <Tiles
            items={[
              ["Checked in", entered],
              ["Expected", sold],
              ["Still to arrive", sold - entered],
              ["Admission rate", pct(entered, sold)],
              ["Last 15 min", sum("recent")],
              ["Held", sum("held")],
              ["Capacity", sum("capacity")],
              ["Sold share", pct(sold, sum("capacity"))],
            ]}
          />
          {pinned && <Heat key={id} design={f.design} rows={rows} />}
          <h3>Arrivals · last hour</h3>
          <div className="arrivalBars">
            {Array.from({ length: 60 }, (_, i) => {
              const minute = Math.floor(Date.now() / 60000) - 59 + i;
              const n = entries.get(minute) || 0;
              return (
                <i
                  key={minute}
                  title={
                    new Date(minute * 60000).toLocaleTimeString() + " · " + n
                  }
                  style={{
                    height: Math.max(3, (100 * n) / peak) + "%",
                    opacity: n ? 1 : 0.25,
                  }}
                />
              );
            })}
          </div>
          <small>
            {count(volume.reduce((n, r) => n + r.arrivals, 0))} admissions in
            the last hour · One bar per minute
          </small>
          {!pinned && <Heat key={id} design={f.design} rows={rows} />}
          <div className="deskLine">
            <h3>Admissions by assigned gate</h3>
            <input
              aria-label="Find a gate or section"
              placeholder="Gate or section"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </div>
          <Grid
            columns={[
              "Gate",
              "Section",
              "Sellable",
              "Held",
              "Sold",
              "Checked in",
              "Rate",
              "Last 15 min",
              "Last scan",
            ]}
            rows={gates.map((s) => [
              gateCode(s.block),
              s.block,
              s.sellable,
              s.held,
              s.sold,
              s.admitted,
              pct(s.admitted, s.sold),
              s.recent,
              s.latest ? new Date(s.latest).toLocaleString() : "—",
            ])}
          />
          <small>
            Admissions use the gate printed on each scanned ticket. The scanner
            does not record a physical turnstile.
          </small>
        </>
      )}
    </>
  );
}
