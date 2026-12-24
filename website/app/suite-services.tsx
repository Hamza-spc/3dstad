"use client";
import { useRef, useEffect, useState } from "react";
import {
  Armchair,
  ChevronLeft,
  ChevronRight,
  Footprints,
  Utensils,
  X,
  Move,
  ConciergeBell,
  MonitorPlay,
  DoorOpen,
} from "lucide-react";
import { useLanguage } from "./language";
import type { Fixture } from "../lib/office";
import type { Amenity, SuiteAction } from "../lib/suite-walk";
import { suiteNames, type VipBox } from "../lib/vip";
import { venueOfBlock } from "../lib/designs";
import "./suite-services.css";

import { dishes, drinks } from "../lib/suite-menu";
type Props = {
  box: VipBox;
  fixture: Fixture;
  action: (name: SuiteAction) => void;
  move: (x: number, y: number) => void;
  inspect: Amenity | undefined;
  dismiss: () => void;
  sitting: boolean;
  atSeat?: boolean;
  picker?: { available: number; switchRoom: (step: number) => void; changeable: boolean };
};
export function SuiteServices({
  box,
  fixture,
  picker,
  action,
  move,
  inspect,
  dismiss,
  sitting,
  atSeat = false,
}: Props) {
  const { tr, teams, day } = useLanguage();
  const ref = useRef<HTMLDialogElement>(null);
  const [help, hint] = useState(true);
  const lounge = box.suite === undefined;
  const roomLabel = lounge ? tr("VIP Box") + " " + box.block : tr("Skybox") + " 0" + (box.suite! + 1);
  const name = lounge ? tr("VIP lounge") : tr(suiteNames[box.suite!]);
  const { available, switchRoom, changeable } = picker ?? {};
  const anchored = !picker;
  const seatAction = atSeat ? "Stand up" : "My seat";
  useEffect(() => {
    const id = setTimeout(() => hint(false), 5800);
    return () => clearTimeout(id);
  }, []);
  useEffect(() => {
    if (inspect) ref.current?.showModal();
    else ref.current?.close();
  }, [inspect]);
  const catering =
    inspect === "Menu" || inspect === "Buffet" || inspect === "Drinks";
  const quick = lounge ? [
    ["Menu", Utensils],
    ["Drinks", ConciergeBell],
    ["Balcony", DoorOpen],
  ] as const : [
    ["Menu", Utensils],
    ["Match TV", MonitorPlay],
    [sitting ? "Stand up" : "Sofa", Armchair],
    [anchored ? "Explore" : "Balcony", DoorOpen],
  ] as const;
  const list = (
    title: string,
    items: ReadonlyArray<readonly [string, number, string]>,
  ) => (
    <>
      <h3>{tr(title)}</h3>
      {items.map(([item, price, detail]) => (
        <div className="suiteItem" key={item}>
          <div>
            {tr(item)}
            <small>{tr(detail)}</small>
          </div>
          <b>€{price}</b>
        </div>
      ))}
    </>
  );
  return (
    <>
      <div className="skyTitle">
        {switchRoom && <button
          className="round glass"
          disabled={!changeable}
          aria-label={tr("Previous skybox")}
          onClick={() => switchRoom(-1)}
        >
          <ChevronLeft size={17} />
        </button>}
        <div>
          <small>
            {roomLabel}{!anchored && " / 03"}
          </small>
          <b>{name}</b>
        </div>
        {switchRoom && <button
          className="round glass"
          disabled={!changeable}
          aria-label={tr("Next skybox")}
          onClick={() => switchRoom(1)}
        >
          <ChevronRight size={17} />
        </button>}
      </div>
      {help && (
        <span className="suiteHint">
          {tr(atSeat
            ? "Press W or tap Stand up to enter your skybox"
            : "Drag to look · WASD or pad to walk · Tap objects")}
        </span>
      )}
      {!sitting && (
        <button
          className="suitePad"
          aria-label={tr("Walk")}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            hint(false);
            if (atSeat) action("Stand up");
            const r = e.currentTarget.getBoundingClientRect();
            move(
              ((e.clientX - r.left) / r.width) * 2 - 1,
              1 - ((e.clientY - r.top) / r.height) * 2,
            );
          }}
          onPointerMove={(e) => {
            if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
            const r = e.currentTarget.getBoundingClientRect();
            move(
              ((e.clientX - r.left) / r.width) * 2 - 1,
              1 - ((e.clientY - r.top) / r.height) * 2,
            );
          }}
          onLostPointerCapture={() => move(0, 0)}
        >
          <Move />
        </button>
      )}
      <div className="suiteBar glass">
        {quick.map(([id, Icon]) => (
          <button key={id} onClick={() => action(id)}>
            <Icon size={18} />
            {tr(id)}
          </button>
        ))}
        <button className="clubGold glass" onClick={() => action(anchored ? seatAction : "Seats")}>
          <Footprints size={16} />
          {anchored ? tr(seatAction) : tr("Seats") + " · " + available}
        </button>
      </div>
      <dialog
        ref={ref}
        className="suiteSheet"
        onCancel={(e) => {
          e.preventDefault();
          dismiss();
        }}
      >
        <header>
          <ConciergeBell size={19} />
          {name} · {roomLabel}
          <button
            className="glass round"
            aria-label={tr("Close")}
            onClick={dismiss}
          >
            <X size={18} />
          </button>
        </header>
        {catering ? (
          <>
            <h2>{tr(inspect === "Menu" ? "In-suite dining" : inspect)}</h2>
            {inspect !== "Drinks" && list("Kitchen", dishes)}
            {inspect !== "Buffet" && list("Drinks", drinks)}
            <p>
              {tr(
                "Sample menu · Prices per serving. Ask about allergens before ordering.",
              )}
            </p>
          </>
        ) : inspect === "Match TV" ? (
          <>
            <small>
              {tr("Match TV")} · {tr(fixture.city)}
            </small>
            <h2>{teams(fixture)}</h2>
            <p>
              {day(fixture)} · {fixture.time}
              <br />
              {fixture.place}
            </p>
            {[
              [
                tr("Capacity"),
                venueOfBlock(box.block)?.capacity.toLocaleString(),
              ],
              [tr("Section"), box.block],
              [tr("Gate"), box.gate],
              [tr("Balcony"), anchored ? name : available + " / 5 " + tr("available")],
            ].map(([key, v]) => (
              <div key={key} className="suiteItem">
                {key}
                <b>{v}</b>
              </div>
            ))}
          </>
        ) : (
          <>
            <h2>{tr("Private washroom")}</h2>
            <p>
              {tr("Inside your suite · Guest towels and toiletries included.")}
            </p>
          </>
        )}
      </dialog>
    </>
  );
}
