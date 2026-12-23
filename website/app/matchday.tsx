"use client";
import { useLanguage } from "./language";
import { useEffect, useRef, useState, useCallback } from "react";
import {
  ArrowUpRight,
  ArrowDownLeft,
  Bell,
  CheckCircle2,
  Camera,
  ImageUp,
  ScanLine,
  Ticket,
  MessageSquare,
} from "lucide-react";
import { api, cleanEmailInput, type Fixture } from "../lib/office";
import { rows, type Order } from "../lib/model";

type Notice = {
  id: number;
  kind: keyof typeof headlines;
  fixture?: number;
  block?: number;
  seat?: number;
  created: string;
  seen: boolean;
};
type Feed = { unread: number; items: Notice[] };
type Props = {
  matches: Fixture[];
  run: (fn: () => Promise<void>) => Promise<void>;
};
const empty: Feed = { unread: 0, items: [] };
const headlines = {
  seatReleased: "Seats released · check availability",
  confirmed: "Booking confirmed",
  expired: "Your seat hold expired",
  cancelled: "Ticket cancelled",
  supportOpened: "Support request received",
  supportNew: "New support message",
  supportReply: "Support replied",
  invited: "A ticket is waiting for you",
  sent: "Transfer invitation sent",
  received: "Ticket added to your wallet",
  accepted: "Transfer accepted",
  declined: "Transfer declined",
  revoked: "Transfer cancelled",
  transferExpired: "Transfer expired",
  admitted: "Entry recorded",
};

export function useLive(
  spring: boolean | undefined,
  user: string | undefined,
  fixture: number | undefined,
  refresh: () => Promise<void>,
  sync: () => Promise<void>,
) {
  const [feed, setFeed] = useState<Feed>(empty),
    [online, setOnline] = useState(false);
  const revision = useRef(0);
  const load = useCallback(async () => {
    const id = ++revision.current;
    if (!user) {
      setFeed(empty);
      return;
    }
    const result = await api<Feed>("notifications");
    if (id === revision.current) setFeed(result);
  }, [user]);
  const latest = useRef({ refresh, sync, fixture });
  useEffect(() => {
    latest.current = { refresh, sync, fixture };
  }, [refresh, sync, fixture]);
  useEffect(() => {
    if (!spring) return;
    setOnline(false);
    let stopped = false,
      socket: WebSocket | undefined,
      retry = 500,
      timer: number,
      flush: number;
    let connected = false;
    let stock = false,
      account = false,
      catalog = false;
    const dispatch = (signal: string) => {
      stock ||= signal === "stock:" + latest.current.fixture;
      account ||= signal === "inbox";
      catalog ||= signal === "catalog";
      if (!stock && !account && !catalog) return;
      if (flush) return;
      flush = window.setTimeout(() => {
        flush = 0;
        if (stopped) return;
        if (account) void load().catch(() => {});
        if (catalog) void latest.current.sync().catch(() => {});
        if (stock || account || catalog) void latest.current.refresh();
        stock = account = catalog = false;
      }, 100);
    };
    function connect() {
      if (stopped || !window.WebSocket) return;
      const addr = new URL("/api/tifo/live", window.location.href);
      addr.protocol = addr.protocol === "https:" ? "wss:" : "ws:";
      try {
        socket = new WebSocket(addr);
      } catch {
        setOnline(false);
        return;
      }
      socket.onopen = () => {
        if (stopped) return;
        retry = 500;
        setOnline(true);
        // Initial loads run on mount. Only reconnects have a missed-event window.
        if (connected) dispatch("inbox");
        connected = true;
      };
      socket.onmessage = (e) => dispatch(e.data);
      socket.onclose = () => {
        if (stopped) return;
        setOnline(false);
        timer = window.setTimeout(connect, retry);
        retry = Math.min(30000, retry * 2);
      };
    }
    setFeed(empty);
    void load().catch(() => {});
    connect();
    const poll = setInterval(() => {
      if (!document.hidden && user) void load().catch(() => {});
    }, 15000);
    return () => {
      stopped = true;
      ++revision.current;
      clearInterval(poll);
      clearTimeout(timer);
      clearTimeout(flush);
      socket?.close();
    };
  }, [spring, user, load]);
  return { feed, load, online };
}

