"use client";
import { useLanguage } from "./language";
import { useState, useEffect, useRef, type FormEvent } from "react";
import {
  X,
  Clock3,
  ShieldCheck,
  UserCircle,
  Headphones,
  ArrowLeft,
  Ticket,
  CheckCircle2,
  ScanLine,
  Wallet,
  Download,
  RefreshCw,
} from "lucide-react";
import {
  api,
  type User,
  type Fixture,
  type Hold,
  type Rule,
} from "../lib/office";
import { rows, type Order } from "../lib/model";
import {
  Notices,
  Scanner,
  Transfers,
  type SeatRef,
  type useLive,
} from "./matchday";
import GoogleButton from "./google";
import "./office.css";
import "./matchday.css";

export type Panel =
  | "notifications"
  | "transfers"
  | "scanner"
  | "login"
  | "signup"
  | "forgot"
  | "verify"
  | "reset"
  | "profile"
  | "support"
  | "staff"
  | "admin"
  | "checkout";
type Props = {
  user?: User;
  googleClientId?: string;
  googleLinked?: boolean;
  panel: Panel;
  live: ReturnType<typeof useLive>;
  refresh: () => Promise<void>;
  wallet: () => void;
  transfer?: SeatRef;
  token: string;
  hold?: Hold;
  matches: Fixture[];
  orders: Order[];
  close: () => void;
  open: (p: Panel) => void;
  sync: () => Promise<void>;
  finish: (id: string, release: boolean) => Promise<void>;
};
type Run = (fn: () => Promise<void>) => Promise<void>;
type Data = Record<string, string>;
function submit(fn: (v: Data) => void) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    fn(Object.fromEntries(new FormData(e.currentTarget)) as Data);
  };
}
function Field({
  label,
  name,
  type = "text",
  value,
  required = true,
  autoComplete,
  min,
  max,
}: {
  label: string;
  name: string;
  type?: string;
  value?: string | number;
  required?: boolean;
  autoComplete?: string;
  min?: number;
  max?: number;
}) {
  return (
    <label>
      {label}
      <input
        name={name}
        type={type}
        defaultValue={value}
        required={required}
        min={min}
        max={max}
        autoComplete={autoComplete}
        minLength={autoComplete === "new-password" ? 12 : undefined}
      />
    </label>
  );
}
const titles = {
  notifications: "Notifications",
  transfers: "Ticket transfers",
  scanner: "Gate scanner",
  login: "Welcome back",
  signup: "Create your account",
  forgot: "Reset your password",
  reset: "Choose a new password",
  verify: "Verify your email",
  profile: "Your account",
  support: "Support",
  staff: "Ticket desk",
  admin: "Administration",
  checkout: "Review your seats",
};
const date = (locale: string, v: string) =>
  new Date(v).toLocaleString(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  });

