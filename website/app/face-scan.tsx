"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  LockKeyhole,
  RotateCcw,
  RotateCw,
  ScanFace,
  ShieldCheck,
} from "lucide-react";
import { api } from "../lib/office";
import { useLanguage } from "./language";

const cues = {
  CENTER: "Look straight at the camera",
  LEFT: "Turn your face to your left",
  RIGHT: "Turn your face to your right",
  TILT_LEFT: "Tilt your head to your left",
  TILT_RIGHT: "Tilt your head to your right",
};
const icons = {
  CENTER: ScanFace,
  LEFT: ArrowLeft,
  RIGHT: ArrowRight,
  TILT_LEFT: RotateCcw,
  TILT_RIGHT: RotateCw,
};
const hints = {
  NO_FACE: "Place your face inside the oval.",
  MULTIPLE: "Only one person should be in view.",
  ALIGN: "Center your face in the oval.",
  CLOSER: "Move a little closer.",
  BACK: "Move back a little.",
  LIGHT: "Face a light source and avoid glare.",
  FRONT: "Face forward, then move gently.",
  FROZEN: "Check that your camera is live.",
  HOLD: "Hold still for a moment.",
};
type Progress = {
  action: keyof typeof cues;
  hint: keyof typeof hints | null;
  step: number;
  total: number;
  complete: boolean;
  next: number;
};
type Begin = { id: string; progress: Progress };
type Stage = "notice" | "starting" | "scan" | "saving" | "done";
type Props = {
  tapReader?: () => void;
  booking: string;
  seat: number;
  label: string;
  enrolled: boolean;
  returning: boolean;
  atGate: boolean;
  close: () => void;
  confirmed: () => void;
};

function frame(video: HTMLVideoElement, ctx: CanvasRenderingContext2D) {
  const w = video.videoWidth,
    h = video.videoHeight,
    side = Math.min(w, h);
  if (!side) throw Error("No camera image. Check your camera and try again.");
  ctx.drawImage(
    video,
    (w - side) / 2,
    (h - side) / 2,
    side,
    side,
    0,
    0,
    384,
    384,
  );
  return new Promise<Blob>((resolve, reject) =>
    ctx.canvas.toBlob(
      (image) =>
        image
          ? resolve(image)
          : reject(Error("No camera image. Check your camera and try again.")),
      "image/jpeg",
      0.86,
    ),
  );
}
function cameraError(e: unknown) {
  if (e instanceof DOMException) {
    if (e.name === "NotAllowedError" || e.name === "SecurityError")
      return "Camera access is blocked. Allow the camera in your browser settings and try again.";
    if (e.name === "NotFoundError")
      return "No camera found. Connect a camera and try again.";
    return "Camera unavailable. Close other camera apps and try again.";
  }
  if (e instanceof TypeError)
    return "Connection interrupted. Start the scan again.";
  return (e as Error).message;
}

