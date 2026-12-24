"use client";
import { useEffect, useRef, useState } from "react";
import {
  Footprints,
  QrCode,
  ScanFace,
  ShieldCheck,
  SkipForward,
  X,
} from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";
import { api, type Fixture } from "../lib/office";
import type { VipBox } from "../lib/vip";
import type { Amenity, SuiteAction } from "../lib/suite-walk";
import { SuiteServices } from "./suite-services";
import { gateCode, loadLayout } from "../lib/designs";
import { code, rows } from "../lib/model";
import type { ViewControls } from "../lib/view";
import { useLanguage } from "./language";
import { FaceScan } from "./face-scan";
import "./ticket-access.css";

type Phase =
  | "closed"
  | "choose"
  | "checking"
  | "verify"
  | "loading"
  | "approach"
  | "reader"
  | "gate"
  | "approved"
  | "walking"
  | "seat"
  | "failed";
type Status = { verified: boolean; enrolled: boolean };
type Props = {
  booking: string;
  created: number;
  seat: number;
  block: number;
  fixture: Fixture;
  verified: boolean;
  qr: boolean;
  passCode: string | null;
  refresh: () => Promise<void>;
};

export default function TicketAccess({
  booking,
  created,
  seat,
  block,
  fixture,
  verified,
  qr,
  passCode,
  refresh,
}: Props) {
  const { tr } = useLanguage();
  const { design } = fixture;
  const match = fixture.home + "  /  " + fixture.away;
  const [suite, setSuite] = useState<VipBox>();
  const [atSeat, setAtSeat] = useState(false);
  const [inspect, showInfo] = useState<Amenity>();
  const [sitting, sit] = useState(false);
  const [phase, set] = useState<Phase>("closed");
  const [message, tell] = useState("");
  const [status, remember] = useState<Status>({
    verified: false,
    enrolled: false,
  });
  const [simulation, simulate] = useState(false);
  const modal = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scanner = useRef<HTMLCanvasElement>(null);
  const barcode = useRef<HTMLCanvasElement>(null);
  const controls = useRef<ViewControls | null>(null);
  const current = useRef<AbortController | null>(null);
  const label = tr("Gate") + " " + gateCode(block) + " · " + tr(rows([seat]));
  const [fallback, plain] = useState(false);
  const sound = useRef<AudioContext | null>(null);
  const ticket = { booking, seat };
  useEffect(() => {
    if (phase === "seat" && suite && !inspect)
      canvas.current?.focus({ preventScroll: true });
  }, [phase, suite, inspect]);
  function visit(item: SuiteAction) {
    const tour = controls.current?.vip?.suite;
    if (!tour) return;
    if (item === "Menu" || item === "Drinks" || item === "Buffet" ||
        item === "Match TV" || item === "Washroom") {
      tour.move(0, 0);
      showInfo(item);
    } else {
      sit(item === "Sofa");
      tour.action(item);
      canvas.current?.focus({ preventScroll: true });
    }
  }
  useEffect(
    () => () => {
      current.current?.abort();
      void sound.current?.close();
    },
    [],
  );
  function close() {
    current.current?.abort();
    controls.current = null;
    void sound.current?.close();
    sound.current = null;
    modal.current?.close();
    setSuite(undefined);
    setAtSeat(false);
    showInfo(undefined);
    sit(false);
    set("closed");
    tell("");
    simulate(false);
    plain(false);
  }
  function open(next: Phase, rehearse = false) {
    current.current = new AbortController();
    modal.current?.showModal();
    simulate(rehearse);
    set(next);
    if (
      rehearse &&
      window.AudioContext &&
      sessionStorage.getItem("wc2030.sound") === "true"
    ) {
      sound.current = new AudioContext();
      void sound.current.resume();
    }
  }
  function failure(e: unknown, signal: AbortSignal) {
    if (signal.aborted) return;
    tell(
      (e as Error).message ||
        "Unable to load this view. Go back and try again.",
    );
    set("failed");
  }
  async function choose() {
    const signal = current.current!.signal;
    set("checking");
    try {
      await api("ticket-face/choose-qr", { ticket, code: passCode }, signal);
      if (!signal.aborted) {
        close();
        void refresh();
      }
    } catch (e) {
      failure(e, signal);
    }
  }
  async function verify() {
    open("checking");
    const signal = current.current!.signal;
    try {
      const result = await api<Status>("ticket-face/status", ticket, signal);
      if (signal.aborted) return;
      remember(result);
      set("verify");
    } catch (e) {
      failure(e, signal);
    }
  }
  useEffect(() => {
    if (phase !== "loading") return;
    const signal = current.current!.signal;
    async function load() {
      if (simulation && verified) {
        const result = await api<Status>(
          "ticket-face/status",
          { booking, seat },
          signal,
        );
        if (signal.aborted) return;
        if (!result.verified) throw Error("Ticket changed. Reopen it.");
        remember(result);
        if (!result.enrolled) {
          set("verify");
          return;
        }
      }
      const [{ viewer }, blocks] = await Promise.all([
        import("../lib/view"),
        loadLayout(design, signal),
      ]);
      if (signal.aborted) return;
      const chair = blocks[block]?.find((q) => code(q) === seat);
      if (!chair) throw Error("Seat unavailable");
      set("approach");
      const view = await viewer(
        canvas.current!,
        chair,
        blocks,
        signal,
        design,
        {
          block,
          created,
          match,
          arrived: (box) => {
            setSuite(box);
            set("seat");
          },
          inspect: (item) => visit(typeof item === "number" ? "My seat" : item),
          seated: setAtSeat,
          atGate: simulation ? () => set("reader") : undefined,
        },
      );
      if (!view) signal.throwIfAborted();
      if (!view)
        throw Error("Unable to load this view. Go back and try again.");
      if (!signal.aborted) {
        controls.current = view;
        if (!simulation) set((p) => (p === "approach" ? "walking" : p));
      }
    }
    void load().catch((e) => failure(e, signal));
  }, [phase, simulation, verified, booking, created, seat, block, design, match]);
  const terminal = ["reader", "gate", "approved"].includes(phase);
  const approved = useRef(false);
  approved.current = phase === "approved";
  useEffect(() => {
    if (!terminal) return;
    const signal = current.current!.signal;
    let dispose: (() => void) | undefined;
    let stopped = false;
    async function scan() {
      try {
        const { checkpoint } = await import("../lib/checkpoint");
        if (signal.aborted || stopped) return;
        dispose = checkpoint(
          scanner.current!,
          qr ? barcode.current : null,
          match,
          gateCode(block),
          rows([seat]),
          () => approved.current,
        );
      } catch {
        if (!signal.aborted && !stopped) plain(true);
      }
      if (!qr || signal.aborted || stopped) return;
      try {
        await new Promise((resolve) => setTimeout(resolve, 2900));
        if (stopped || signal.aborted) return;
        const reply = await api<{ approved: boolean }>(
          "ticket-face/simulate-qr",
          { ticket: { booking, seat }, code: passCode },
          signal,
        );
        if (!reply.approved) throw Error("Access denied");
        if (!stopped && !signal.aborted) set("approved");
      } catch (e) {
        failure(e, signal);
      }
    }
    void scan();
    return () => {
      stopped = true;
      dispose?.();
    };
  }, [terminal, qr, passCode, booking, seat, match, block]);
  useEffect(() => {
    if (phase !== "approved") return;
    const audio = sound.current;
    if (audio)
      for (const [i, f] of [740, 1109].entries()) {
        const wave = audio.createOscillator(),
          gain = audio.createGain(),
          start = audio.currentTime + i * 0.115;
        wave.frequency.value = f;
        gain.gain.setValueAtTime(0.05, start);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.24);
        wave.connect(gain).connect(audio.destination);
        wave.start(start);
        wave.stop(start + 0.26);
      }
    const t = setTimeout(() => {
      controls.current?.admit();
      set("walking");
    }, 1650);
    return () => clearTimeout(t);
  }, [phase]);
  return (
    <>
      <button className="seatVisit" onClick={() => open("loading")}>
        <Footprints size={16} />
        {tr("My seat")}
      </button>
      {passCode &&
        (verified || qr ? (
          <>
            <span className="seatBound">
              {verified ? <ShieldCheck size={16} /> : <QrCode size={16} />}
              {tr(verified ? "Verified · Transfer locked" : "QR check-in")}
            </span>
            <button
              className="simulateEntry"
              onClick={() => open("loading", true)}
            >
              {verified ? <ScanFace size={16} /> : <QrCode size={16} />}
              {tr("Simulate check-in")}
            </button>
          </>
        ) : (
          <div className="entryChoices">
            <strong>{tr("Choose check-in")}</strong>
            <button className="chooseQr" onClick={() => open("choose")}>
              <QrCode size={16} />
              {tr("QR code")}
            </button>
            <button className="verifySeat" onClick={verify}>
              <ScanFace size={16} />
              {tr("Verify Face ID")}
            </button>
          </div>
        ))}
      <dialog
        ref={modal}
        className="seatJourney"
        aria-label={tr(simulation ? "Simulate check-in" : "My seat")}
        data-phase={phase}
        onCancel={(e) => {
          if (e.target !== e.currentTarget) return;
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
        {phase === "choose" && (
          <section className="gatePrompt">
            <small>{label}</small>
            <h2>{tr("QR check-in")}</h2>
            <p>
              {tr(
                "Use this ticket’s QR code at the gate. We’ll email the PDF to your account. You can still transfer this ticket.",
              )}
            </p>
            <button className="primary confirmQr" onClick={choose}>
              {tr("Confirm QR check-in")}
            </button>
          </section>
        )}
        {(phase === "loading" || phase === "checking") && (
          <p className="journeyLoading">
            {tr(phase === "loading" ? "Loading stadium…" : "Checking ticket…")}
          </p>
        )}
        {terminal && (
          <div className="readerLayer" data-qr={qr} data-fallback={fallback}>
            <canvas ref={scanner} className="readerScene" />
            {qr && (
              <QRCodeCanvas
                ref={barcode}
                value={"WC2030:" + passCode}
                size={384}
                marginSize={4}
                level="M"
                className="readerCode"
              />
            )}
            {phase !== "gate" && (
              <div className="entrySignal" role="status">
                {tr(
                  phase === "approved"
                    ? "Access granted"
                    : qr
                      ? "Scanning ticket…"
                      : "Live images are matched and discarded.",
                )}
                {(qr || phase === "approved") && " · " + gateCode(block)}
              </div>
            )}
          </div>
        )}
        {(phase === "verify" ||
          phase === "gate" ||
          (phase === "reader" && !qr)) && (
          <FaceScan
            tapReader={phase === "reader" ? () => set("gate") : undefined}
            booking={booking}
            seat={seat}
            label={label}
            enrolled={status.enrolled}
            returning={status.verified}
            atGate={phase !== "verify"}
            close={close}
            confirmed={() => {
              if (current.current?.signal.aborted) return;
              if (phase !== "verify") set("approved");
              else {
                close();
                void refresh();
              }
            }}
          />
        )}
        {phase === "failed" && (
          <section className="gatePrompt">
            <h2>{tr("Access unavailable")}</h2>
            <p role="alert">{tr(message)}</p>
            <button
              className="gateReturn"
              onClick={() => {
                close();
                void refresh();
              }}
            >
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
        {phase === "seat" && suite && (
          <SuiteServices
            box={suite}
            atSeat={atSeat}
            fixture={fixture}
            action={visit}
            move={(x, y) => controls.current?.vip?.suite?.move(x, y)}
            inspect={inspect}
            dismiss={() => showInfo(undefined)}
            sitting={sitting}
          />
        )}
        {phase === "seat" && !suite && (
          <button className="glass seatReturn" onClick={close}>
            <Footprints size={18} /> {label} · {tr("Back to ticket")}
          </button>
        )}
      </dialog>
    </>
  );
}