function Checkout({
  hold,
  matches,
  finish,
  run,
}: {
  hold: Hold;
  matches: Fixture[];
  finish: Props["finish"];
  run: Run;
}) {
  const { tr, teams } = useLanguage();

  const [now, tick] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const left = Math.max(0, Math.ceil((Date.parse(hold.expires) - now) / 1000));
  return (
    <>
      <div className="officeBox">
        <span className="timer">
          <Clock3 size={17} />
          {left
            ? tr("Held for ") +
              Math.floor(left / 60) +
              ":" +
              String(left % 60).padStart(2, "0")
            : tr("Hold ended")}
        </span>
        <h3>{teams(matches.find((f) => f.id === hold.fixture))}</h3>
        <p>
          {tr("Section")} {hold.block} · {tr(rows(JSON.parse(hold.codes)))}
        </p>
        <strong>
          {tr("Total €")}
          {hold.amount}
        </strong>
      </div>
      <p>
        {hold.url
          ? tr("Stripe test mode. Use a test card only.")
          : tr("Demo booking. No payment will be taken.")}
      </p>
      {!!left && (
        <button
          className="primary"
          onClick={() =>
            hold.url
              ? window.location.assign(hold.url)
              : run(() => finish(hold.booking, false))
          }
        >
          {hold.url ? tr("Continue to Stripe") : tr("Confirm booking")}
        </button>
      )}
      <button onClick={() => run(() => finish(hold.booking, true))}>
        {left ? tr("Release seats") : tr("Return to seats")}
      </button>
    </>
  );
}
export default function Office(props: Props) {
  const { tr } = useLanguage();

  const {
    panel: p,
    user: u,
    hold,
    matches,
    orders,
    close,
    open,
    token,
    sync,
    finish,
  } = props;
  const [error, fail] = useState(""),
    [notice, tell] = useState(""),
    [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const run: Run = async (fn) => {
    if (busy) return;
    setBusy(true);
    fail("");
    tell("");
    try {
      await fn();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    const d = dialog.current!;
    d.showModal();
    return () => d.close();
  }, []);
  function auth(v: Data) {
    run(async () => {
      if (p === "profile") {
        await api("profile", v);
        await sync();
        tell("Profile updated.");
        return;
      }
      if (p === "signup") {
        await api("auth/signup", v);
        await api("auth/login", { email: v.email, password: v.password });
        await sync();
        open("profile");
        return;
      }
      if (p === "login") {
        await api("auth/login", v);
        await sync();
        close();
        return;
      }
      if (p === "forgot") {
        await api("auth/forgot", v);
        tell("If the account exists, check your email for a reset link.");
        return;
      }
      await api("auth/" + p, { token, ...v });
      await sync();
      tell(
        p === "verify"
          ? "Email verified. You can book your seat."
          : "Password changed. Sign in with your new password.",
      );
    });
  }
  const google = props.googleClientId && (
    <GoogleButton
      clientId={props.googleClientId}
      link={p === "profile"}
      submit={(credential) =>
        run(async () => {
          const link = p === "profile";
          await api("auth/google", { credential, link });
          await sync();
          if (link) tell("Google connected. You can sign in either way.");
          else close();
        })
      }
    />
  );
  const wide = ["support", "admin", "staff", "scanner"].includes(p);
  return (
    <dialog
      ref={dialog}
      className={
        "office " + (wide ? "wide" : "") + (p === "admin" ? " adminShell" : "")
      }
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      onClick={(e) => {
        if (!busy && e.target === dialog.current) close();
      }}
      aria-labelledby="office-title"
    >
      <div className="officeInner">
        <div className="officeHead">
          <div>
            <small>WC 2030 MOROCCO / {tr(u?.role || "FAN ACCESS")}</small>
            <h2 id="office-title">{tr(titles[p])}</h2>
          </div>
          <button
            className="round glass"
            aria-label={tr("Close")}
            disabled={busy}
            onClick={close}
          >
            <X size={18} />
          </button>
        </div>
        {error && <p role="alert">{tr(error)}</p>}
        {notice && <p role="status">{tr(notice)}</p>}
        <fieldset className="officeBody" disabled={busy}>
          {wide && u && (
            <div className="officeNav">
              <button onClick={() => open("profile")}>
                <UserCircle size={16} />
                {tr("Profile")}
              </button>
              <button
                aria-pressed={p === "support"}
                onClick={() => open("support")}
              >
                <Headphones size={16} />
                {tr("Support")}
              </button>
              {u.role !== "CUSTOMER" && (
                <button
                  aria-pressed={p === "staff"}
                  onClick={() => open("staff")}
                >
                  <Ticket size={16} />
                  {tr("Bookings")}
                </button>
              )}
              {u.role !== "CUSTOMER" && (
                <button
                  aria-pressed={p === "scanner"}
                  onClick={() => open("scanner")}
                >
                  {tr("Gate scanner")}
                </button>
              )}
              {u.role === "ADMIN" && (
                <button
                  aria-pressed={p === "admin"}
                  onClick={() => open("admin")}
                >
                  <ShieldCheck size={16} />
                  {tr("Manage")}
                </button>
              )}
            </div>
          )}
          {p === "scanner" && u && u.role !== "CUSTOMER" ? (
            <Scanner {...{ matches, run }} />
          ) : p === "notifications" && u ? (
            <Notices
              {...{ matches, run }}
              feed={props.live.feed}
              load={props.live.load}
              navigate={(target) =>
                target === "wallet" ? props.wallet() : open(target)
              }
            />
          ) : p === "transfers" && u ? (
            <Transfers
              {...{ matches, run, orders }}
              initial={props.transfer}
              feed={props.live.feed}
              refresh={async () => {
                await Promise.all([props.refresh(), props.live.load()]);
              }}
            />
          ) : p === "checkout" && !hold ? (
            <p>
              {tr(
                "This hold has ended. Check My tickets or choose seats again.",
              )}
            </p>
          ) : p === "checkout" && hold ? (
            <Checkout hold={hold} matches={matches} finish={finish} run={run} />
          ) : p === "profile" && u ? (
            <>
              <div className="officeBox">
                <strong>{u.email}</strong>
                {props.googleLinked && (
                  <span className="timer">
                    <CheckCircle2 size={16} /> {tr("Google connected")}
                  </span>
                )}
                {u.verified ? (
                  <span className="timer">
                    <CheckCircle2 size={16} /> {tr("Verified")}
                  </span>
                ) : (
                  <>
                    <p>
                      {tr(
                        "Check your email to verify your account before booking. Open the link, then return here and refresh.",
                      )}
                    </p>
                    <button
                      onClick={() =>
                        run(async () => {
                          await api("profile/resend", {});
                          tell("Verification email queued.");
                        })
                      }
                    >
                      {tr("Resend verification")}
                    </button>
                  </>
                )}
              </div>
              {u.verified && !props.googleLinked && google}
              <form onSubmit={submit(auth)}>
                <Field label={tr("Display name")} name="name" value={u.name} />
                <button>{tr("Save profile")}</button>
              </form>
              {u.verified && (
                <button className="primary" onClick={() => open("support")}>
                  <Headphones size={18} />
                  {u.role === "CUSTOMER"
                    ? tr("Contact support")
                    : tr("Support inbox")}
                </button>
              )}
              {u.role !== "CUSTOMER" && (
                <button onClick={() => open("scanner")}>
                  {tr("Gate scanner")}
                </button>
              )}
              {u.role !== "CUSTOMER" && (
                <button onClick={() => open("staff")}>
                  {tr("Manage bookings")}
                </button>
              )}
              {u.role === "ADMIN" && (
                <button onClick={() => open("admin")}>
                  {tr("Admin dashboard")}
                </button>
              )}
              <button
                onClick={() =>
                  run(async () => {
                    await api("auth/logout", {});
                    window.location.replace("/");
                  })
                }
              >
                {tr("Sign out")}
              </button>
            </>
          ) : p === "support" && u ? (
            <Inbox {...{ orders, matches, run, user: u }} />
          ) : p === "staff" && u && u.role !== "CUSTOMER" ? (
            <Desk {...{ matches, run, sync }} />
          ) : p === "admin" && u?.role === "ADMIN" ? (
            <Admin {...{ matches, run, sync, user: u }} />
          ) : (
            <>
              {(p === "login" || p === "signup") && google}
              {!(notice && (p === "reset" || p === "verify")) && (
                <form onSubmit={submit(auth)}>
                  {p === "signup" && (
                    <Field
                      label={tr("Display name")}
                      name="name"
                      autoComplete="name"
                    />
                  )}
                  {["login", "signup", "forgot"].includes(p) && (
                    <Field
                      label={tr("Email")}
                      name="email"
                      type="email"
                      autoComplete="email"
                    />
                  )}
                  {p === "verify" && (
                    <p>
                      {tr(
                        "Confirm this email address to unlock booking and support.",
                      )}
                    </p>
                  )}
                  {["login", "signup", "reset"].includes(p) && (
                    <Field
                      label={
                        p === "login"
                          ? tr("Password")
                          : tr("Password · 12 or more characters")
                      }
                      name="password"
                      type="password"
                      autoComplete={
                        p === "login" ? "current-password" : "new-password"
                      }
                    />
                  )}
                  <button className="primary">
                    {busy
                      ? tr("Please wait…")
                      : p === "login"
                        ? tr("Sign in")
                        : p === "signup"
                          ? tr("Sign up")
                          : p === "forgot"
                            ? tr("Send reset link")
                            : p === "verify"
                              ? tr("Verify email")
                              : tr("Save password")}
                  </button>
                </form>
              )}
              {p === "login" ? (
                <>
                  <button onClick={() => open("signup")}>
                    {tr("Create account")}
                  </button>
                  <button onClick={() => open("forgot")}>
                    {tr("Forgot password?")}
                  </button>
                </>
              ) : (
                <button onClick={() => (u ? close() : open("login"))}>
                  {u ? tr("Back to matches") : tr("Back to sign in")}
                </button>
              )}
            </>
          )}
        </fieldset>
      </div>
    </dialog>
  );
}

type Thread = {
  id: string;
  subject: string;
  email: string;
  status: string;
  booking?: string;
  assignee?: string;
  preview: string;
  updated: string;
};
type Message = {
  id: number;
  body: string;
  name: string;
  role: string;
  author: string;
  created: string;
};
function Inbox({
  orders,
  matches,
  user,
  run,
}: {
  orders: Order[];
  matches: Fixture[];
  user: User;
  run: Run;
}) {
  const { tr, teams, locale } = useLanguage();

  const [draft, setDraft] = useState("");
  const [list, set] = useState<Thread[]>([]),
    [active, pick] = useState(""),
    [msgs, show] = useState<Message[]>([]),
    [filter, search] = useState("");
  const current = list.find((x) => x.id === active),
    staff = user.role !== "CUSTOMER";
  async function load() {
    set(await api<Thread[]>("cases"));
  }
  useEffect(() => {
    void run(load);
  }, []);
  useEffect(() => {
    let alive = true;
    async function poll() {
      const items = await api<Thread[]>("cases");
      const replies =
        active && active !== "new"
          ? await api<Message[]>("cases/" + active)
          : [];
      if (alive) {
        set(items);
        show(replies);
      }
    }
    if (active && active !== "new") void run(poll);
    const t = setInterval(() => poll().catch(() => {}), 10000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [active]);
  if (active === "new")
    return (
      <form
        onSubmit={submit((v) =>
          run(async () => {
            const { id } = await api<{ id: string }>("cases", {
              ...v,
              booking: v.booking || null,
            });
            await load();
            pick(id);
          }),
        )}
      >
        <label>
          {tr("Booking")}{" "}
          <select name="booking">
            <option value="">{tr("General enquiry")}</option>
            {orders.map((o) => (
              <option key={o.booking} value={o.booking}>
                {teams(matches.find((f) => f.id === o.fixture))} ·{" "}
                {tr(rows(o.seats))}
              </option>
            ))}
          </select>
        </label>
        <Field label={tr("Subject")} name="subject" max={120} />
        <label>
          {tr("How can we help?")}{" "}
          <textarea
            name="body"
            required
            maxLength={3000}
            placeholder={tr(
              "For an extra ticket, include the row and seat you want to cancel.",
            )}
          />
        </label>
        <button className="primary">{tr("Send message")}</button>
        <button type="button" onClick={() => pick("")}>
          {tr("Cancel")}
        </button>
      </form>
    );
  if (current)
    return (
      <>
        <button
          className="backLink"
          onClick={() => {
            pick("");
            show([]);
            setDraft("");
          }}
        >
          <ArrowLeft size={16} />
          {tr("All conversations")}
        </button>
        <h3>{current.subject}</h3>
        <small>
          {tr(current.status)} · {current.email}{" "}
          {current.assignee && " · Assigned to " + current.assignee}
        </small>
        {current.booking && (
          <div className="officeBox">
            <small>
              {tr("Booking")} {current.booking}
            </small>
            {staff && (
              <Desk
                matches={matches}
                run={run}
                sync={load}
                booking={current.booking}
              />
            )}
          </div>
        )}
        <div className="messages" aria-live="polite">
          {msgs.map((x) => (
            <article className={x.author === user.id ? "mine" : ""} key={x.id}>
              <small>
                {x.name} · {tr(x.role)} · {date(locale, x.created)}
              </small>
              <p>{x.body}</p>
            </article>
          ))}
        </div>
        <form
          onSubmit={submit((v) =>
            run(async () => {
              await api("cases/" + active, v);
              setDraft("");
              await load();
              show(await api<Message[]>("cases/" + active));
            }),
          )}
        >
          <label>
            {tr("Reply")}{" "}
            <textarea
              name="body"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              required
              maxLength={3000}
            />
          </label>
          {staff && (
            <label>
              {tr("Case status")}{" "}
              <select name="status" defaultValue="IN_PROGRESS">
                <option value="IN_PROGRESS">{tr("In progress")}</option>
                <option value="RESOLVED">{tr("Resolved")}</option>
                <option value="OPEN">{tr("Open")}</option>
              </select>
            </label>
          )}
          <button className="primary">{tr("Send reply")}</button>
        </form>
      </>
    );
  return (
    <>
      <div className="officeTools">
        <input
          aria-label={tr("Search support")}
          placeholder={tr("Search conversations")}
          value={filter}
          onChange={(e) => search(e.target.value)}
        />
        <button className="primary" onClick={() => pick("new")}>
          {tr("New request")}
        </button>
      </div>
      {!list.length && <p>{tr("Your inbox is empty.")}</p>}
      {list
        .filter((x) =>
          [x.subject, x.email, x.status, x.preview]
            .join(" ")
            .toLowerCase()
            .includes(filter.toLowerCase()),
        )
        .map((x) => (
          <button className="officeBox" key={x.id} onClick={() => pick(x.id)}>
            <small>
              {tr(x.status)} · {date(locale, x.updated)} · {x.email}
            </small>
            <strong>{x.subject}</strong>
            <p>{x.preview.slice(0, 150)}</p>
          </button>
        ))}
    </>
  );
}

type Line = {
  id: string;
  fixture: number;
  name: string;
  email: string;
  active: boolean;
  price: number;
  block: number;
  seat: number;
  admitted?: string;
  cancellable: boolean;
  refund_state: string;
};
type Tools = { matches: Fixture[]; run: Run; sync: () => Promise<void> };
function Desk({ matches, run, sync, booking }: Tools & { booking?: string }) {
  const { tr, teams } = useLanguage();

  const [lines, set] = useState<Line[]>([]),
    [q, search] = useState(booking || ""),
    [selected, choose] = useState("");
  async function load(query = q) {
    set(await api<Line[]>("staff/bookings?q=" + encodeURIComponent(query)));
  }
  useEffect(() => {
    void load().catch((e) =>
      run(async () => {
        throw e;
      }),
    );
  }, [booking]);
  return (
    <>
      {!booking && (
        <form
          className="officeTools"
          onSubmit={submit((v) =>
            run(async () => {
              search(v.q);
              await load(v.q);
            }),
          )}
        >
          <input
            name="q"
            aria-label={tr("Search bookings")}
            placeholder={tr("Email or booking number")}
          />
          <button>{tr("Search")}</button>
        </form>
      )}
      {!lines.length && <p>{tr("No bookings found.")}</p>}
      {lines.map((t) => {
        const key = t.id + "-" + t.seat;
        return (
          <div key={key} className="deskLine">
            <div>
              <strong>
                {teams(matches.find((f) => f.id === t.fixture))} · €{t.price}
              </strong>
              <p>
                {tr("Section")} {t.block} · {tr(rows([t.seat]))}
              </p>
              {!booking && (
                <small>
                  {t.email} · {t.id}
                </small>
              )}
            </div>
            {t.admitted ? (
              <small>{tr("Entry recorded")}</small>
            ) : !t.active ? (
              <small>
                {tr("Cancelled ·")} {t.refund_state}
              </small>
            ) : !t.cancellable ? (
              <small>{tr("Deadline passed")}</small>
            ) : selected !== key ? (
              <button onClick={() => choose(key)}>{tr("Cancel ticket")}</button>
            ) : (
              <form
                onSubmit={submit((v) =>
                  run(async () => {
                    await api("staff/cancel", {
                      booking: t.id,
                      seat: t.seat,
                      reason: v.reason,
                    });
                    choose("");
                    await load();
                    await sync();
                  }),
                )}
              >
                <Field label={tr("Reason for cancellation")} name="reason" />
                <button className="danger">
                  {tr("Confirm cancellation · €")}
                  {t.price}
                </button>
                <button type="button" onClick={() => choose("")}>
                  {tr("Keep ticket")}
                </button>
              </form>
            )}
          </div>
        );
      })}
    </>
  );
}
type Venue = { id: number; name: string; city: string; design: number };
type Stats = {
  capacity: number;
  admitted: number;
  held: number;
  id: number;
  orders: number;
  sold: number;
  cancelled: number;
  revenue: number;
  refunds: number;
};
type Dashboard = {
  users: (User & { enabled: boolean })[];
  venues: Venue[];
  sections: { block: number; capacity: number }[];
  overrides: Rule[];
  reports: Stats[];
  audit: {
    id: number;
    email: string;
    created: string;
    action: string;
    detail: string;
  }[];
  unsent: number;
  openCases: number;
  pendingTransfers: number;
};
const localTime = (s?: string) =>
  s
    ? new Date(Date.parse(s) - new Date(s).getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16)
    : "";
function Analytics({
  data,
  matches,
  reload,
}: {
  data: Dashboard;
  matches: Fixture[];
  reload: () => void;
}) {
  const { tr, teams, locale, day } = useLanguage();

  const [filter, choose] = useState(-1);
  const reports = data.reports.filter((r) => filter === -1 || r.id === filter);
  function sum(k: keyof Stats) {
    return reports.reduce((n, r) => n + r[k], 0);
  }
  const money = (v: number) => "€" + v.toLocaleString(locale);
  const rate = (a: number, b: number) => (b ? Math.min(100, (100 * a) / b) : 0);
  const caption = (n: number) =>
    n > 0 && n < 0.1 ? "<0.1%" : n.toFixed(1) + "%";
  const percent = rate(sum("admitted"), sum("sold"));
  const cards = [
    { label: "Active tickets", value: sum("sold"), Icon: Ticket },
    { label: "Net bookings", value: money(sum("revenue")), Icon: Wallet },
    { label: "Seats on hold", value: sum("held"), Icon: Clock3 },
    { label: "Checked in", value: sum("admitted"), Icon: ScanLine },
  ];
  function download() {
    const columns = [
      "id",
      "orders",
      "capacity",
      "held",
      "sold",
      "admitted",
      "cancelled",
      "revenue",
      "refunds",
    ] as const;
    const csv = [
      columns.join(","),
      ...reports.map((r) => columns.map((k) => r[k]).join(",")),
    ].join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    a.download = "wc-2030-morocco-report.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  return (
    <>
      <div className="filters officeTools">
        <select
          value={filter}
          aria-label={tr("Filter by match")}
          onChange={(e) => choose(+e.target.value)}
        >
          <option value={-1}>{tr("All matches")}</option>
          {matches.map((m) => (
            <option key={m.id} value={m.id}>
              {teams(m)} · {day(m)}
            </option>
          ))}
        </select>
        <button onClick={reload}>
          <RefreshCw size={15} /> {tr("Refresh")}
        </button>
        <button onClick={download}>
          <Download size={16} /> {tr("Export CSV")}
        </button>
      </div>
      <div className="kpiGrid">
        {cards.map(({ label, value, Icon }) => (
          <article key={label}>
            <Icon size={19} />
            <small>{tr(label)}</small>
            <h3>{value.toLocaleString(locale)}</h3>
          </article>
        ))}
      </div>
      <div className="adminSplit">
        <article className="officeBox">
          <h3>{tr("Ticket sales")}</h3>
          {reports.map((r) => {
            const ratio = rate(r.sold, r.capacity);
            return (
              <div className="matchBar" key={r.id}>
                <div>
                  <strong>{teams(matches.find((f) => f.id === r.id))}</strong>
                  <b>{money(r.revenue)}</b>
                </div>
                <div
                  className="bar"
                  role="meter"
                  aria-label={teams(matches.find((f) => f.id === r.id))}
                  aria-valuenow={ratio}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <i style={{ width: ratio + "%" }} />
                </div>
                <div>
                  <small>
                    {r.sold.toLocaleString(locale)} /{" "}
                    {r.capacity.toLocaleString(locale)} · {caption(ratio)}
                  </small>
                  <small>
                    {r.admitted} {tr("checked in")}
                  </small>
                </div>
              </div>
            );
          })}
          <small>
            {sum("orders")} {tr("orders ·")} {sum("cancelled")}{" "}
            {tr("cancelled ·")} {money(sum("refunds"))} {tr("cancelled value")}
          </small>
        </article>
        <aside className="operations">
          <article className="officeBox">
            <h3>{tr("Gate activity")}</h3>
            <div
              className="gateDial"
              style={{
                background:
                  "conic-gradient(#54e3b1 " + percent + "%, #253550 0)",
              }}
            >
              <b>{caption(percent)}</b>
            </div>
            <p>
              {sum("admitted")} / {sum("sold")} {tr("checked in")}
            </p>
          </article>
          <article className="officeBox">
            <h3>{tr("Operations")}</h3>
            <p>
              {tr("Open requests")} <b>{data.openCases}</b>
            </p>
            <p>
              {tr("Pending transfers")} <b>{data.pendingTransfers}</b>
            </p>
            <p>
              {tr("Delayed emails")} <b>{data.unsent}</b>
            </p>
            <p>
              {tr("Registered users")} <b>{data.users.length}</b>
            </p>
          </article>
        </aside>
      </div>
    </>
  );
}

function Admin({ user, matches, run, sync }: Tools & { user: User }) {
  const { tr, teams, locale, day } = useLanguage();

  const [d, set] = useState<Dashboard>(),
    [tab, select] = useState("Overview"),
    [id, pick] = useState(-1),
    [message, tell] = useState(""),
    [q, filter] = useState("");
  async function load() {
    set(await api<Dashboard>("admin/dashboard"));
  }
  useEffect(() => {
    void run(load);
  }, []);
  useEffect(() => {
    if (tab !== "Overview") return;
    const timer = setInterval(
      () => void load().catch(() => tell("Could not refresh reports.")),
      15000,
    );
    return () => clearInterval(timer);
  }, [tab]);
  if (!d) return <p>{tr("Loading dashboard…")}</p>;
  const v = d.venues.find((x) => x.id === id),
    m = matches.find((x) => x.id === id);
  const save = (route: string, data: unknown) =>
    run(async () => {
      tell("");
      await api("admin/" + route, data);
      await load();
      await sync();
      tell("Changes saved.");
      pick(-1);
    });
  const venues = d.venues.map((x) => (
    <option key={x.id} value={x.id}>
      {x.name} · {tr(x.city)} / {x.design + 1}
    </option>
  ));
  return (
    <>
      <div className="officeNav adminTabs">
        {["Overview", "Matches", "Stadiums", "Seats", "Users", "Audit"].map(
          (label) => (
            <button
              key={label}
              aria-pressed={tab === label}
              onClick={() => {
                select(label);
                pick(-1);
                tell("");
              }}
            >
              {tr(label)}
            </button>
          ),
        )}
      </div>
      {message && <p role="status">{tr(message)}</p>}
      {tab === "Overview" && (
        <Analytics
          matches={matches}
          data={d}
          reload={() =>
            run(async () => {
              await Promise.all([load(), sync()]);
            })
          }
        />
      )}
      {tab === "Users" && (
        <>
          <input
            placeholder={tr("Search by email or name")}
            aria-label={tr("Search users")}
            value={q}
            onChange={(e) => filter(e.target.value)}
          />
          {d.users
            .filter((x) =>
              (x.email + " " + x.name).toLowerCase().includes(q.toLowerCase()),
            )
            .map((x) => (
              <form
                key={x.id + x.role + x.enabled}
                className="deskLine"
                onSubmit={submit((val) =>
                  save("access", {
                    id: x.id,
                    role: val.role,
                    enabled: !!val.enabled,
                  }),
                )}
              >
                <div>
                  <strong>{x.name}</strong>
                  <small>
                    {x.email} · {x.verified ? tr("Verified") : tr("Unverified")}
                  </small>
                </div>
                {x.id === user.id ? (
                  <small>{tr("Your account")}</small>
                ) : (
                  <div className="officeTools">
                    <select
                      aria-label={tr("Role")}
                      name="role"
                      defaultValue={x.role}
                    >
                      <option value="CUSTOMER">{tr("CUSTOMER")}</option>
                      <option value="SUPPORT">{tr("SUPPORT")}</option>
                      <option value="ADMIN">{tr("ADMIN")}</option>
                    </select>
                    <label>
                      <input
                        type="checkbox"
                        name="enabled"
                        defaultChecked={x.enabled}
                      />
                      {tr("Enabled")}
                    </label>
                    <button>{tr("Save")}</button>
                  </div>
                )}
              </form>
            ))}
        </>
      )}
      {tab === "Audit" && (
        <>
          {!d.audit.length && <p>{tr("No actions recorded yet.")}</p>}
          {d.audit.map((x) => (
            <article key={x.id} className="officeBox">
              <small>
                {date(locale, x.created)} · {x.email}
              </small>
              <strong>{tr(x.action)}</strong>
              <p>{x.detail}</p>
            </article>
          ))}
        </>
      )}
      {tab === "Stadiums" && (
        <>
          <label>
            {tr("Stadium")}{" "}
            <select value={id} onChange={(e) => pick(+e.target.value)}>
              <option value="-1">{tr("Add stadium")}</option>
              {venues}
            </select>
          </label>
          <form
            key={id}
            onSubmit={submit((val) =>
              save("venues", { ...val, id: v?.id, design: +val.design }),
            )}
          >
            <div className="officeFields">
              <Field label={tr("Name")} name="name" value={v?.name} />
              <Field label={tr("City")} name="city" value={v?.city} />
            </div>
            <label>
              {tr("Architecture")}{" "}
              <select name="design" defaultValue={v?.design}>
                {[
                  "Quilt · Red and white",
                  "Sail · Blue and white",
                  "Forge · Yellow and black",
                  "Grove · Green and white",
                  "Arc · Red and green",
                ].map((t, i) => (
                  <option value={i} key={i}>
                    {tr(t)}
                  </option>
                ))}
              </select>
            </label>
            <p>
              {tr("Each design uses the same 88 sections and 30,000 seats.")}
            </p>
            <button className="primary">
              {v ? tr("Save stadium") : tr("Create stadium")}
            </button>
          </form>
        </>
      )}
      {tab === "Matches" && (
        <>
          <label>
            {tr("Match")}{" "}
            <select value={id} onChange={(e) => pick(+e.target.value)}>
              <option value="-1">{tr("Add match")}</option>
              {matches.map((x) => (
                <option key={x.id} value={x.id}>
                  {teams(x)} · {day(x)}
                </option>
              ))}
            </select>
          </label>
          <form
            className="officeFields"
            key={id}
            onSubmit={submit((val) =>
              save("fixtures", {
                ...val,
                id: m?.id,
                venue: +val.venue,
                base: +val.base,
                cancelHours: +val.cancelHours,
                selling: !!val.selling,
                ...Object.fromEntries(
                  ["kickoff", "opens", "closes"].map((k) => [
                    k,
                    new Date(val[k]).toISOString(),
                  ]),
                ),
              }),
            )}
          >
            <Field label={tr("Home")} name="home" value={m?.home} />
            <Field label={tr("Away")} name="away" value={m?.away} />
            <label>
              {tr("Stadium")}{" "}
              <select name="venue" defaultValue={m?.venue}>
                {venues}
              </select>
            </label>
            <Field
              label={tr("Kickoff · local time")}
              name="kickoff"
              type="datetime-local"
              value={localTime(m?.kickoff)}
            />
            <Field
              label={tr("Sales open")}
              name="opens"
              type="datetime-local"
              value={localTime(m?.opens)}
            />
            <Field
              label={tr("Sales close")}
              name="closes"
              type="datetime-local"
              value={localTime(m?.closes)}
            />
            <Field
              label={tr("Base price (€)")}
              name="base"
              type="number"
              min={1}
              max={5000}
              value={m?.base}
            />
            <Field
              label={tr("Cancellation cutoff (hours)")}
              name="cancelHours"
              type="number"
              min={0}
              max={720}
              value={m?.cancel_hours ?? 24}
            />
            <label>
              <input
                name="selling"
                type="checkbox"
                defaultChecked={m?.selling}
              />
              {tr("Enable sales")}
            </label>
            <button className="primary">
              {m ? tr("Save match") : tr("Create match")}
            </button>
          </form>
        </>
      )}
      {tab === "Seats" && (
        <>
          <form
            className="officeFields"
            onSubmit={submit((val) =>
              save("availability", {
                venue: +val.venue,
                block: +val.block,
                seat:
                  val.scope === "section"
                    ? 0
                    : +val.row * 1000 + Number(val.number),
                available: val.available === "open",
              }),
            )}
          >
            <label>
              {tr("Stadium")}
              <select name="venue">{venues}</select>
            </label>
            <label>
              {tr("Section")}{" "}
              <select name="block">
                {d.sections.map((s) => (
                  <option key={s.block} value={s.block}>
                    {s.block} · {s.capacity} {tr("seats")}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {tr("Apply to")}{" "}
              <select name="scope">
                <option value="seat">{tr("One seat")}</option>
                <option value="section">{tr("Whole section")}</option>
              </select>
            </label>
            <label>
              {tr("Availability")}{" "}
              <select name="available">
                <option value="closed">{tr("Close sales")}</option>
                <option value="open">{tr("Open sales")}</option>
              </select>
            </label>
            <Field
              label={tr("Row")}
              name="row"
              type="number"
              value={1}
              min={1}
              max={99}
            />
            <Field
              label={tr("Seat")}
              name="number"
              type="number"
              value={1}
              min={1}
              max={999}
            />
            <button className="primary">{tr("Apply availability")}</button>
          </form>
          <p>
            {tr(
              "Changes apply to new sales across this venue. A closed section takes priority.",
            )}
          </p>
          {d.overrides.map((r) => (
            <div
              className="deskLine"
              key={[r.venue, r.block, r.seat].join("-")}
            >
              <span>
                {d.venues.find((x) => x.id === r.venue)?.name} #{r.venue}{" "}
                {tr("· Section")} {r.block} ·{" "}
                {r.seat ? tr(rows([r.seat])) : tr("All seats")} ·{" "}
                {r.available ? tr("Open") : tr("Closed")}
              </span>
              <button
                onClick={() => save("availability", { ...r, available: null })}
              >
                {tr("Restore default")}
              </button>
            </div>
          ))}
        </>
      )}
    </>
  );
}