export function Notices({
  matches,
  run,
  feed,
  load,
  navigate,
}: Props & {
  feed: Feed;
  load: () => Promise<void>;
  navigate: (target: "wallet" | "support" | "transfers") => void;
}) {
  const { tr, teams, locale } = useLanguage();

  return (
    <>
      <div className="deskLine">
        <strong>
          {feed.unread} {tr("unread")}
        </strong>
        <button
          disabled={!feed.unread}
          onClick={() =>
            run(async () => {
              await api("notifications/read", { through: feed.items[0].id });
              await load();
            })
          }
        >
          {tr("Mark all read")}
        </button>
      </div>
      {!feed.items.length && <p>{tr("No notifications yet.")}</p>}
      {feed.items.map((n) => {
        const target = n.kind.startsWith("support")
          ? "support"
          : [
                "confirmed",
                "expired",
                "cancelled",
                "received",
                "admitted",
              ].includes(n.kind)
            ? "wallet"
            : "transfers";
        const Icon =
          target === "support"
            ? MessageSquare
            : target === "wallet"
              ? Ticket
              : Bell;
        return (
          <button
            key={n.id}
            className="noticeLine"
            data-new={!n.seen}
            onClick={() =>
              run(async () => {
                if (!n.seen) {
                  await api("notifications/read", { id: n.id });
                  await load();
                }
                if (n.kind === "seatReleased") location.assign("/?fixture="+n.fixture);
                else navigate(target);
              })
            }
          >
            <Icon size={20} />
            <span>
              <strong>{tr(headlines[n.kind])}</strong>
              <small>
                {teams(matches.find((f) => f.id === n.fixture))}
                {n.block && (
                  <>
                    {" "}
                    {tr("· Section")} {n.block}
                  </>
                )}
                {n.seat && <> · {tr(rows([n.seat]))}</>}
              </small>
              <time>{new Date(n.created).toLocaleString(locale)}</time>
            </span>
          </button>
        );
      })}
    </>
  );
}

export type SeatRef = { booking: string; seat: number };
type Offer = SeatRef & {
  id: string;
  incoming: boolean;
  fixture: number;
  block: number;
  status: string;
  contact: string;
  created: string;
};
export function passes(
  o: Order,
): Record<
  number,
  { code: string | null; admitted: string | null; pending: boolean; bound?: boolean; faceVerified?: boolean; qrSelected?: boolean }
