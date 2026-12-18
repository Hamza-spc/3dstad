"use client";
import { useEffect, useState } from "react";
import {
  Clock3,
  Download,
  RefreshCw,
  ScanLine,
  Ticket,
  Wallet,
} from "lucide-react";
import { api, type Fixture, type Rule, type User } from "../../lib/office";
import { profiles } from "../../lib/designs";
import { rows } from "../../lib/model";
import { date, Field, submit, type Tools } from "../office";
import { useLanguage } from "../language";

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
  sections: { block: number; layout: number; capacity: number }[];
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

export default function Management({
  section,
  user,
  matches,
  run,
  sync,
}: Tools & {
  section: "overview" | "matches" | "stadiums" | "seats" | "users" | "audit";
  user: User;
}) {
  const { tr, teams, locale, day } = useLanguage();

  const [userLimit, showUsers] = useState(40);
  const [inventory, chooseInventory] = useState<number>();
  const [d, set] = useState<Dashboard>(),
    [id, pick] = useState(() =>
      section === "matches"
        ? Number(new URLSearchParams(location.search).get("fixture") || -1)
        : -1,
    ),
    [message, tell] = useState(""),
    [q, filter] = useState("");
  async function load() {
    set(await api<Dashboard>("admin/dashboard"));
  }
  useEffect(() => {
    void run(load);
  }, []);
  useEffect(() => {
    if (section !== "overview") return;
    const timer = setInterval(
      () => void load().catch(() => tell("Could not refresh reports.")),
      15000,
    );
    return () => clearInterval(timer);
  }, [section]);
  if (!d) return <p>{tr("Loading dashboard…")}</p>;
  const filteredUsers =
    section === "users"
      ? d.users.filter((x) =>
          (x.email + " " + x.name).toLowerCase().includes(q.toLowerCase()),
        )
      : [];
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
  const selectedVenue = d.venues.find((x) => x.id === inventory) ?? d.venues[0];
  const inventoryLayout = selectedVenue.design;
  const venues = d.venues.map((x) => (
    <option key={x.id} value={x.id}>
      {x.name} · {tr(x.city)}
    </option>
  ));
  return (
    <>
      {message && <p role="status">{tr(message)}</p>}
      {section === "overview" && (
        <div className="suiteLinks">
          <a href="/admin/tournament">Tournament results →</a>
          <a href="/admin/matchday">3D occupancy →</a>
          <a href="/admin/sales">Sales trends →</a>
          <a href="/admin/intelligence">Atlas predictions →</a>
          <a href="/admin/risk">Fraud alerts →</a>
          <a href="/admin/knowledge">Knowledge base →</a>
        </div>
      )}
      {section === "overview" && (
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
      {section === "users" && (
        <>
          <input
            placeholder={tr("Search by email or name")}
            aria-label={tr("Search users")}
            value={q}
            onChange={(e) => {
              filter(e.target.value);
              showUsers(40);
            }}
          />
          {filteredUsers.slice(0, userLimit).map((x) => (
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
          {userLimit < filteredUsers.length && (
            <button onClick={() => showUsers((n) => n + 40)}>
              Show more users · {userLimit} / {filteredUsers.length}
            </button>
          )}
        </>
      )}
      {section === "audit" && (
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
      {section === "stadiums" && (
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
                {profiles.map((profile) => (
                  <option
                    value={profile.design}
                    key={profile.id}
                    disabled={!!v && v.design !== profile.design}
                  >
                    {profile.name}
                  </option>
                ))}
              </select>
            </label>
            <p>
              {tr(
                "Each Moroccan design has a dedicated seating layout. Create a new stadium to change layouts.",
              )}
            </p>
            <button className="primary">
              {v ? tr("Save stadium") : tr("Create stadium")}
            </button>
          </form>
        </>
      )}
      {section === "matches" && (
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
            {m?.cup_no ? (
              <>
                <input type="hidden" name="home" value={m.home} />
                <input type="hidden" name="away" value={m.away} />
                <p>
                  #{m.cup_no} · {teams(m)} ·{" "}
                  <a href="/admin/tournament">Tournament</a>
                </p>
              </>
            ) : (
              <>
                <Field label={tr("Home")} name="home" value={m?.home} />
                <Field label={tr("Away")} name="away" value={m?.away} />
              </>
            )}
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
      {section === "seats" && (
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
              <select
                name="venue"
                value={selectedVenue.id}
                onChange={(e) => chooseInventory(+e.target.value)}
              >
                {venues}
              </select>
            </label>
            <label>
              {tr("Section")}{" "}
              <select name="block" key={inventoryLayout}>
                {d.sections
                  .filter((s) => s.layout === inventoryLayout)
                  .map((s) => (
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
