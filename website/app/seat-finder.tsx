"use client";
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import {
  Accessibility,
  ArrowRight,
  Columns2,
  Minus,
  Plus,
  RotateCcw,
  X,
} from "lucide-react";
import { accessType, bankFor, gateCode, zones } from "../lib/designs";
import {
  available,
  defaults,
  distance,
  recommend,
  type Choice,
  type Preferences,
} from "../lib/finder";
import { code, cost, rows, type Blocks, type Seat } from "../lib/model";
import { useLanguage } from "./language";
import "./seat-finder.css";

type Inventory = { blocks: Blocks; sold: string[]; base: number };
export function Finder({
  blocks,
  sold,
  base,
  prefs,
  setPrefs,
  close,
  choose,
  compare,
}: Inventory & {
  prefs: Preferences;
  setPrefs: (p: Preferences) => void;
  close: () => void;
  choose: (c: Choice) => void;
  compare?: (a: Choice, b: Choice) => void;
}) {
  const { tr } = useLanguage();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const list = useMemo(
    () => recommend(blocks, new Set(sold), base, prefs),
    [blocks, sold, base, prefs],
  );
  const update = (changes: Partial<Preferences>) =>
    setPrefs({ ...prefs, ...changes });
  return (
    <dialog
      ref={ref}
      aria-labelledby="finder-title"
      className="finder"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="finderBody">
        <div className="finderHead">
          <h2 id="finder-title">{tr("Find seats")}</h2>
          <button onClick={() => setPrefs(defaults)}>
            <RotateCcw size={14} />
            {tr("Reset")}
          </button>
          <button
            autoFocus
            className="finderClose"
            aria-label={tr("Close")}
            onClick={close}
          >
            <X size={18} />
          </button>
        </div>
        <div className="finderQty">
          <b>{tr("Seats together")}</b>
          <button
            aria-label={tr("Fewer seats")}
            disabled={prefs.count === 1}
            onClick={() => update({ count: prefs.count - 1 })}
          >
            <Minus size={17} />
          </button>
          <output>{prefs.count}</output>
          <button
            aria-label={tr("More seats")}
            disabled={prefs.count === 6}
            onClick={() => update({ count: prefs.count + 1 })}
          >
            <Plus size={17} />
          </button>
        </div>
        <div className="finderSort">
          {(["view", "price", "near"] as const).map((sort, i) => (
            <button
              key={sort}
              aria-pressed={prefs.sort === sort}
              onClick={() => update({ sort })}
            >
              {tr(["Best view", "Lowest price", "Closest"][i])}
            </button>
          ))}
        </div>
        <div className="finderFields">
          <label>
            {tr("Max per seat (€)")}
            <input
              type="number"
              inputMode="numeric"
              min="0"
              placeholder={tr("Any")}
              value={prefs.budget}
              onChange={(e) => update({ budget: e.target.value })}
            />
          </label>
          <label>
            {tr("Max to pitch (m)")}
            <input
              type="number"
              inputMode="numeric"
              min="0"
              placeholder={tr("Any")}
              value={prefs.distance}
              onChange={(e) => update({ distance: e.target.value })}
            />
          </label>
        </div>
        <label className="finderAccess">
          <Accessibility size={18} />
          <select
            aria-label={tr("Seat type")}
            value={prefs.access}
            onChange={(e) =>
              update({ access: e.target.value as Preferences["access"] })
            }
          >
            <option value="standard">{tr("Standard seating")}</option>
            <option value="level">{tr("Step-free seats")}</option>
            <option value="bay">{tr("Wheelchair space")}</option>
          </select>
        </label>
        <p className="finderHint">
          {prefs.access === "bay" && prefs.count > 1 && (
            <strong>
              {tr("Wheelchair space")} + {prefs.count - 1}{" "}
              {tr(prefs.count === 2 ? "companion seat" : "companion seats")}
            </strong>
          )}
          {prefs.access !== "standard"
            ? tr(
                "Illustrative level routes from the gate. Check real access with the venue.",
              )
            : prefs.sort === "view"
              ? tr("Best view favours midfield seats at a moderate height.")
              : tr("Distance is measured to the nearest edge of the pitch.")}
        </p>
        <div className="finderResults">
          <div className="finderHead">
            <strong>{tr("Suggested seats")}</strong>
            {compare && list.length >= 2 && (
              <button onClick={() => compare(list[0], list[1])}>
                <Columns2 size={15} />
                {tr("Compare top two")}
              </button>
            )}
          </div>
          {!list.length && (
            <p role="status">
              {tr("No seats match. Try fewer seats or a higher limit.")}
            </p>
          )}
          {list.map((r) => (
            <button
              className="seatResult"
              key={r.block}
              onClick={() => choose(r)}
            >
              <span>
                <b>
                  {tr("Section")} {r.block} ·{" "}
                  {tr(zones[bankFor(r.block)!.zone])}
                </b>
                <span>{tr(rows(r.seats))}</span>
                <small>
                  {accessType(r.block, r.seats[0]) && (
                    <>{tr(accessType(r.block, r.seats[0])!)} · </>
                  )}
                  {Math.ceil(r.metres)} m {tr("from pitch")} · {tr("Gate")}{" "}
                  <bdi>{gateCode(r.block)}</bdi>
                </small>
              </span>
              <span className="finderCost">
                <b>€{r.price * r.seats.length}</b>
                <small>{tr("Total")}</small>
              </span>
              <ArrowRight size={17} />
            </button>
          ))}
        </div>
      </div>
    </dialog>
  );
}

export function Comparison({
  blocks,
  base,
  sold,
  choices,
  choose,
  back,
  render,
}: Inventory & {
  choices: [Choice, Choice];
  choose: (c: Choice) => void;
  back: () => void;
  render: (q: Seat) => ReactNode;
}) {
  const { tr } = useLanguage();
  const taken = useMemo(() => new Set(sold), [sold]);
  return (
    <div className="seatCompare">
      <div className="compareTitle">
        <h2>{tr("Compare views")}</h2>
        <button className="glass" onClick={back}>
          {tr("Back")}
          <X size={16} />
        </button>
      </div>
      <div className="compareViews">
        {choices.map((c, i) => {
          const id = c.seats[c.preview],
            q = blocks[c.block]?.find((s) => code(s) === id);
          if (!q) return <div key={i}>{tr("Seat taken")}</div>;
          const access = accessType(c.block, id);
          const open = available(c, blocks, taken);
          return (
            <article key={i}>
              <div className="compareScene">
                {render(q)}
                <b>
                  {tr("Section")} {c.block} · {tr(rows([id]))}
                </b>
              </div>
              <div className="compareInfo">
                <div>
                  <strong>
                    {access ? tr(access) : tr(zones[bankFor(c.block)!.zone])} ·{" "}
                    {Math.ceil(distance(q))} m {tr("from pitch")}
                  </strong>
                  <small>
                    {tr(rows(c.seats))} · {tr("Gate")}{" "}
                    <bdi>{gateCode(c.block)}</bdi>
                  </small>
                </div>
                <button disabled={!open} onClick={() => choose(c)}>
                  {open
                    ? tr("Choose") +
                      " · €" +
                      cost(0, c.block, base) * c.seats.length
                    : tr("Seat taken")}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