export function FaceScan({
  tapReader,
  booking,
  seat,
  label,
  enrolled,
  returning,
  atGate,
  close,
  confirmed,
}: Props) {
  const { tr } = useLanguage();
  const quick = returning && enrolled;
  const [stage, setStage] = useState<Stage>("notice");
  const [progress, show] = useState<Progress>();
  const [error, report] = useState("");
  const preview = useRef<HTMLVideoElement>(null);
  const active = useRef<AbortController | null>(null);
  useEffect(() => {
    function leave() {
      if (active.current) {
        active.current.abort();
        active.current = null;
        setStage("notice");
        report("Scan stopped when you left the page. Please try again.");
      }
    }
    const hide = () => {
      if (document.hidden) leave();
    };
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", hide);
    return () => {
      active.current?.abort();
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", leave);
    };
  }, []);
  async function start() {
    if (active.current) return;
    report("");
    show(undefined);
    setStage("starting");
    const run = new AbortController();
    const { signal } = run;
    active.current = run;
    let stream: MediaStream | undefined, id: string | undefined;
    const video = preview.current!;
    const capture = document.createElement("canvas");
    capture.width = capture.height = 384;
    const stop = () => {
      stream?.getTracks().forEach((track) => track.stop());
      if (video.srcObject === stream) video.srcObject = null;
      capture.width = capture.height = 0;
    };
    const cancel = () => {
      stop();
      if (id) {
        void api("ticket-face/cancel", { id }).catch(() => {});
        id = undefined;
      }
    };
    // Stop the camera even if a permission dialog, media playback or request hangs.
    const timeout = window.setTimeout(() => {
      if (active.current !== run) return;
      run.abort();
      active.current = null;
      setStage("notice");
      report("Scan expired. Please start again.");
    }, 75000);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timeout);
        cancel();
      },
      { once: true },
    );
    try {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia)
        throw Error("Open the app on localhost or HTTPS to use the camera.");
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: "user",
          width: { ideal: 720 },
          height: { ideal: 720 },
        },
      });
      if (signal.aborted) {
        stop();
        return;
      }
      video.srcObject = stream;
      await video.play();
      signal.throwIfAborted();
      const ctx = capture.getContext("2d", { alpha: false });
      if (!ctx)
        throw Error("No camera image. Check your camera and try again.");
      const begun = await api<Begin>(
        "ticket-face/start",
        { ticket: { booking, seat }, consent: true, quick },
        signal,
      );
      id = begun.id;
      signal.throwIfAborted();
      let current = begun.progress;
      setStage("scan");
      while (!current.complete) {
        show(current);
        await new Promise((resolve) => setTimeout(resolve, 230));
        signal.throwIfAborted();
        if (!stream.active || video.paused)
          throw Error("No camera image. Check your camera and try again.");
        const jpeg = await frame(video, ctx);
        signal.throwIfAborted();
        current = await api<Progress>(
          "ticket-face/frame/" + id + "/" + current.next,
          jpeg,
          signal,
        );
      }
      signal.throwIfAborted();
      stop();
      setStage("saving");
      const answer = await api<{ verified: boolean }>(
        "ticket-face/finish",
        { id },
        signal,
      );
      if (answer?.verified !== true)
        throw Error("Verification failed. Please try again.");
      id = undefined;
      signal.throwIfAborted();
      clearTimeout(timeout);
      setStage("done");
      await new Promise((resolve) => setTimeout(resolve, 700));
      if (!signal.aborted) confirmed();
    } catch (e) {
      if (!signal.aborted) {
        report(cameraError(e));
        setStage("notice");
      }
    } finally {
      clearTimeout(timeout);
      cancel();
      if (active.current === run) active.current = null;
    }
  }

  const scanning = stage === "scan" && progress;
  const Cue = progress ? icons[progress.action] : Camera;
  return (
    <>
      {tapReader && (
        <button
          className="tapReader"
          onClick={() => {
            tapReader();
            void start();
          }}
        >
          <ScanFace size={38} />
          {tr("Click to scan your face")}
        </button>
      )}
      <section
        hidden={!!tapReader}
        className="gatePrompt"
        data-scan={stage}
        aria-label={tr("Verify face")}
      >
        <small>{label}</small>
        {stage === "notice" ? (
          <>
            {quick ? (
              <>
                <h2>{tr("Quick face check")}</h2>
                <p>
                  {tr(
                    "Look straight at the camera once to continue to your seat. No turns or tilts.",
                  )}
                </p>
                <div className="faceMatchNote">
                  <LockKeyhole size={15} />
                  {tr("Live images are matched and discarded.")}
                </div>
              </>
            ) : (
              <>
                <h2>
                  {tr(
                    returning
                      ? "Set up face matching again"
                      : atGate
                        ? "Verify your face to enter"
                        : "Verify your face",
                  )}
                </h2>
                <p>
                  {tr(
                    returning
                      ? "Your saved face was deleted or expired. Complete the full scan again to continue."
                      : enrolled
                        ? "Look straight at the camera once. No turns or tilts."
                        : "Look straight at the camera once to set up face matching. No turns or tilts.",
                  )}
                </p>
                <div className="facePrivacy">
                  <LockKeyhole size={17} />
                  <span>
                    {tr(
                      "The server checks live images and discards them. An encrypted face reference is saved for 30 days. You can delete it in Profile.",
                    )}
                  </span>
                </div>
                {!returning && (
                  <p className="faceLock">
                    {tr(
                      "Verification permanently locks transfers for this seat.",
                    )}
                  </p>
                )}
              </>
            )}
            {error && (
              <p role="alert">
                {atGate && <strong>{tr("Access denied")} · </strong>}
                {tr(error)}
              </p>
            )}
            <button className="primary startScan" onClick={start}>
              <Camera size={19} />
              {tr(quick ? "Start camera" : "I agree · Start camera")}
            </button>
          </>
        ) : stage === "done" || stage === "saving" ? (
          <div className="faceSuccess" role="status">
            <ShieldCheck size={36} />
            <h2>
              {tr(stage === "done" ? "Face verified" : "Checking match…")}
            </h2>
          </div>
        ) : (
          <h2 aria-live="polite">
            {tr(scanning ? cues[progress.action] : "Starting camera…")}
          </h2>
        )}
        <div
          className="cameraFeed"
          hidden={stage !== "scan" && stage !== "starting"}
        >
          <video
            muted
            playsInline
            autoPlay
            ref={preview}
            aria-label={tr("Camera preview")}
          />
          <div
            className="faceGuide"
            data-hold={!!scanning && progress.hint === "HOLD"}
          />
          <span className="faceCue" aria-hidden="true">
            <Cue size={25} />
          </span>
        </div>
        {scanning && (
          <>
            <p className="cameraHint" aria-live="polite">
              {tr(
                progress.hint
                  ? hints[progress.hint]
                  : progress.action.startsWith("TILT")
                    ? "Bring your ear toward your shoulder."
                    : "Keep your face inside the oval.",
              )}
            </p>
            {!quick && (
              <div
                className="scanProgress"
                role="progressbar"
                aria-label={tr("Face scan")}
                aria-valuemin={0}
                aria-valuenow={progress.step}
                aria-valuemax={progress.total}
              >
                {Array.from({ length: progress.total }, (_, i) => (
                  <i
                    key={i}
                    data-filled={i < progress.step}
                    data-current={i === progress.step}
                  />
                ))}
              </div>
            )}
          </>
        )}
        {stage !== "saving" && stage !== "done" && (
          <button className="gateReturn" onClick={close}>
            {tr(stage === "notice" ? "Back to ticket" : "Cancel scan")}
          </button>
        )}
      </section>
    </>
  );
}

