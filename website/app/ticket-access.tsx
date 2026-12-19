"use client";
import { useEffect, useId, useRef, useState } from "react";
import {
  Footprints,
  LockKeyhole,
  ScanFace,
  ShieldCheck,
  SkipForward,
  X,
} from "lucide-react";
import { api } from "../lib/office";
import { gateCode, loadLayout } from "../lib/designs";
import { code, rows } from "../lib/model";
import type { ViewControls } from "../lib/view";
import { useLanguage } from "./language";
import { FaceScan } from "./face-scan";
import "./ticket-access.css";

type Props = {
  booking: string;
  seat: number;
  block: number;
  design: number;
  verified: boolean;
  refresh: () => Promise<void>;
};
type Phase =
  | "closed"
  | "loading"
  | "checking"
  | "approach"
  | "gate"
  | "verify"
  | "walking"
  | "seat"
  | "failed";

export default function TicketAccess({
  booking,
  seat,
  block,
  design,
  verified,
  refresh,
}: Props) {
  const { tr } = useLanguage();
  const hintId = useId();
  const [phase, set] = useState<Phase>("closed");
  const [message, tell] = useState("");
  const [checkStatus, setCheckStatus] = useState({
    verified: false,
    enrolled: false,
  });
  const modal = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const controls = useRef<ViewControls | null>(null);
  const current = useRef<AbortController | null>(null);
  const label = tr("Gate") + " " + gateCode(block) + " · " + tr(rows([seat]));
  useEffect(() => () => current.current?.abort(), []);
  function close() {
    current.current?.abort();
    controls.current = null;
    modal.current?.close();
    set("closed");
    tell("");
  }
  function open(walk: boolean) {
    current.current = new AbortController();
    modal.current?.showModal();
    set(walk ? "loading" : "checking");
  }
  function enter() {
    controls.current?.admit();
    set("walking");
  }
  useEffect(() => {
    if (phase !== "loading" && phase !== "checking") return;
    const signal = current.current!.signal;
    async function check(atGate: boolean) {
      try {
        const status = await api<{ verified: boolean; enrolled: boolean }>(
          "ticket-face/status",
          { booking, seat },
          signal,
        );
        if (signal.aborted) return;
        // Refresh a stale ticket if its verification changed in another tab.
        if (status.verified !== atGate) {
          close();
          void refresh();
          return;
        }
        // A persistent transfer lock never grants entry to a new walkthrough.
        setCheckStatus(status);
        set(atGate ? "gate" : "verify");
      } catch (e) {
        if (!signal.aborted) {
          tell((e as Error).message);
          set("failed");
        }
      }
    }
    async function load() {
      const [{ viewer }, blocks] = await Promise.all([
        import("../lib/view"),
        loadLayout(design, signal),
      ]);
      if (signal.aborted) return;
      const chair = blocks[block]?.find((q) => code(q) === seat);
      if (!chair) throw Error();
      const view = await viewer(
        canvas.current!,
        chair,
        blocks,
        signal,
        design,
        {
          block,
          arrived: () => set("seat"),
          atGate: () => void check(true),
        },
      );
      if (view && !signal.aborted) {
        controls.current = view;
        set("approach");
      }
    }
    if (phase === "checking") void check(false);
    else
      load().catch(() => {
        if (!signal.aborted) {
          set("failed");
          tell("Unable to load this view. Go back and try again.");
        }
      });
  }, [phase, seat, booking, block, design]);
  return (
    <>
      <span
        className="seatVisitWrap"
        tabIndex={verified ? undefined : 0}
        role={verified ? undefined : "group"}
        aria-label={verified ? undefined : tr("My seat")}
        aria-describedby={verified ? undefined : hintId}
      >
        <button
          className="seatVisit"
          disabled={!verified}
          aria-describedby={verified ? undefined : hintId}
          onClick={() => open(true)}
        >
          {verified ? <Footprints size={16} /> : <LockKeyhole size={16} />}
          {tr("My seat")}
        </button>
        {!verified && (
          <span className="seatVisitHint" role="tooltip" id={hintId}>
            {tr("Please verify with face id")}
          </span>
        )}
      </span>
      {verified ? (
        <span className="seatBound">
          <ShieldCheck size={16} />
          {tr("Verified · Transfer locked")}
        </span>
      ) : (
        <button className="verifySeat" onClick={() => open(false)}>
          <ScanFace size={16} />
          {tr("Verify face")}
        </button>
      )}
      <dialog
        ref={modal}
        className="seatJourney"
        aria-label={tr("My seat")}
        data-phase={phase}
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
      >
        <canvas
          ref={canvas}
          tabIndex={phase === "seat" ? 0 : -1}
          aria-label={label}
        />
        <button
          className="round glass exitJourney"
          aria-label={tr("Back to ticket")}
          onClick={close}
        >
          <X size={20} />
        </button>
        {(phase === "loading" || phase === "checking") && (
          <p className="journeyLoading">
            {tr(phase === "loading" ? "Loading stadium…" : "Checking ticket…")}
          </p>
        )}
        {(phase === "verify" || phase === "gate") && (
          <FaceScan
            booking={booking}
            seat={seat}
            label={label}
            enrolled={checkStatus.enrolled}
            returning={checkStatus.verified}
            atGate={phase === "gate"}
            close={close}
            confirmed={() => {
              if (current.current?.signal.aborted) return;
              if (!checkStatus.verified) void refresh();
              if (phase === "gate") enter();
              else close();
            }}
          />
        )}
        {phase === "failed" && (
          <section className="gatePrompt">
            <p role="alert">{tr(message)}</p>
            <button className="gateReturn" onClick={close}>
              {tr("Back to ticket")}
            </button>
          </section>
        )}
        {phase === "walking" && (
          <button
            className="walkSkip glass"
            onClick={() => controls.current?.finish()}
          >
            {tr("Skip")} <SkipForward size={16} />
          </button>
        )}
        {phase === "seat" && (
          <button className="glass seatReturn" onClick={close}>
            <ShieldCheck size={18} /> {label} · {tr("Back to ticket")}
          </button>
        )}
      </dialog>
    </>
  );
}
