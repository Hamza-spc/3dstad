"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Accessibility,
  Check,
  ChevronLeft,
  ChevronRight,
  Crown,
  Footprints,
  LoaderCircle,
  LockKeyhole,
  Plus,
  SkipForward,
  Ticket,
  X,
} from "lucide-react";
import { useLanguage } from "./language";
import { accessType } from "../lib/designs";
import { cost, regions, rows, section, type Blocks } from "../lib/model";
import type { Choice } from "../lib/finder";
import type { ViewControls } from "../lib/view";
import type { SeatTarget, VipPhase } from "../lib/lounge-camera";
import {
  firstBox,
  maxVipSeats,
  openVipSeat,
  vipBoxes,
  skyboxes,
  suiteNames,
  type VipBox,
  type VipChair,
} from "../lib/vip";
import "./vip-lounge.css";

import { SuiteServices } from "./suite-services";
import type { Fixture } from "../lib/office";
import type { Amenity, SuiteAction } from "../lib/suite-walk";
type Props = {
  sky: boolean;
  skyboxIndex?: number;
  fixture: Fixture;
  design: number;
  blocks: Blocks;
  base: number;
  sold: string[];
  original: Choice;
  offline: boolean;
  open: boolean;
  busy: boolean;
  hold: boolean;
  ready: () => void;
  close: () => void;
  reserve: (choice: Choice) => void;
};