export function FaceReference() {
  const { tr } = useLanguage();
  const [state, set] = useState<"none" | "saved" | "confirm" | "removed">(
    "none",
  );
  const [error, report] = useState("");
  useEffect(() => {
    const run = new AbortController();
    api<{ enrolled: boolean }>("ticket-face/reference", undefined, run.signal)
      .then((info) => {
        if (info.enrolled) set("saved");
      })
      .catch(() => {
        if (!run.signal.aborted)
          report(
            "Could not load your face reference. Reopen your profile to retry.",
          );
      });
    return () => run.abort();
  }, []);
  if (state === "none") return error ? <p role="alert">{tr(error)}</p> : null;
  if (state === "removed")
    return (
      <p role="status">
        <Check size={16} /> {tr("Face reference deleted.")}
      </p>
    );
  if (state === "saved")
    return (
      <button onClick={() => set("confirm")}>
        <ScanFace size={17} /> {tr("Delete face reference")}
      </button>
    );
  return (
    <div className="officeBox">
      <p>
        {tr(
          "Delete your face reference? Verified seats stay locked. A new scan will set up a new reference.",
        )}
      </p>
      {error && <p role="alert">{tr(error)}</p>}
      <button
        onClick={async () => {
          try {
            await api("ticket-face/forget", {});
            set("removed");
          } catch (e) {
            report((e as Error).message);
          }
        }}
      >
        {tr("Delete face reference")}
      </button>
      <button onClick={() => set("saved")}>{tr("Cancel")}</button>
    </div>
  );
}
