import { useState, useEffect, useRef } from "react";
import { Bell, Check, Clock3 } from "lucide-react";
import { api, type Fixture, type User } from "../lib/office";
import { useLanguage } from "./language";
import "./match-access.css";

type Access = {
  position: number;
  expires: string | null;
  admitted: boolean;
  watching: boolean;
  room_limit: number;
};
export default function MatchAccess({
  match,
  user,
  map,
  login,
  exit,
}: {
  match: Fixture;
  user?: User;
  map: boolean;
  login: () => void;
  exit: () => void;
}) {
  const { tr, teams, locale } = useLanguage();
  const [access, set] = useState<Access>(),
    [error, fail] = useState(""),
    [busy, work] = useState(false);
  const revision = useRef(0);
  async function load(action?: string) {
    if (!user?.verified) {
      if (action) login();
      return;
    }
    const id = ++revision.current;
    if (action) work(true);
    try {
      const info = await api<Access>(
        action ? "room" : "room?fixture=" + match.id,
        action ? { fixture: match.id, action } : undefined,
      );
      if (id === revision.current) {
        set(info);
        fail("");
      }
    } catch (e) {
      if (id === revision.current) fail((e as Error).message);
    } finally {
      if (id === revision.current) work(false);
    }
  }
  useEffect(() => {
    void load();
    return () => {
      ++revision.current;
    };
  }, [match.room_limit, user?.verified]);
  const queued = !!access?.position;
  useEffect(() => {
    if (!user?.verified) return;
    if (!match.room_limit) {
      if (!access?.watching) return;
      const timer = setInterval(() => {
        if (!busy) void load();
      }, 15000);
      return () => clearInterval(timer);
    }
    let count = 0;
    const timer = setInterval(() => {
      if (!busy) void load(queued && ++count % 6 === 0 ? "join" : undefined);
    }, 5000);
    return () => clearInterval(timer);
  }, [queued, access?.watching, user?.verified, match.room_limit, busy]);
  const waiting = !!match.room_limit && !access?.admitted;
  const watch = (
    <button
      disabled={busy}
      className="watchSeat glass"
      onClick={() => void load(access?.watching ? "unwatch" : "watch")}
    >
      {access?.watching ? <Check size={15} /> : <Bell size={15} />}
      {tr(access?.watching ? "Leave waitlist" : "Join waitlist")}
    </button>
  );
  if (waiting)
    return (
      <div className="roomScreen">
        <section>
          <Clock3 size={32} />
          <p>{teams(match)}</p>
          <h2>{tr("Waiting room")}</h2>
          {access?.position ? (
            <>
              <strong>#{access.position}</strong>
              <p>
                {tr(
                  "Keep this tab open. You have ten minutes to reserve once admitted.",
                )}
              </p>
              <button disabled={busy} onClick={() => void load("leave")}>
                {tr("Leave queue")}
              </button>
            </>
          ) : (
            <>
              <p>
                {tr(
                  user?.verified
                    ? "Places are released in order. You’ll have ten minutes to reserve."
                    : "Places are released in order. Sign in to join the queue.",
                )}
              </p>
              <button
                className="primary"
                disabled={busy}
                onClick={() => void load("join")}
              >
                {tr(
                  user?.verified
                    ? "Join queue"
                    : user
                      ? "Verify email"
                      : "Sign in",
                )}
              </button>
            </>
          )}
          {error && <p role="alert">{tr(error)}</p>}
          <button onClick={exit}>{tr("Back to matches")}</button>
        </section>
      </div>
    );
  if (!map) return null;
  return (
    <div className="watchSlot">
      {watch}
      {access?.watching && (
        <small>{tr("We’ll notify you when a ticket is released.")}</small>
      )}
      {access?.admitted && access.expires && (
        <small>
          {tr("Reserve by")}{" "}
          {new Date(access.expires).toLocaleTimeString(locale)}
        </small>
      )}
      {error && <small role="alert">{tr(error)}</small>}
    </div>
  );
}
