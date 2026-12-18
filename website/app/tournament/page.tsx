"use client";
import { useState, useEffect, useRef } from "react";
import {
  ArrowUpRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  GitFork,
  MapPin,
  Trophy,
  Ticket,
  Users,
} from "lucide-react";
import {
  type Cup,
  type Game,
  type Row,
  refName,
  when,
  result,
  cupDate,
  zone,
} from "../../lib/cup";
import { flags } from "../../lib/team-flags";
import { api } from "../../lib/office";
import { useLanguage, LanguageProvider, LanguagePicker } from "../language";
import { venueFor } from "../../lib/designs";
import Predictions from "../predictions";
import Brand from "../brand";
import Light from "../light";
import "../matchday.css";
import "../groups/groups.css";
import "./tournament.css";

function Country({ cup, name }: { cup: Cup; name: string }) {
  const { tr } = useLanguage();
  const team = Object.values(cup.tables)
    .flat()
    .find((t) => t.team.name === name)?.team;
  if (!team) return <span className="cupMuted">{refName(name, tr)}</span>;
  return (
    <a className="country" href={"/teams/" + team.code}>
      <span className="teamFlag" aria-hidden>
        {flags[name]}
      </span>
      {tr(name)}
    </a>
  );
}

function Table({
  pool,
  rows,
  full = false,
}: {
  pool: string;
  rows: Row[];
  full?: boolean;
}) {
  const { tr } = useLanguage();
  return (
    <article className="groupCard">
      {pool !== "3" && (
        <h2>
          <a href={"/tournament/groups?group=" + pool}>
            {tr("Group")} {pool} <ArrowUpRight size={17} />
          </a>
        </h2>
      )}
      <table>
        <thead>
          <tr>
            <th>{tr("Team")}</th>
            {(full
              ? ["P", "W", "D", "L", "GF", "GA", "GD", "Pts"]
              : ["P", "GD", "Pts"]
            ).map((s) => (
              <th key={s}>{tr(s)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.team.code} className={r.qualified ? "through" : ""}>
              <td>
                <a className="country" href={"/teams/" + r.team.code}>
                  <small>{r.qualified ? "Q" : i + 1}</small>
                  <span className="teamFlag">{flags[r.team.name]}</span>
                  {tr(r.team.name)}
                </a>
              </td>
              <td>{r.played}</td>
              {full && (
                <>
                  <td>{r.wins}</td>
                  <td>{r.draws}</td>
                  <td>{r.losses}</td>
                  <td>{r.gf}</td>
                  <td>{r.ga}</td>
                </>
              )}
              <td>
                {r.gd > 0 ? "+" : ""}
                {r.gd}
              </td>
              <td>
                <strong>{r.points}</strong>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </article>
  );
}
function GameRow({ cup, g }: { cup: Cup; g: Game }) {
  const { tr, locale } = useLanguage();
  return (
    <article className="cupGame" id={"match-" + g.number}>
      <div className="cupTime">
        <small>
          #{g.number} · {g.pool ? tr("Group") + " " + g.pool : tr(g.stage)}
        </small>
        <strong>{when(g, locale)}</strong>
      </div>
      <div className="cupPair">
        <Country cup={cup} name={g.home} />
        <b>{result(g) || tr("vs")}</b>
        <Country cup={cup} name={g.away} />
      </div>
      <a className="cupSite" href={"/stadiums/" + venueFor(g.design)?.id}>
        <MapPin size={14} />
        {tr(g.city)}
      </a>
      {g.open ? (
        <a className="cupBuy" href={"/?fixture=" + g.fixture}>
          <Ticket size={16} />
          {tr("Tickets")} · €{g.base}+
        </a>
      ) : (
        <span className="cupMuted">
          {tr(
            g.hg !== null
              ? "Full time"
              : g.ready
                ? "Sales closed"
                : "Awaiting teams",
          )}
        </span>
      )}
    </article>
  );
}
function Games({ cup, list }: { cup: Cup; list: Game[] }) {
  const { tr } = useLanguage();
  return (
    <div className="cupGames">
      {!list.length && <p>{tr("No matches for these filters.")}</p>}
      {list.map((g) => (
        <GameRow key={g.number} cup={cup} g={g} />
      ))}
    </div>
  );
}
function Calendar({ cup }: { cup: Cup }) {
  const { tr, locale } = useLanguage();
  const [day, pick] = useState(""),
    [stage, round] = useState(""),
    [city, venue] = useState(""),
    [team, choose] = useState(""),
    [open, only] = useState(false);
  const all = cup.games
    .slice()
    .sort((a, b) => a.kickoff.localeCompare(b.kickoff));
  const matching = all.filter(
    (g) =>
      (!city || g.city === city) &&
      (!team || [g.home, g.away].includes(team)) &&
      (!stage || stage === g.stage) &&
      (!open || g.open),
  );
  const days = [...new Set(matching.map(cupDate))];
  const games = matching.filter((g) => !day || day === cupDate(g));
  const strip = useRef<HTMLDivElement>(null);
  function select(
    label: string,
    values: string[],
    value: string,
    update: (v: string) => void,
  ) {
    return (
      <select
        aria-label={tr(label)}
        value={value}
        onChange={(e) => {
          update(e.target.value);
          pick("");
        }}
      >
        <option value="">{tr(label)}</option>
        {values.map((v) => (
          <option key={v} value={v}>
            {tr(v)}
          </option>
        ))}
      </select>
    );
  }
  return (
    <>
      <div className="cupFilters">
        {select(
          "All teams",
          Object.values(cup.tables)
            .flat()
            .map((t) => t.team.name)
            .sort(),
          team,
          choose,
        )}
        {select(
          "All rounds",
          [...new Set(all.map((g) => g.stage))],
          stage,
          round,
        )}
        {select(
          "All cities",
          [...new Set(all.map((g) => g.city))].sort(),
          city,
          venue,
        )}
        <label>
          <input
            type="checkbox"
            checked={open}
            onChange={(e) => {
              only(e.target.checked);
              pick("");
            }}
          />
          {tr("On sale")}
        </label>
        <button
          onClick={() => {
            round("");
            choose("");
            pick("");
            venue("");
            only(false);
          }}
        >
          {tr("Reset")}
        </button>
      </div>
      <div className="dateRail">
        <button
          aria-label={tr("Previous dates")}
          onClick={() =>
            strip.current?.scrollBy({
              left: document.dir === "rtl" ? 400 : -400,
              behavior: "smooth",
            })
          }
        >
          <ChevronLeft />
        </button>
        <div ref={strip} dir="ltr">
          <button aria-pressed={!day} onClick={() => pick("")}>
            <CalendarDays size={19} />
            {tr("All dates")}
          </button>
          {days.map((d) => {
            const dt = new Date(d + "T12:00:00Z");
            return (
              <button
                key={d}
                aria-pressed={d === day}
                onClick={() => pick(day === d ? "" : d)}
              >
                <small>
                  {dt.toLocaleDateString(locale, {
                    timeZone: zone,
                    weekday: "short",
                  })}
                </small>
                {dt.toLocaleDateString(locale, {
                  timeZone: zone,
                  day: "numeric",
                  month: "short",
                })}
              </button>
            );
          })}
        </div>
        <button
          aria-label={tr("Next dates")}
          onClick={() =>
            strip.current?.scrollBy({
              left: document.dir === "rtl" ? -400 : 400,
              behavior: "smooth",
            })
          }
        >
          <ChevronRight />
        </button>
      </div>
      <h2 className="cupCount">
        {games.length} {tr("matches")} <small>{tr("Morocco local time")}</small>
      </h2>
      <Games cup={cup} list={games} />
    </>
  );
}

function Bracket({ cup }: { cup: Cup }) {
  const { tr, locale } = useLanguage();
  const [n, select] = useState(73);
  const selected = cup.games[n - 1];
  const cols = [73, 89, 97, 101, 104];
  const parent = (i: number) =>
    i >= 103 ? 0 : i > 100 ? 104 : Math.floor((i + 105) / 2);
  const path = new Set<number>();
  for (let i = n; i; i = parent(i)) path.add(i);
  const rail = useRef<HTMLDivElement>(null);
  const focus = (id: number) => {
    select(id);
    document.getElementById("tie-" + id)?.scrollIntoView({
      behavior: "smooth",
      inline: "center",
      block: "center",
    });
  };
  function tie(g: Game) {
    return (
      <button
        key={g.number}
        id={"tie-" + g.number}
        className={"cupTie" + (path.has(g.number) ? " path" : "")}
        aria-pressed={n === g.number}
        onClick={() => {
          select(g.number);
          if ((rail.current?.getBoundingClientRect().top ?? 0) < 120)
            document
              .querySelector(".bracketInfo")
              ?.scrollIntoView({ block: "start", behavior: "smooth" });
        }}
      >
        <small>
          #{g.number} · {g.number === 103 ? tr("Third place") : when(g, locale)}
        </small>
        {[g.home, g.away].map((name, i) => (
          <span key={i}>
            <span>
              {flags[name]} {refName(name, tr)}
            </span>
            <b>
              {i ? g.ag : g.hg}
              {g.hp !== null && " (" + (i ? g.ap : g.hp) + ")"}
            </b>
          </span>
        ))}
      </button>
    );
  }
  return (
    <>
      <div className="cupFilters">
        {[...cols, 103].map((i) => (
          <button
            key={i}
            aria-pressed={selected.stage === cup.games[i - 1].stage}
            onClick={() => focus(i)}
          >
            {tr(cup.games[i - 1].stage)}
          </button>
        ))}
      </div>
      <section className="bracketInfo">
        <GameRow g={selected} cup={cup} />
        <div>
          {[selected.home_ref, selected.away_ref]
            .filter((k) => /^[WL]/.test(k))
            .map((k) => (
              <button key={k} onClick={() => focus(+k.slice(1))}>
                ← {refName(k, tr)}
              </button>
            ))}
          {parent(n) > 0 && (
            <button onClick={() => focus(parent(n))}>
              {tr("Winner")} → #{parent(n)}
            </button>
          )}
          {(n === 101 || n === 102) && (
            <button onClick={() => focus(103)}>{tr("Loser")} → #103</button>
          )}
        </div>
      </section>
      <div className="cupBracket" dir="ltr" ref={rail}>
        {cols.map((start, i) => (
          <section key={start}>
            <h3>{tr(cup.games[start - 1].stage)}</h3>
            <div>
              {i === 4 ? (
                <div className="cupFinal">
                  <Trophy />
                  {tie(cup.games[103])}
                  {tie(cup.games[102])}
                </div>
              ) : (
                cup.games
                  .slice(start - 1, i === 3 ? 102 : cols[i + 1] - 1)
                  .map(tie)
              )}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}

function Tournament() {
  const [thirdsOpen, showThirds] = useState(false);
  const { tr } = useLanguage();
  const [cup, set] = useState<Cup>(),
    [error, fail] = useState("");
  useEffect(() => {
    let active = true;
    const refresh = () =>
      api<Cup>("tournament")
        .then((v) => {
          if (active) {
            set(v);
            fail("");
          }
        })
        .catch((e) => {
          if (active) fail(e.message);
        });
    void refresh();
    const t = setInterval(() => {
      if (!document.hidden) void refresh();
    }, 30000);
    return () => {
      active = false;
      clearInterval(t);
    };
  }, []);
  const [, root, slug] =
    typeof window === "undefined" ? [] : location.pathname.split("/");
  const view =
    root === "teams"
      ? "team"
      : root === "groups" || slug === "groups"
        ? "groups"
        : slug === "bracket"
          ? "bracket"
          : "calendar";
  const group =
    typeof window === "undefined"
      ? ""
      : new URLSearchParams(location.search).get("group") || "";
  const row =
    cup &&
    Object.values(cup.tables)
      .flat()
      .find((t) => t.team.code === slug?.toUpperCase());
  const title = row
    ? row.team.name
    : view === "team"
      ? "Team unavailable"
      : view === "groups"
        ? "World Cup groups"
        : view === "bracket"
          ? "Knockout bracket"
          : "Match calendar";
  const games = cup?.games || [];
  return (
    <main className="groupsPage cupPage">
      <header className="groupsNav">
        <a className="groupsBack" href="/">
          <ChevronLeft size={19} />
          <Brand />
        </a>
        <div className="lightPair">
          <Light />
          <LanguagePicker />
        </div>
      </header>
      <section className="cupHero">
        <span>
          <Trophy size={15} /> {tr("2030 · SAMPLE DRAW")}
        </span>
        <h1>
          {row && flags[row.team.name] + " "}
          {tr(title)}
        </h1>
        <p>
          {row
            ? row.team.federation +
              " · " +
              tr("Group") +
              " " +
              row.team.pool +
              " · " +
              row.team.code
            : tr("48 teams · 12 groups · 104 matches")}
        </p>
        {cup?.champion && (
          <strong>
            {tr("Champion")} · {tr(cup.champion)}
          </strong>
        )}
      </section>
      <nav className="cupNav">
        {(
          [
            ["calendar", "Calendar", "/tournament", CalendarDays],
            ["groups", "Groups", "/groups", Users],
            ["bracket", "Bracket", "/tournament/bracket", GitFork],
          ] as const
        ).map(([key, label, url, Icon]) => (
          <a
            key={key}
            aria-current={view === key ? "page" : undefined}
            href={url}
          >
            <Icon size={17} />
            {tr(label)}
          </a>
        ))}
      </nav>
      {error && (
        <p role="alert">
          {tr(error)}{" "}
          <button onClick={() => location.reload()}>{tr("Retry")}</button>
        </p>
      )}
      {!cup && !error && <p>{tr("Please wait…")}</p>}
      {cup && view === "calendar" && <Calendar cup={cup} />}
      {cup && view === "bracket" && <Bracket cup={cup} />}
      {cup && view === "groups" && (
        <>
          <p className="cupHint">
            {tr(
              "The top two in each group and the eight best third-placed teams advance. Select a group for its matches.",
            )}
          </p>
          {/^[A-L]$/.test(group) && cup.tables[group] ? (
            <>
              <a className="allGroups" href="/groups">
                ← {tr("All groups")}
              </a>
              <Table pool={group} rows={cup.tables[group]} full />
              <Games cup={cup} list={games.filter((g) => g.pool === group)} />
            </>
          ) : (
            <>
              <section className="groupsGrid">
                {Object.entries(cup.tables).map(([pool, rows]) => (
                  <Table key={pool} pool={pool} rows={rows} />
                ))}
              </section>
              <details
                className="thirds"
                onToggle={(e) => showThirds(e.currentTarget.open)}
              >
                <summary>{tr("Third-place ranking")}</summary>
                {thirdsOpen && <Table pool="3" rows={cup.thirds} full />}
              </details>
            </>
          )}
          <p className="cupHint">
            {tr(
              "Ties use goal difference, goals scored, original draw position and team code. Q marks qualified teams.",
            )}
          </p>
          <Predictions />
        </>
      )}
      {cup && view === "team" && row && (
        <>
          <div className="teamStats">
            {[
              ["Played", row.played],
              ["Wins", row.wins],
              ["Draws", row.draws],
              ["Losses", row.losses],
              ["Goals", row.gf + " / " + row.ga],
              ["Points", row.points],
            ].map(([k, v]) => (
              <div key={k}>
                <small>{tr(String(k))}</small>
                <b>{v}</b>
              </div>
            ))}
          </div>
          {row.qualified && (
            <p className="cupHint">{tr("Qualified for the knockout stage")}</p>
          )}
          <Table pool={row.team.pool} rows={cup.tables[row.team.pool]} full />
          <h2 className="cupCount">{tr("Team matches")}</h2>
          <Games
            cup={cup}
            list={games.filter((g) => [g.home, g.away].includes(row.team.name))}
          />
        </>
      )}
      <footer className="groupsFooter">
        {tr("Independent simulation. No official tournament affiliation.")}
      </footer>
    </main>
  );
}
export default function TournamentPage() {
  return (
    <LanguageProvider title="Tournament">
      <Tournament />
    </LanguageProvider>
  );
}