> {
  return o.passes ? JSON.parse(o.passes) : {};
}
export function Transfers({
  matches,
  orders,
  initial,
  run,
  refresh,
  feed,
}: Props & {
  orders: Order[];
  initial?: SeatRef;
  refresh: () => Promise<void>;
  feed: Feed;
}) {
  const { tr, teams, locale } = useLanguage();

  const [list, setList] = useState<Offer[]>([]),
    [message, tell] = useState("");
  const choices = orders.flatMap((o) =>
    o.seats.flatMap((seat) => {
      const pass = passes(o)[seat];
      if (
        !pass?.code ||
        pass.bound ||
        pass.pending ||
        Date.parse(matches.find((m) => m.id === o.fixture)?.kickoff || "") <=
          Date.now()
      )
        return [];
      return [
        {
          booking: o.booking,
          seat,
          label:
            teams(matches.find((f) => f.id === o.fixture)) +
            " · " +
            o.block +
            " · " +
            tr(rows([seat])),
        },
      ];
    }),
  );
  const load = async () => setList(await api<Offer[]>("transfers"));
  useEffect(() => {
    let active = true;
    api<Offer[]>("transfers")
      .then((v) => {
        if (active) setList(v);
      })
      .catch((e) => {
        if (active) tell(e.message);
      });
    return () => {
      active = false;
    };
  }, [feed.items[0]?.id]);
  function decide(id: string, status: string) {
    run(async () => {
      await api("transfers/decision", { id, status });
      await Promise.all([load(), refresh()]);
      tell(
        status === "ACCEPTED"
          ? "Ticket added to your wallet"
          : status === "DECLINED"
            ? "Transfer declined"
            : "Transfer cancelled",
      );
    });
  }
  const cards = list.map((item) => (
    <div key={item.id} className="officeBox">
      <strong>
        {item.incoming ? (
          <ArrowDownLeft size={16} />
        ) : (
          <ArrowUpRight size={16} />
        )}{" "}
        {teams(matches.find((f) => f.id === item.fixture))}
      </strong>
      <small>
        {tr("Section")} {item.block} · {tr(rows([item.seat]))}
      </small>
      <p>
        {item.incoming ? tr("Sender") : tr("To")} <bdi>{item.contact}</bdi>
      </p>
      {item.status === "PENDING" ? (
        item.incoming ? (
          <div className="officeTools">
            <button
              className="primary"
              onClick={() => decide(item.id, "ACCEPTED")}
            >
              {tr("Accept ticket")}
            </button>
            <button onClick={() => decide(item.id, "DECLINED")}>
              {tr("Decline")}
            </button>
          </div>
        ) : (
          <button onClick={() => decide(item.id, "REVOKED")}>
            {tr("Cancel transfer")}
          </button>
        )
      ) : (
        <small>
          {tr(item.status)} ·{" "}
          {new Date(item.created).toLocaleDateString(locale)}
        </small>
      )}
    </div>
  ));
  return (
    <>
      {message && <p role="status">{tr(message)}</p>}
      {cards.filter((_, i) => list[i].status === "PENDING")}
      {!!choices.length && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget,
              data = new FormData(form);
            const choice = choices.find(
              (c) => c.booking + "-" + c.seat === data.get("ticket"),
            );
            if (!choice) return;
            run(async () => {
              await api("transfers", {
                booking: choice.booking,
                seat: choice.seat,
                email: data.get("email"),
              });
              form.reset();
              await Promise.all([load(), refresh()]);
              tell("Transfer invitation sent");
            });
          }}
        >
          <h3>{tr("Send a ticket")}</h3>
          <label>
            {tr("Ticket")}
            <select
              key={initial?.booking + "-" + initial?.seat}
              name="ticket"
              defaultValue={initial && initial.booking + "-" + initial.seat}
              required
            >
              {choices.map((c) => (
                <option
                  key={c.booking + "-" + c.seat}
                  value={c.booking + "-" + c.seat}
                >
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            {tr("Recipient email")}
            <input
              type="email"
              onInput={cleanEmailInput}
              onBlur={cleanEmailInput}
              name="email"
              autoComplete="off"
              required
              maxLength={254}
            />
          </label>
          <small>
            {tr(
              "Use a verified account. Entry pauses until the transfer is resolved. Acceptance replaces your QR code. Refunds go to the original buyer.",
            )}
          </small>
          <button className="primary">{tr("Send invitation")}</button>
        </form>
      )}
      {!choices.length && !list.length && (
        <p>{tr("No tickets to transfer yet.")}</p>
      )}
      {list.some((x) => x.status !== "PENDING") && <h3>{tr("History")}</h3>}
      {cards.filter((_, i) => list[i].status !== "PENDING")}
    </>
  );
}

