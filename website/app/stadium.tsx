"use client";
import Light, { Visuals } from "./light";
import { useLanguage } from "./language";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
} from "react";
import { skyboxes, openVipSeat, suiteNames } from "../lib/vip";
import "./skybox-gallery.css";
import {
  Building2,
  Armchair,
  ChevronLeft,
  Minus,
  Plus,
  Scan,
  LoaderCircle,
} from "lucide-react";
import { accessType, bankFor, zones, zoneLights } from "../lib/designs";
import { code, cost, type Blocks } from "../lib/model";
import type { Pose, Spot, Selection } from "../lib/stadium";

type Props = {
  fixture: number;
  base?: number;
  blocks: Blocks;
  sold: string[];
  view: MutableRefObject<Pose | null>;
  selected: string[];
  onSeat: (spot: Spot) => void;
  onSkybox?: (index: number) => void;
  back: () => void;
};
export default function Stadium({
  fixture,
  base,
  blocks,
  sold,
  view,
  selected,
  onSeat,
  onSkybox,
  back,
}: Props) {
  const { tr } = useLanguage();
  const enabled = !!onSkybox;
  const boxes = useMemo(
    () => (enabled ? skyboxes(fixture, blocks) : []),
    [enabled, fixture, blocks],
  );
  const taken = useMemo(() => new Set(sold), [sold]);
  const gallery = useRef<HTMLDivElement>(null);

  const canvas = useRef<HTMLCanvasElement>(null),
    overlay = useRef<HTMLCanvasElement>(null),
    ring = useRef<HTMLDivElement>(null);
  const controls = useRef<
    | {
        availability: (sold: string[]) => void;
        zoom: (factor: number) => void;
        reset: () => void;
        exterior: () => void;
        showGallery: () => void;
        overview: () => void;
      }
    | undefined
  >(undefined);
  const [status, setStatus] = useState("loading");
  const [outside, setOutside] = useState(!!view.current?.exterior);
  const [info, setInfo] = useState<Selection | null>(null);
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (
        e.key === "Escape" &&
        !document.querySelector("dialog[open]") &&
        !canvas.current?.closest("[inert]") &&
        (view.current?.focus ||
          view.current?.exterior ||
          view.current?.gallery) &&
        controls.current
      ) {
        e.stopPropagation();
        controls.current.overview();
      }
    };
    window.addEventListener("keydown", escape, true);
    return () => window.removeEventListener("keydown", escape, true);
  }, [view]);
  const pick = useRef(onSeat);
  pick.current = onSeat;
  const stock = useRef(sold);
  useEffect(() => {
    stock.current = sold;
    controls.current?.availability(sold);
  }, [sold]);
  const ids = selected.join(",");
  useEffect(() => {
    if (!canvas.current || !overlay.current || !Object.keys(blocks).length)
      return;
    const c = canvas.current,
      layer = overlay.current,
      abort = new AbortController();
    import("../lib/stadium")
      .then(async ({ stadium, indexSeats, initial }) => {
        if (abort.signal.aborted) return;
        const pose =
          view.current ??
          (view.current = initial(c.clientWidth < c.clientHeight));
        const initialStock = stock.current;
        const api = await stadium(
          c,
          indexSeats(blocks, initialStock),
          pose,
          ids.split(","),
          abort.signal,
          (s) => pick.current(s),
          (x, y, d, open) => {
            const el = ring.current;
            if (!el) return;
            el.style.display = d ? "block" : "none";
            el.style.transform =
              "translate(" + x + "px," + y + "px) translate(-50%,-50%)";
            el.style.width = el.style.height = d + "px";
            el.style.borderColor = open ? "#befaff" : "#fcda91";
          },
          layer,
          setInfo,
          fixture,
          setOutside,
          undefined,
          gallery.current && boxes.length === 3
            ? { boxes, element: gallery.current }
            : undefined,
        );
        if (!abort.signal.aborted) {
          controls.current = api;
          if (initialStock !== stock.current) api?.availability(stock.current);
          setStatus("ready");
        }
      })
      .catch(() => {
        if (!abort.signal.aborted) setStatus("error");
      });
    return () => {
      abort.abort();
      controls.current = undefined;
    };
  }, [blocks, ids, view, fixture, boxes]);
  return (
    <div className="stadium">
      <canvas
        className="arena3d"
        ref={canvas}
        tabIndex={0}
        aria-label={
          outside
            ? tr(
                "Exterior. Drag or use the arrows to orbit. Return to seats to choose a section.",
              )
            : info?.focused
              ? tr("Section ") +
                info.b +
                tr(
                  ". Select a seat for its view. Arrow keys move between seats, Enter previews and Escape returns to all sections.",
                )
              : tr(
                  "3D stadium. Select a section to see its seats. Drag to rotate, scroll or pinch to zoom. Use arrow keys and Enter to select a section.",
                )
        }
      />
      <canvas ref={overlay} aria-hidden="true" className="sectionOutline" />
      <div className="aim" ref={ring} />
      {boxes.length === 3 && (
        <div ref={gallery} className="skyGallery" data-mode="hidden">
          <button
            className="skySectionView"
            aria-label={tr("Skyboxes")}
            onClick={() => controls.current?.showGallery()}
          >
            <Building2 size={18} />
          </button>
          {boxes.map((box, i) => {
            const count = box.chairs.filter((c) =>
              openVipSeat(box, c, taken),
            ).length;
            return (
              <button
                key={box.key}
                className="skyBay"
                data-block={box.block}
                aria-label={
                  tr("Skybox") + " 0" + (i + 1) + " · " + tr(suiteNames[i])
                }
                onClick={() =>
                  view.current?.gallery || view.current?.focus
                    ? onSkybox?.(i)
                    : controls.current?.showGallery()
                }
              >
                <span>
                  <strong>
                    <b>0{i + 1}</b> {tr(suiteNames[i])}
                  </strong>
                  <small>
                    {count} / 5 · €{cost(fixture, box.block, base)}
                  </small>
                </span>
              </button>
            );
          })}
        </div>
      )}
      {status === "ready" &&
        !outside &&
        !info?.focused &&
        !view.current?.focus && (
          <div className="zoneKey glass">
            {zones.map((zone, i) => {
              const b = Object.keys(blocks).find(
                (b) => bankFor(+b)?.zone === i,
              );
              return (
                b && (
                  <span key={zone} title={tr(zone)}>
                    <i style={{ backgroundColor: zoneLights[i] }} />
                    <span>{i === 3 ? "VIP" : tr(zone)}</span> €
                    {cost(fixture, +b, base)}
                  </span>
                )
              );
            })}
          </div>
        )}
      {status !== "ready" && (
        <div className="waiting">
          {status === "loading" ? (
            <LoaderCircle className="spin" aria-label={tr("Loading stadium")} />
          ) : (
            <button className="glass" onClick={() => location.reload()}>
              {tr("Reload stadium")}
            </button>
          )}
        </div>
      )}
      <button
        className="returnToMatch round glass"
        aria-label={
          outside
            ? tr("Return to stadium seats")
            : info?.focused
              ? tr("Back to all sections")
              : tr("Back")
        }
        title={
          outside
            ? tr("Seats")
            : info?.focused
              ? tr("All sections")
              : tr("Back")
        }
        onClick={() =>
          (view.current?.focus ||
            view.current?.exterior ||
            view.current?.gallery) &&
          controls.current
            ? controls.current.overview()
            : back()
        }
      >
        <ChevronLeft />
      </button>
      <div
        className="sectionBadge glass"
        role="status"
        aria-live="polite"
        hidden={!info}
      >
        {info && (
          <>
            <strong>
              {tr("Section")} {info.b}
              {bankFor(info.b) && (
                <span className="zoneName">
                  {" "}
                  · {tr(zones[bankFor(info.b)!.zone])}
                </span>
              )}
            </strong>
            <span>
              {info.seat ? (
                <>
                  {tr("Row")} {info.seat.q[0]} {tr("· Seat")} {info.seat.q[1]}
                  {accessType(info.b, code(info.seat.q)) && (
                    <> · {tr(accessType(info.b, code(info.seat.q))!)}</>
                  )}
                </>
              ) : (
                <>
                  {info.available} {tr("available")}
                </>
              )}
            </span>
            <b className={info.seat && !info.seat.open ? "occupied" : ""}>
              {info.seat && !info.seat.open
                ? tr("Taken")
                : "€" + cost(fixture, info.b, base)}
            </b>
          </>
        )}
      </div>
      {status === "ready" && !info?.focused && (
        <button
          className="venueMode glass"
          onClick={() => controls.current?.exterior()}
          aria-label={
            outside
              ? tr("Show seating sections")
              : tr("Explore stadium exterior")
          }
        >
          {outside ? (
            <>
              <Armchair size={17} />
              {tr("Seats")}
            </>
          ) : (
            <>
              <Building2 size={17} />
              {tr("Exterior")}
            </>
          )}
        </button>
      )}
      <div className="cameraTools glass">
        <Light design={fixture} />
        {fixture >= 5 && <Visuals design={fixture} />}
        <button
          aria-label={tr("Zoom out")}
          title={tr("Zoom out")}
          onClick={() => controls.current?.zoom(0.6)}
        >
          <Minus />
        </button>
        <button
          aria-label={tr("Reset stadium view")}
          title={tr("Reset stadium view")}
          onClick={() => controls.current?.reset()}
        >
          <Scan />
        </button>
        <button
          aria-label={tr("Zoom in")}
          title={tr("Zoom in")}
          onClick={() => controls.current?.zoom(1.67)}
        >
          <Plus />
        </button>
      </div>
    </div>
  );
}
