"use client";
import { useLanguage } from "./language";
import { useState, useEffect, useRef, type FormEvent } from "react";
import {
  X,
  ReceiptText,
  MailCheck,
  ShieldCheck,
  ScanLine,
  UserCircle,
  Headphones,
  ArrowLeft,
  Ticket,
  CheckCircle2,
} from "lucide-react";
import {
  api,
  cleanEmailInput,
  type User,
  type Fixture,
  type Hold,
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
import { FaceReference } from "./face-scan";
import "./office.css";
import { Checkout, PaymentHistory } from "./payments";
import "./matchday.css";

export type Panel =
  | "notifications"
  | "transfers"
  | "scanner"
  | "login"
  | "signup"
  | "forgot"
  | "verifyCode"
  | "verify"
  | "reset"
  | "profile"
  | "support"
  | "staff"
  | "payments"
  | "checkout";
type Props = {
  user?: User;
  simulation?: boolean;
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
export type Run = (fn: () => Promise<void>) => Promise<void>;
type Data = Record<string, string>;
export function submit(fn: (v: Data) => void) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    fn(Object.fromEntries(new FormData(e.currentTarget)) as Data);
  };
}
export function Field({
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
        onInput={type === "email" ? cleanEmailInput : undefined}
        onBlur={type === "email" ? cleanEmailInput : undefined}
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
  verifyCode: "Verify your email",
  profile: "Your account",
  support: "Support",
  staff: "Ticket desk",
  checkout: "Checkout",
  payments: "Payment history",
};
export const date = (locale: string, v: string) =>
  new Date(v).toLocaleString(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  });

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
  const codeField = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState("");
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
  useEffect(() => {
    if (p === "verifyCode" && !busy) codeField.current?.focus();
  }, [p, busy, u?.id]);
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
        open("verifyCode");
        return;
      }
      if (p === "login") {
        const login = await api<{ verified: boolean }>("auth/login", v);
        await sync();
        if (login.verified) close();
        else open("verifyCode");
        return;
      }
      if (p === "verifyCode") {
        setCode("");
        await api("profile/verify", { code });
        await sync();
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
  const wide = ["support", "staff", "scanner"].includes(p);
  return (
    <dialog
      ref={dialog}
      className={wide ? "office wide" : "office " + p + "Dialog"}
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
          {props.simulation && <a className="simulationLink" href="/simulation">Sandbox</a>}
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
            <Checkout key={hold.booking} hold={hold} matches={matches} finish={finish} run={run} />
          ) : p === "payments" && u ? (
            <PaymentHistory run={run} />
          ) : p === "verifyCode" ? (
            !u ? (
              <button className="primary" onClick={() => open("login")}>{tr("Sign in")}</button>
            ) : u.verified ? (
              <>
                <p role="status">
                  <CheckCircle2 size={20} />{tr("Email verified. You can book your seat.")}
                </p>
                <button className="primary" onClick={close}>{tr("Continue")}</button>
              </>
            ) : (
              <>
                <div className="codeDestination">
                  <MailCheck size={22} aria-hidden="true" />
                  <div>
                    <p>{tr("Enter the six-digit code sent to")}</p>
                    <strong dir="ltr">{u.email}</strong>
                  </div>
                </div>
                <form onSubmit={submit(auth)}>
                  <label>
                    {tr("Verification code")}
                    <input
                      ref={codeField}
                      className="emailCode"
                      type="text"
                      name="code"
                      dir="ltr"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      required
                      pattern="[0-9]{6}"
                      placeholder="000000"
                      aria-describedby="code-help"
                      aria-invalid={!!error}
                      value={code}
                      onChange={(e) => {
                        // Support both Arabic-Indic and Latin digits, including pasted codes.
                        setCode(e.target.value
                          .replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) & 15))
                          .replace(/[^0-9]/g, "").slice(0, 6));
                        fail("");
                        tell("");
                      }}
                    />
                  </label>
                  <small id="code-help">{tr("Codes expire after 10 minutes. Use the most recent email.")}</small>
                  <button className="primary" disabled={code.length !== 6}>
                    {tr(busy ? "Please wait…" : "Verify email")}
                  </button>
                </form>
                <button onClick={() => run(async () => {
                  await api("profile/resend", {});
                  setCode("");
                  tell("A new code is on its way. Check your inbox or spam folder.");
                })}>
                  {tr("Resend code")}
                </button>
              </>
            )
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
                    <p>{tr("Verify your email before booking.")}</p>
                    <button className="primary" onClick={() => open("verifyCode")}>
                      {tr("Enter verification code")}
                    </button>
                  </>
                )}
              </div>
              {u.verified && !props.googleLinked && google}
              <form onSubmit={submit(auth)}>
                <Field label={tr("Display name")} name="name" value={u.name} />
                <button>{tr("Save profile")}</button>
              </form>
              {u.verified && <FaceReference key={u.id} />}
              <button onClick={() => open("payments")}>
                <ReceiptText size={17} /> {tr("Payment history")}
              </button>
              {u.role === "ADMIN" ? (
                <>
                  <a className="officeLink primary" href="/admin">
                    <ShieldCheck size={18} /> {tr("Admin dashboard")}
                  </a>
                  <a className="officeLink" href="/admin/support">
                    <Headphones size={17} /> {tr("Support inbox")}
                  </a>
                  <a className="officeLink" href="/admin/scanner">
                    <ScanLine size={17} /> {tr("Gate scanner")}
                  </a>
                  <a className="officeLink" href="/admin/bookings">
                    <Ticket size={17} /> {tr("Manage bookings")}
                  </a>
                </>
              ) : (
                <>
                  {u.verified && (
                    <button className="primary" onClick={() => open("support")}>
                      <Headphones size={18} />
                      {u.role === "CUSTOMER"
                        ? tr("Contact support")
                        : tr("Support inbox")}
                    </button>
                  )}
                  {u.role === "SUPPORT" && (
                    <>
                      <button onClick={() => open("scanner")}>
                        {tr("Gate scanner")}
                      </button>
                      <button onClick={() => open("staff")}>
                        {tr("Manage bookings")}
                      </button>
                    </>
                  )}
                </>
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
  category?: string;
  priority?: number;
  sentiment?: string;
  auto_answer?: string;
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
export function Inbox({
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

  const [brief, updateBrief] = useState<{
    summary: string[];
    suggestion: string;
  }>();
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
  useEffect(() => {
    updateBrief(undefined);
    if (!active || active === "new" || !staff) return;
    let disposed = false;
    api<{ summary: string[]; suggestion: string }>("staff/atlas/" + active)
      .then((b) => {
        if (!disposed) updateBrief(b);
      })
      .catch(() => {});
    return () => {
      disposed = true;
    };
  }, [active, staff, msgs.at(-1)?.id]);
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
        {staff && brief && (
          <div className="officeBox">
            <strong>
              Atlas · {current.category} · {current.sentiment} ·{" "}
              {current.priority === 3
                ? "Urgent"
                : current.priority === 2
                  ? "High"
                  : "Normal"}
            </strong>
            {brief.summary.map((s, i) => (
              <small key={i}>{s}</small>
            ))}
            <p>{brief.suggestion}</p>
            <button
              onClick={() =>
                setDraft((d) =>
                  d ? d + "\n" + brief.suggestion : brief.suggestion,
                )
              }
            >
              Use suggested reply
            </button>
          </div>
        )}
        {!staff && current.auto_answer && current.status === "OPEN" && (
          <div className="officeBox">
            <strong>Atlas AI · {tr("Support")}</strong>
            <p dir="auto">{current.auto_answer}</p>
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
            {staff && x.category && (
              <small>
                {x.category} ·{" "}
                {x.priority === 3
                  ? "Urgent"
                  : x.priority === 2
                    ? "High"
                    : "Normal"}{" "}
                · {x.sentiment}
              </small>
            )}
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
export type Tools = { matches: Fixture[]; run: Run; sync: () => Promise<void> };
export function Desk({ matches, run, sync, booking }: Tools & { booking?: string }) {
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
