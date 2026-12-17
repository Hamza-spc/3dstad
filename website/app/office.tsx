"use client";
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
} from "lucide-react";
import {
  api,
  type User,
  type Fixture,
  type Hold,
  type Rule,
} from "../lib/office";
import { rows, type Order } from "../lib/model";
import GoogleButton from "./google";
import "./office.css";

export type Panel =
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
const date = (v: string) =>
  new Date(v).toLocaleString("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  });
const match = (list: Fixture[], id: number) => {
  const m = list.find((f) => f.id === id);
  return m ? m.home + " vs " + m.away : "Match " + id;
};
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
            ? "Held for " +
              Math.floor(left / 60) +
              ":" +
              String(left % 60).padStart(2, "0")
            : "Hold ended"}
        </span>
        <h3>{match(matches, hold.fixture)}</h3>
        <p>
          Section {hold.block} · {rows(JSON.parse(hold.codes))}
        </p>
        <strong>Total €{hold.amount}</strong>
      </div>
      <p>
        {hold.url
          ? "Stripe test mode. Use a test card only."
          : "Demo booking. No payment will be taken."}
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
          {hold.url ? "Continue to Stripe" : "Confirm booking"}
        </button>
      )}
      <button onClick={() => run(() => finish(hold.booking, true))}>
        {left ? "Release seats" : "Return to seats"}
      </button>
    </>
  );
}
export default function Office(props: Props) {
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
  const wide = ["support", "admin", "staff"].includes(p);
  return (
    <dialog
      ref={dialog}
      className={"office " + (wide ? "wide" : "")}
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
            <small>TIFO / {u?.role || "FAN ACCESS"}</small>
            <h2 id="office-title">{titles[p]}</h2>
          </div>
          <button
            className="round glass"
            aria-label="Close"
            disabled={busy}
            onClick={close}
          >
            <X size={18} />
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        <fieldset className="officeBody" disabled={busy}>
          {wide && u && (
            <div className="officeNav">
              <button onClick={() => open("profile")}>
                <UserCircle size={16} />
                Profile
              </button>
              <button
                aria-pressed={p === "support"}
                onClick={() => open("support")}
              >
                <Headphones size={16} />
                Support
              </button>
              {u.role !== "CUSTOMER" && (
                <button
                  aria-pressed={p === "staff"}
                  onClick={() => open("staff")}
                >
                  <Ticket size={16} />
                  Bookings
                </button>
              )}
              {u.role === "ADMIN" && (
                <button
                  aria-pressed={p === "admin"}
                  onClick={() => open("admin")}
                >
                  <ShieldCheck size={16} />
                  Manage
                </button>
              )}
            </div>
          )}
          {p === "checkout" && !hold ? (
            <p>This hold has ended. Check My tickets or choose seats again.</p>
          ) : p === "checkout" && hold ? (
            <Checkout hold={hold} matches={matches} finish={finish} run={run} />
          ) : p === "profile" && u ? (
            <>
              <div className="officeBox">
                <strong>{u.email}</strong>
                {props.googleLinked && (
                  <span className="timer">
                    <CheckCircle2 size={16} /> Google connected
                  </span>
                )}
                {u.verified ? (
                  <span className="timer">
                    <CheckCircle2 size={16} /> Verified
                  </span>
                ) : (
                  <>
                    <p>
                      Check your email to verify your account before booking.
                      Open the link, then return here and refresh.
                    </p>
                    <button
                      onClick={() =>
                        run(async () => {
                          await api("profile/resend", {});
                          tell("Verification email queued.");
                        })
                      }
                    >
                      Resend verification
                    </button>
                  </>
                )}
              </div>
              {u.verified && !props.googleLinked && google}
              <form onSubmit={submit(auth)}>
                <Field label="Display name" name="name" value={u.name} />
                <button>Save profile</button>
              </form>
              {u.verified && (
                <button className="primary" onClick={() => open("support")}>
                  <Headphones size={18} />
                  {u.role === "CUSTOMER" ? "Contact support" : "Support inbox"}
                </button>
              )}
              {u.role !== "CUSTOMER" && (
                <button onClick={() => open("staff")}>Manage bookings</button>
              )}
              {u.role === "ADMIN" && (
                <button onClick={() => open("admin")}>Admin dashboard</button>
              )}
              <button
                onClick={() =>
                  run(async () => {
                    await api("auth/logout", {});
                    window.location.replace("/");
                  })
                }
              >
                Sign out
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
                      label="Display name"
                      name="name"
                      autoComplete="name"
                    />
                  )}
                  {["login", "signup", "forgot"].includes(p) && (
                    <Field
                      label="Email"
                      name="email"
                      type="email"
                      autoComplete="email"
                    />
                  )}
                  {p === "verify" && (
                    <p>
                      Confirm this email address to unlock booking and support.
                    </p>
                  )}
                  {["login", "signup", "reset"].includes(p) && (
                    <Field
                      label={
                        p === "login"
                          ? "Password"
                          : "Password · 12 or more characters"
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
                      ? "Please wait…"
                      : p === "login"
                        ? "Sign in"
                        : p === "signup"
                          ? "Sign up"
                          : p === "forgot"
                            ? "Send reset link"
                            : p === "verify"
                              ? "Verify email"
                              : "Save password"}
                  </button>
                </form>
              )}
              {p === "login" ? (
                <>
                  <button onClick={() => open("signup")}>Create account</button>
                  <button onClick={() => open("forgot")}>
                    Forgot password?
                  </button>
                </>
              ) : (
                <button onClick={() => (u ? close() : open("login"))}>
                  {u ? "Back to matches" : "Back to sign in"}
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
          Booking
          <select name="booking">
            <option value="">General enquiry</option>
            {orders.map((o) => (
              <option key={o.booking} value={o.booking}>
                {match(matches, o.fixture)} · {rows(o.seats)}
              </option>
            ))}
          </select>
        </label>
        <Field label="Subject" name="subject" max={120} />
        <label>
          How can we help?
          <textarea
            name="body"
            required
            maxLength={3000}
            placeholder="For an extra ticket, include the row and seat you want to cancel."
          />
        </label>
        <button className="primary">Send message</button>
        <button type="button" onClick={() => pick("")}>
          Cancel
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
          All conversations
        </button>
        <h3>{current.subject}</h3>
        <small>
          {current.status} · {current.email}{" "}
          {current.assignee && " · Assigned to " + current.assignee}
        </small>
        {current.booking && (
          <div className="officeBox">
            <small>Booking {current.booking}</small>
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
                {x.name} · {x.role} · {date(x.created)}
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
            Reply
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
              Case status
              <select name="status" defaultValue="IN_PROGRESS">
                <option value="IN_PROGRESS">In progress</option>
                <option value="RESOLVED">Resolved</option>
                <option value="OPEN">Open</option>
              </select>
            </label>
          )}
          <button className="primary">Send reply</button>
        </form>
      </>
    );
  return (
    <>
      <div className="officeTools">
        <input
          aria-label="Search support"
          placeholder="Search conversations"
          value={filter}
          onChange={(e) => search(e.target.value)}
        />
        <button className="primary" onClick={() => pick("new")}>
          New request
        </button>
      </div>
      {!list.length && <p>Your inbox is empty.</p>}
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
              {x.status} · {date(x.updated)} · {x.email}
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
  cancellable: boolean;
  refund_state: string;
};
type Tools = { matches: Fixture[]; run: Run; sync: () => Promise<void> };
function Desk({ matches, run, sync, booking }: Tools & { booking?: string }) {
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
            aria-label="Search bookings"
            placeholder="Email or booking number"
          />
          <button>Search</button>
        </form>
      )}
      {!lines.length && <p>No bookings found.</p>}
      {lines.map((t) => {
        const key = t.id + "-" + t.seat;
        return (
          <div key={key} className="deskLine">
            <div>
              <strong>
                {match(matches, t.fixture)} · €{t.price}
              </strong>
              <p>
                Section {t.block} · {rows([t.seat])}
              </p>
              {!booking && (
                <small>
                  {t.email} · {t.id}
                </small>
              )}
            </div>
            {!t.active ? (
              <small>Cancelled · {t.refund_state}</small>
            ) : !t.cancellable ? (
              <small>Deadline passed</small>
            ) : selected !== key ? (
              <button onClick={() => choose(key)}>Cancel ticket</button>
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
                <Field label="Reason for cancellation" name="reason" />
                <button className="danger">
                  Confirm cancellation · €{t.price}
                </button>
                <button type="button" onClick={() => choose("")}>
                  Keep ticket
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
};
const localTime = (s?: string) =>
  s
    ? new Date(Date.parse(s) - new Date(s).getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16)
    : "";
function Admin({ user, matches, run, sync }: Tools & { user: User }) {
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
  if (!d) return <p>Loading dashboard…</p>;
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
      {x.name} · {x.city} / {x.design + 1}
    </option>
  ));
  return (
    <>
      <div className="officeNav">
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
              {label}
            </button>
          ),
        )}
      </div>
      {message && <p role="status">{message}</p>}
      {tab === "Overview" && (
        <>
          <div className="metrics">
            {[
              ["Users", d.users.length],
              ["Active tickets", d.reports.reduce((s, x) => s + x.sold, 0)],
              [
                "Net bookings",
                "€" + d.reports.reduce((s, x) => s + x.revenue, 0),
              ],
            ].map(([k, n]) => (
              <div className="officeBox" key={k}>
                <small>{k}</small>
                <h3>{n}</h3>
              </div>
            ))}
          </div>
          <p>Demo totals · {d.unsent} delayed emails</p>
          {d.reports.map((r) => (
            <div className="deskLine" key={r.id}>
              <div>
                <strong>{match(matches, r.id)}</strong>
                <p>
                  {r.orders} orders · {r.sold} active · {r.cancelled} cancelled
                </p>
              </div>
              <div>
                €{r.revenue} net<small>€{r.refunds} cancelled</small>
              </div>
            </div>
          ))}
        </>
      )}
      {tab === "Users" && (
        <>
          <input
            placeholder="Search by email or name"
            aria-label="Search users"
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
                    {x.email} · {x.verified ? "Verified" : "Unverified"}
                  </small>
                </div>
                {x.id === user.id ? (
                  <small>Your account</small>
                ) : (
                  <div className="officeTools">
                    <select aria-label="Role" name="role" defaultValue={x.role}>
                      <option>CUSTOMER</option>
                      <option>SUPPORT</option>
                      <option>ADMIN</option>
                    </select>
                    <label>
                      <input
                        type="checkbox"
                        name="enabled"
                        defaultChecked={x.enabled}
                      />
                      Enabled
                    </label>
                    <button>Save</button>
                  </div>
                )}
              </form>
            ))}
        </>
      )}
      {tab === "Audit" && (
        <>
          {!d.audit.length && <p>No actions recorded yet.</p>}
          {d.audit.map((x) => (
            <article key={x.id} className="officeBox">
              <small>
                {date(x.created)} · {x.email}
              </small>
              <strong>{x.action}</strong>
              <p>{x.detail}</p>
            </article>
          ))}
        </>
      )}
      {tab === "Stadiums" && (
        <>
          <label>
            Stadium
            <select value={id} onChange={(e) => pick(+e.target.value)}>
              <option value="-1">Add stadium</option>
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
              <Field label="Name" name="name" value={v?.name} />
              <Field label="City" name="city" value={v?.city} />
            </div>
            <label>
              Architecture
              <select name="design" defaultValue={v?.design}>
                {[
                  "Quilt · Red and white",
                  "Sail · Blue and white",
                  "Forge · Yellow and black",
                  "Grove · Green and white",
                  "Arc · Red and green",
                ].map((t, i) => (
                  <option value={i} key={i}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <p>Each design uses the same 88 sections and 30,000 seats.</p>
            <button className="primary">
              {v ? "Save stadium" : "Create stadium"}
            </button>
          </form>
        </>
      )}
      {tab === "Matches" && (
        <>
          <label>
            Match
            <select value={id} onChange={(e) => pick(+e.target.value)}>
              <option value="-1">Add match</option>
              {matches.map((x) => (
                <option key={x.id} value={x.id}>
                  {match(matches, x.id)} · {x.day}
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
            <Field label="Home" name="home" value={m?.home} />
            <Field label="Away" name="away" value={m?.away} />
            <label>
              Stadium
              <select name="venue" defaultValue={m?.venue}>
                {venues}
              </select>
            </label>
            <Field
              label="Kickoff · local time"
              name="kickoff"
              type="datetime-local"
              value={localTime(m?.kickoff)}
            />
            <Field
              label="Sales open"
              name="opens"
              type="datetime-local"
              value={localTime(m?.opens)}
            />
            <Field
              label="Sales close"
              name="closes"
              type="datetime-local"
              value={localTime(m?.closes)}
            />
            <Field
              label="Base price (€)"
              name="base"
              type="number"
              min={1}
              max={5000}
              value={m?.base}
            />
            <Field
              label="Cancellation cutoff (hours)"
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
              Enable sales
            </label>
            <button className="primary">
              {m ? "Save match" : "Create match"}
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
              Stadium<select name="venue">{venues}</select>
            </label>
            <label>
              Section
              <select name="block">
                {d.sections.map((s) => (
                  <option key={s.block} value={s.block}>
                    {s.block} · {s.capacity} seats
                  </option>
                ))}
              </select>
            </label>
            <label>
              Apply to
              <select name="scope">
                <option value="seat">One seat</option>
                <option value="section">Whole section</option>
              </select>
            </label>
            <label>
              Availability
              <select name="available">
                <option value="closed">Close sales</option>
                <option value="open">Open sales</option>
              </select>
            </label>
            <Field
              label="Row"
              name="row"
              type="number"
              value={1}
              min={1}
              max={99}
            />
            <Field
              label="Seat"
              name="number"
              type="number"
              value={1}
              min={1}
              max={999}
            />
            <button className="primary">Apply availability</button>
          </form>
          <p>
            Changes apply to new sales across this venue. A closed section takes
            priority.
          </p>
          {d.overrides.map((r) => (
            <div
              className="deskLine"
              key={[r.venue, r.block, r.seat].join("-")}
            >
              <span>
                {d.venues.find((x) => x.id === r.venue)?.name} #{r.venue} ·
                Section {r.block} · {r.seat ? rows([r.seat]) : "All seats"} ·{" "}
                {r.available ? "Open" : "Closed"}
              </span>
              <button
                onClick={() => save("availability", { ...r, available: null })}
              >
                Restore default
              </button>
            </div>
          ))}
        </>
      )}
    </>
  );
}