type GateResult = {
  fixture: number;
  block: number;
  seat: number;
  admitted: boolean;
};
async function decode(image: CanvasImageSource, width: number, height: number) {
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 1100 / Math.max(width, height));
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const jsQR = (await import("jsqr")).default;
  return jsQR(data, canvas.width, canvas.height)?.data;
}
export function Scanner({ matches, run }: Props) {
  const { tr, teams, day } = useLanguage();

  const [fixture, setFixture] = useState(matches[0].id),
    [value, setValue] = useState(""),
    [result, setResult] = useState<GateResult>(),
    [error, fail] = useState(""),
    [camera, setCamera] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  function reset() {
    setCamera(false);
    fail("");
    setResult(undefined);
    setValue("");
  }
  function check(raw: string, admit = false) {
    setCamera(false);
    setResult(undefined);
    fail("");
    const code = raw.trim().replace(/^WC2030:/, "");
    setValue(code);
    if (!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(code)) {
      fail("Invalid ticket code.");
      return;
    }
    run(async () => {
      try {
        const next = await api<GateResult>("staff/scan", {
          fixture,
          code,
          admit,
        });
        setResult(next);
        if (next.admitted) setValue("");
      } catch (e) {
        fail((e as Error).message);
      }
    });
  }
  useEffect(() => {
    if (!camera) return;
    const v = video.current!;
    let stream: MediaStream | undefined,
      stopped = false,
      timeout: number;
    function stop() {
      stream?.getTracks().forEach((t) => t.stop());
      v.srcObject = null;
      clearTimeout(timeout);
    }
    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (stopped) {
          stop();
          return;
        }
        v.srcObject = stream;
        await v.play();
        async function frame() {
          if (stopped) return;
          const data =
            v.readyState >= 2
              ? await decode(v, v.videoWidth, v.videoHeight)
              : null;
          if (stopped) return;
          if (data) {
            check(data);
            return;
          }
          timeout = window.setTimeout(
            () => void frame().catch(unavailable),
            220,
          );
        }
        await frame();
      } catch {
        unavailable();
      }
    }
    function unavailable() {
      if (!stopped) {
        setCamera(false);
        fail("Camera unavailable. Upload a QR image or enter the code.");
      }
    }
    void start();
    return () => {
      stopped = true;
      stop();
    };
  }, [camera]);
  return (
    <>
      <label>
        {tr("Match")}
        <select
          value={fixture}
          onChange={(e) => {
            reset();
            setFixture(Number(e.target.value));
          }}
        >
          {matches.map((m) => (
            <option value={m.id} key={m.id}>
              {teams(m)} · {day(m)}
            </option>
          ))}
        </select>
      </label>
      <div className="scanField">
        {camera ? (
          <video ref={video} muted playsInline />
        ) : result ? (
          <>
            <CheckCircle2 size={42} />
            <strong>
              {result.admitted ? tr("Entry recorded") : tr("Ticket valid")}
            </strong>
            <p>
              {tr("Section")} {result.block} · {tr(rows([result.seat]))}
            </p>
          </>
        ) : (
          <>
            <ScanLine size={50} />
            <strong>{tr("Scan one seat at a time")}</strong>
            <small>{tr("Demo admission only")}</small>
          </>
        )}
      </div>
      {error && <p role="alert">{tr(error)}</p>}
      {result ? (
        <>
          {!result.admitted && (
            <button className="primary" onClick={() => check(value, true)}>
              {tr("Confirm entry")}
            </button>
          )}
          <button onClick={reset}>{tr("Scan next ticket")}</button>
        </>
      ) : (
        <>
          <div className="officeTools">
            <button
              onClick={() => {
                fail("");
                setCamera(!camera);
              }}
            >
              <Camera size={17} />
              {camera ? tr("Stop camera") : tr("Use camera")}
            </button>
            {!camera && (
              <label className="upload">
                <ImageUp size={17} />
                {tr("Upload QR")}
                <input
                  type="file"
                  accept="image/*"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    try {
                      const bmp = await createImageBitmap(file);
                      try {
                        check((await decode(bmp, bmp.width, bmp.height)) || "");
                      } finally {
                        bmp.close();
                      }
                    } catch {
                      fail("Could not read this image.");
                    }
                  }}
                />
              </label>
            )}
          </div>
          {!camera && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                check(value);
              }}
            >
              <label>
                {tr("Ticket code")}
                <input
                  required
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  dir="ltr"
                  maxLength={60}
                />
              </label>
              <button>{tr("Check ticket")}</button>
            </form>
          )}
        </>
      )}
    </>
  );
}
