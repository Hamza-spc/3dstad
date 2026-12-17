"use client";
import { useState, useEffect } from "react";
import { Trophy } from "lucide-react";
import { api } from "../lib/office";
import { useLanguage } from "./language";
import groups from "../lib/groups.json";
import "./predictions.css";
type Odds = {
  home: string;
  away: string;
  win: number;
  draw: number;
  loss: number;
  score: number[];
  expected: number[];
};
type Ranking = {
  team: string;
  group: string;
  qualify: number;
  last16: number;
  quarter: number;
  semi: number;
  final: number;
  winner: number;
};
type Report = {
  runs: number;
  through: string;
  matches: Odds[];
  ranking: Ranking[];
  metrics: {
    test: number;
    accuracy: number;
    baseline: number;
    goalMAE: number;
    logLoss: number;
  };
};
const pct = (v: number) =>
  v > 0 && v < 0.001 ? "<0.1%" : (100 * v).toFixed(1) + "%";
const teams = groups.flat().sort();
export default function Predictions() {
  const { tr } = useLanguage();
  const [report, set] = useState<Report>();
  const [home, team] = useState("Morocco"),
    [away, opponent] = useState("Brazil");
  const [filter, group] = useState("");
  useEffect(() => {
    api<Report>("atlas/predictions")
      .then((r) => {
        set(r);
        if (location.hash === "#predictions")
          requestAnimationFrame(() =>
            document.getElementById("predictions")?.scrollIntoView(),
          );
      })
      .catch(() => set(undefined));
  }, []);
  const game = report?.matches.find((m) => m.home === home && m.away === away);
  if (!report || !game) return null;
  const m = report.metrics;
  const teamSelect = (
    name: string,
    other: string,
    select: (s: string) => void,
    label: string,
  ) => (
    <select
      value={name}
      onChange={(e) => select(e.target.value)}
      aria-label={label}
    >
      {teams.map((t) => (
        <option key={t} disabled={other === t} value={t}>
          {tr(t)}
        </option>
      ))}
    </select>
  );
  return (
    <section id="predictions" className="predictions">
      <small>
        <Trophy size={14} /> ATLAS · {report.runs.toLocaleString()}{" "}
        {tr("simulations")}
      </small>
      <h2>{tr("Tournament predictions")}</h2>
      <p>
        {tr(
          "Independent simulation using historical results. No official affiliation.",
        )}
      </p>
      <div className="matchOdds">
        {teamSelect(home, away, team, "Team A")}
        <b>{game.score.join(" – ")}</b>
        {teamSelect(away, home, opponent, "Team B")}
      </div>
      <div className="probBar">
        {[game.win, game.draw, game.loss].map((n, i) => (
          <span key={i} style={{ width: 100 * n + "%" }} />
        ))}
      </div>
      <div className="probLabels">
        <span>
          {tr(home)} {pct(game.win)}
        </span>
        <span>
          {tr("Draw")} {pct(game.draw)}
        </span>
        <span>
          {tr(away)} {pct(game.loss)}
        </span>
      </div>
      <div className="forecastRank">
        <h3>{tr("Chances of advancing")}</h3>
        <select
          value={filter}
          aria-label="Group"
          onChange={(e) => group(e.target.value)}
        >
          <option value="">{tr("Top 8")}</option>
          {groups.map((_, i) => (
            <option key={i} value={String.fromCharCode(i + 65)}>
              {tr("GROUP")} {String.fromCharCode(i + 65)}
            </option>
          ))}
        </select>
      </div>
      <div className="predictionTable">
        <table>
          <thead>
            <tr>
              {[
                "Team",
                "Last 32",
                "Last 16",
                "Quarter-final",
                "Semi-final",
                "Final",
                "Winner",
              ].map((s) => (
                <th key={s}>{tr(s)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {report.ranking
              .filter((r) => !filter || r.group === filter)
              .sort((a, b) => b.winner - a.winner || b.qualify - a.qualify)
              .slice(0, 8)
              .map((r) => (
                <tr key={r.team}>
                  <th>{tr(r.team)}</th>
                  {[
                    r.qualify,
                    r.last16,
                    r.quarter,
                    r.semi,
                    r.final,
                    r.winner,
                  ].map((n, i) => (
                    <td key={i}>{pct(n)}</td>
                  ))}
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      <details>
        <summary>{tr("Model and evaluation")}</summary>
        <p>
          Poisson · Elo · 2000 – {report.through}.{" "}
          {tr(
            "Neutral pitch, two teams per group plus eight third-place teams. Random knockout draw and equal chances on ties.",
          )}
        </p>
        <p>
          2023–25 · {m.test} {tr("matches")} · {pct(m.accuracy)}{" "}
          {tr("accuracy")} · {pct(m.baseline)} {tr("baseline")} · MAE{" "}
          {m.goalMAE.toFixed(2)} · log loss {m.logLoss.toFixed(3)}
        </p>
      </details>
    </section>
  );
}