export function VipLounge(props: Props) {
  const { tr } = useLanguage();
  const { design, blocks, sold, original } = props;
  const boxes = useMemo(
    () => (props.sky ? skyboxes(design, blocks) : vipBoxes(design, blocks)),
    [props.sky, design, blocks],
  );
  const stock = useMemo(() => new Set(sold), [sold]);
  const [index, move] = useState(() =>
    props.sky && props.skyboxIndex !== undefined ? props.skyboxIndex
      : firstBox(boxes, stock, original.block, original.seats),
  );
  const box = boxes[index];
  if (!box)
    return (
      <div className="vipLounge">
        <button className="vipExit glass" onClick={props.close}>
          <ChevronLeft />
          {tr("Back to seats")}
        </button>
        <p className="vipLoading">{tr("No matching VIP seats")}</p>
      </div>
    );
  return (
    <Room
      key={props.sky ? box.key : "vip"}
      {...props}
      box={box}
      stock={stock}
      index={index}
      switchBox={(n) => move((index + n + boxes.length) % boxes.length)}
    />
  );
}
function Room({
  sky,
  fixture,
  design,
  blocks,
  base,
  original,
  stock,
  box,
  index,
  switchBox,
  busy,
  offline,
  open,
  hold,
  close,
  ready,
  reserve,
}: Props & {
  stock: ReadonlySet<string>;
  box: VipBox;
  index: number;
  switchBox: (n: number) => void;
}) {
  const { tr } = useLanguage();
  const ref = useRef<HTMLCanvasElement>(null);
  const [inspect, showInfo] = useState<Amenity>();
  const [sitting, sit] = useState(false);
  const interact = useRef<(id: Amenity | number) => void>(() => {});
  const control = useRef<ViewControls | null>(null);
  const [phase, show] = useState<VipPhase | "loading" | "error">("loading");
  const [targets, setTargets] = useState<SeatTarget[]>([]);
  const [hover, focus] = useState(-1);
  const [slot, setSlot] = useState(-1);
  const [selected, select] = useState<number[]>(() =>
    original.block === box.block
      ? original.seats.filter((id) =>
          box.chairs.some((c) => c.id === id && openVipSeat(box, c, stock)),
        )
      : [],
  );
  const omitted = useMemo(
    () =>
      new Set(
        box.chairs.filter((c) => !openVipSeat(box, c, stock)).map((c) => c.id),
      ),
    [box, stock],
  );
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const active = box.chairs[slot],
    point = box.chairs[hover] ?? active;
  const price = cost(0, box.block, base);
  const picking = phase === "picking",
    seated = phase === "seated",
    walking = phase === "walking";
  const unavailable = selected.some((id) => omitted.has(id));
  const full = selected.length >= maxVipSeats;

  // Stock updates affect the same chairs without resetting the orbit or route.
  const initial = useRef({ box, blocks });
  const loading = phase === "loading";
  useEffect(() => {
    if (loading) return;
    const id = window.setTimeout(
      ready,
      matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 500,
    );
    return () => clearTimeout(id);
  }, [loading, ready]);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const stop = new AbortController();
    const { box, blocks } = initial.current;
    import("../lib/view")
      .then(async ({ viewer }) => {
        if (stop.signal.aborted) return;
        const controls = await viewer(
          canvas,
          box.chairs[0].q,
          blocks,
          stop.signal,
          design,
          undefined,
          {
            box,
            fixture: fixture.home + "   v   " + fixture.away,
            inspect: (id) => interact.current(id),
            phase: show,
            targets: setTargets,
          },
        );
        if (stop.signal.aborted) return;
        if (!controls?.vip) throw Error("VIP room unavailable");
        control.current = controls;
      })
      .catch(() => {
        if (!stop.signal.aborted) show("error");
      });
    return () => {
      stop.abort();
      control.current = null;
    };
  }, [design]);
  useEffect(() => {
    control.current?.vip?.switchBox(box);
    control.current?.vip?.style(omitted, selectedSet, hover);
  }, [box, omitted, selectedSet, hover, phase]);
  useEffect(() => {
    if (picking) {
      setSlot(-1);
      focus(-1);
    }
    if (seated || phase === "exploring")
      ref.current?.focus({ preventScroll: true });
  }, [picking, seated, phase]);
  function back() {
    if (busy) return;
    if (inspect) showInfo(undefined);
    else if (phase === "exploring" && active) action("My seat");
    else if (sky && phase === "picking") action("Explore");
    else if (walking) control.current?.finish();
    else if (seated) overview();
    else close();
  }
  function overview() {
    setSlot(-1);
    control.current?.vip?.overview();
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.key !== "Escape" ||
        e.defaultPrevented ||
        document.querySelector("dialog[open],.roomScreen")
      )
        return;
      e.preventDefault();
      back();
    }
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  });
  function pick(c: VipChair) {
    if (!picking || omitted.has(c.id) || busy || !control.current?.vip) return;
    if (!selectedSet.has(c.id)) {
      if (full) return;
      select([...selected, c.id]);
    }
    setSlot(c.slot);
    focus(-1);
    control.current?.vip?.choose(c.slot);
  }
  function action(id: SuiteAction | number) {
    const tour = control.current?.vip?.suite;
    if (!tour) return;
    if (typeof id === "number") {
      if (active?.slot === id) return action("My seat");
      const c = box.chairs[id];
      if (!c || omitted.has(c.id) || busy || (!selectedSet.has(c.id) && full))
        return;
      if (!selectedSet.has(c.id)) select([...selected, c.id]);
      sit(false);
      setSlot(id);
      tour.action("Seats");
      control.current?.vip?.choose(id);
    } else if (
      ["Menu", "Drinks", "Buffet", "Match TV", "Washroom"].includes(id)
    ) {
      tour.move(0, 0);
      showInfo(id as Amenity);
    } else {
      sit(id === "Sofa");
      tour.action(id);
      ref.current?.focus({ preventScroll: true });
    }
  }
  interact.current = action;
  function remove(id: number) {
    select(selected.filter((s) => s !== id));
    if (active?.id === id && seated) overview();
  }
  const label = (c: VipChair) =>
    tr(rows([c.id])) +
    (accessType(box.block, c.id)
      ? " · " + tr(accessType(box.block, c.id)!)
      : "");
  const nav = () => control.current?.vip?.navigate(seated ? slot : undefined);
  const hint = point
    ? label(point)
    : full
      ? tr("Up to six seats")
      : selected.length === 1
        ? tr(rows(selected))
        : selected.length
          ? selected.length + tr(" seats")
          : tr(sky ? "Pick a balcony seat" : "Pick a VIP seat");
  const roomNo = String(index + 1).padStart(2, "0");
  const saleLabel = offline
    ? tr("Booking offline")
    : busy
      ? tr("Booking…")
      : hold
        ? tr("Resume checkout")
        : !open
          ? tr("Sales closed")
          : unavailable
            ? tr("Seat taken")
            : tr("Book ") +
              (selected.length === 1
                ? tr("seat")
                : selected.length + tr(" seats")) +
              " · €" +
              price * selected.length;
  return (
    <section
      className="vipLounge"
      data-phase={phase}
      data-sky={sky}
      aria-label={tr(sky ? "Skybox" : "VIP lounge")}
      data-box={box.key}
    >
      <canvas
        ref={ref}
        className="vipCanvas"
        tabIndex={seated || phase === "exploring" ? 0 : -1}
        aria-label={tr(
          seated
            ? "View from seat. Drag or use arrow keys to look around."
            : walking
              ? "Animated route from the gate to your seat"
              : "VIP lounge",
        )}
      />
      {phase === "loading" && (
        <div className="vipLoading" role="status">
          <LoaderCircle className="spin" />
          {tr("VIP lounge")}
        </div>
      )}
      {phase === "error" && (
        <div className="vipLoading" role="alert">
          {tr("Unable to load this view. Go back and try again.")}
        </div>
      )}
      {phase === "exploring" && (
        <SuiteServices
          box={box}
          fixture={fixture}
          picker={active ? undefined : {
            available: box.chairs.length - omitted.size,
            switchRoom: switchBox,
            changeable: !selected.length,
          }}
          action={action}
          move={(x, y) => control.current?.vip?.suite?.move(x, y)}
          inspect={inspect}
          dismiss={() => showInfo(undefined)}
          sitting={sitting}
        />
      )}
      {walking ? (
        <button autoFocus className="walkSkip glass" onClick={back}>
          {tr("Skip")} <SkipForward size={16} />
        </button>
      ) : (
        <>
          {seated && (
            <button
              className="vipStand glass"
              disabled={busy}
              onClick={() => action("Stand up")}
            >
              <Footprints size={16} />
              {tr("Stand up")}
              <kbd dir="ltr">WASD</kbd>
            </button>
          )}
          <button
            type="button"
            className="vipExit glass"
            onClick={back}
            disabled={busy}
            aria-label={tr(
              phase === "exploring" && active
                ? "Back to seat"
                : sky && picking
                ? "Explore"
                : seated
                  ? "Back to lounge"
                  : "Back to seats",
            )}
          >
            <ChevronLeft size={18} />
            <span>
              {tr(
                phase === "exploring" && active
                  ? "Back to seat"
                  : sky && picking
                  ? "Explore"
                  : seated
                    ? sky
                      ? "Skybox"
                      : "VIP lounge"
                    : "Stadium",
              )}
            </span>
          </button>
          {(picking || phase === "entering") && (
            <>
              <div className="vipHeading" key={box.key}>
                <p>
                  <span>
                    {tr(sky ? "Skybox" : "VIP Box")} {roomNo}{" "}
                    {sky && tr(suiteNames[index])}
                  </span>{" "}
                  · {tr(regions[section(box.block)])}{" "}
                  {box.levelAccess && <Accessibility size={13} />}
                </p>
                <h1>
                  {tr(sky ? "Pick a balcony seat" : "Pick your VIP seat")}
                </h1>
                <i aria-hidden="true" />
              </div>
              <div className="vipPrice">
                <Crown size={17} />
                <strong>€{price}</strong> {tr("per seat")}
              </div>
            </>
          )}
          {picking && (
            <>
              {!sky &&
                !selected.length &&
                [-1, 1].map((n) => (
                  <button
                    key={n}
                    className={
                      "glass round vipSwitch " + (n < 0 ? "prev" : "next")
                    }
                    aria-label={tr(n < 0 ? "Previous VIP box" : "Next VIP box")}
                    onClick={() => switchBox(n)}
                  >
                    {n < 0 ? <ChevronLeft /> : <ChevronRight />}
                  </button>
                ))}
              {targets.map((t) => {
                const c = box.chairs[t.slot],
                  taken = omitted.has(c.id),
                  picked = selectedSet.has(c.id);
                return (
                  <button
                    type="button"
                    key={c.id}
                    className="vipChair"
                    data-seat={c.id}
                    data-taken={taken}
                    data-row={c.z ? "rear" : "front"}
                    aria-pressed={picked}
                    disabled={taken || busy || (!picked && full)}
                    aria-label={
                      label(c) +
                      " · " +
                      (taken ? tr("Seat taken") : "€" + price)
                    }
                    style={{
                      left: t.left + "%",
                      top: t.top + "%",
                      width: t.width + "%",
                      height: t.height + "%",
                    }}
                    onPointerEnter={() => focus(c.slot)}
                    onPointerLeave={() => focus(-1)}
                    onFocus={() => focus(c.slot)}
                    onBlur={() => focus(-1)}
                    onClick={() => pick(c)}
                  >
                    <span>
                      {taken ? (
                        <LockKeyhole />
                      ) : picked ? (
                        <Check />
                      ) : c.bay ? (
                        <Accessibility />
                      ) : (
                        c.q[1]
                      )}
                    </span>
                  </button>
                );
              })}
            </>
          )}
          {(picking || seated) && (
            <div className="vipDock">
              {!!selected.length && (
                <div className="vipChips" aria-label={tr("Seats")}>
                  {selected.map((id) => (
                    <button
                      key={id}
                      type="button"
                      className="glass"
                      aria-label={
                        tr("Remove this seat") + " · " + tr(rows([id]))
                      }
                      title={tr(rows([id]))}
                      data-sold={omitted.has(id)}
                      disabled={busy}
                      onClick={() => remove(id)}
                    >
                      <span>{tr(rows([id]))}</span>
                      <bdi dir="ltr">
                        {Math.floor(id / 1000)} / {id % 1000}
                      </bdi>
                      <X size={13} />
                    </button>
                  ))}
                </div>
              )}
              <div className="vipTray glass">
                <div className="vipSummary" aria-live="polite">
                  <span className="vipSeal">
                    <Crown size={19} />
                  </span>
                  <div>
                    <strong>{hint}</strong>
                    <small>
                      {tr("Section")} {box.block} · {tr("Gate")}{" "}
                      <bdi>{box.gate}</bdi> ·{" "}
                      {seated
                        ? "€" + price
                        : box.chairs.length -
                          omitted.size +
                          " " +
                          tr("available")}
                    </small>
                  </div>
                </div>
                <div className="vipActions">
                  <button
                    type="button"
                    className="vipNavigate"
                    disabled={busy}
                    onClick={nav}
                    title={tr(
                      seated
                        ? "Walk from the gate to this seat"
                        : "Walk from the gate to the VIP lounge",
                    )}
                  >
                    <Footprints size={17} />
                    {tr("Navigate")}
                  </button>
                  {seated && !full && (
                    <button className="vipAdd" disabled={busy} onClick={back}>
                      <Plus size={15} />
                      {tr("Add seat")}
                    </button>
                  )}
                  {(!!selected.length || hold) && (
                    <button
                      className="vipBook clubGold glass"
                      disabled={
                        busy || offline || (!hold && (unavailable || !open))
                      }
                      onClick={() =>
                        reserve({
                          block: box.block,
                          seats: selected,
                          preview: Math.max(0, selected.indexOf(active?.id)),
                        })
                      }
                    >
                      <Ticket size={16} />
                      {saleLabel}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
