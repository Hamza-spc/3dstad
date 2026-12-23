"use client";
import { useEffect, useState, type ReactNode } from "react";
import { Crown, Volume2, VolumeX, Ticket, X } from "lucide-react";
import { soundOn, graphicsKey, setGraphics } from "../lib/day";
import { useLanguage } from "./language";
import "./cinema.css";

export function Effects({
  open,
  ticket,
  tour,
}: {
  open: boolean;
  ticket: () => void;
  tour?: () => void;
}) {
  const { tr } = useLanguage();
  const [sound, setSound] = useState(false);
  useEffect(() => {
    const sync = () => {
      setSound(soundOn());
    };
    sync();
    window.addEventListener(graphicsKey, sync);
    return () => window.removeEventListener(graphicsKey, sync);
  }, []);
  return (
    <div className="cinemaTools">
      {tour && (
        <button
          className="glass"
          aria-label={tr("Stadium sound")}
          title={tr("Stadium sound")}
          aria-pressed={sound}
          onClick={() => setGraphics("sound", String(!sound))}
        >
          {sound ? <Volume2 size={16} /> : <VolumeX size={16} />}
        </button>
      )}
      <button className="glass" onClick={ticket} aria-expanded={open}>
        {open ? <X size={16} /> : <Ticket size={16} />}
        {tr("Ticket preview")}
      </button>
      {tour && (
        <button className="glass clubGold" onClick={tour}>
          <Crown size={16} />
          {tr("VIP lounge")}
        </button>
      )}
    </div>
  );
}
export function FloatingPass({ children }: { children: ReactNode }) {
  return (
    <div
      className="passStage"
      onPointerMove={(e) => {
        if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        const r = e.currentTarget.getBoundingClientRect();
        e.currentTarget.style.setProperty(
          "--turn",
          ((e.clientX - r.left) / r.width - 0.5) * 25 + "deg",
        );
        e.currentTarget.style.setProperty(
          "--lean",
          (0.5 - (e.clientY - r.top) / r.height) * 15 + "deg",
        );
      }}
      onPointerLeave={(e) => {
        e.currentTarget.removeAttribute("style");
      }}
    >
      <article className="passFloat">{children}</article>
    </div>
  );
}
