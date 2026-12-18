import { useState, useEffect } from "react";
import { api } from "../../lib/office";
import { gateCode } from "../../lib/designs";
import type { Run } from "../office";
import { refName } from "../../lib/cup";
import Predictions from "../predictions";

type Doc = {
  id?: number;
  revision: number;
  language: string;
  title: string;
  body: string;
  chunks?: number;
};
type Library = { engine: string; installed: boolean; documents: Doc[] };
const blank: Doc = { revision: 0, title: "", body: "", language: "all" };
export function LibraryPanel({ run }: { run: Run }) {
  const [data, set] = useState<Library>(),
    [doc, edit] = useState<Doc>(blank);
  const [filter, search] = useState(""),
    [notice, say] = useState("");
  const reload = async () => set(await api<Library>("admin/knowledge"));
  useEffect(() => {
    void run(reload);
  }, []);
  async function upload(file: File) {
    if (file.size > 2097152) throw Error("Maximum file size is 2 MB.");
    let body = "";
    if (file.name.toLowerCase().endsWith(".pdf")) {
      const pdf = await new Promise<string>((ok, fail) => {
        const r = new FileReader();
        r.onload = () => ok(String(r.result).split(",")[1]);
        r.onerror = fail;
        r.readAsDataURL(file);
      });
      body = (await api<{ text: string }>("admin/knowledge/extract", { pdf }))
        .text;
    } else body = await file.text();
    if (!body.trim() || body.length > 40000)
      throw Error("Use 1–40,000 characters.");
    edit({ ...doc, title: doc.title || file.name.slice(0, 100), body });
  }
  return (
    <>
      <p>
        {data?.engine} ·{" "}
        {data?.installed ? "Multilingual MiniLM" : "Encoder unavailable"} ·{" "}
        {data?.documents.length} documents
      </p>
      <small>
        Published text can appear in public Atlas answers. Use public
        information only.
      </small>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            await api("admin/knowledge", {
              id: doc.id,
              title: doc.title,
              body: doc.body,
              language: doc.language,
              revision: doc.revision,
            });
            await reload();
            edit(blank);
            say("Published and indexed.");
          });
        }}
      >
        <label>
          Title
          <input
            required
            maxLength={100}
            value={doc.title}
            onChange={(e) => edit({ ...doc, title: e.target.value })}
          />
        </label>
        <label>
          Audience
          <select
            value={doc.language}
            onChange={(e) => edit({ ...doc, language: e.target.value })}
          >
            {["all", "en", "fr", "ar", "ary"].map((v, i) => (
              <option key={v} value={v}>
                {["All languages", "English", "French", "Arabic", "Darija"][i]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Import a searchable PDF, TXT or Markdown
          <input
            type="file"
            accept=".pdf,.txt,.md"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void run(() => upload(file));
              e.target.value = "";
            }}
          />
        </label>
        <label>
          Public text
          <textarea
            dir="auto"
            required
            rows={5}
            maxLength={40000}
            value={doc.body}
            onChange={(e) => edit({ ...doc, body: e.target.value })}
          />
        </label>
        <div className="officeTools">
          <button className="primary">
            {doc.id ? "Update & re-index" : "Publish & index"}
          </button>
          {doc.id && (
            <>
              <button type="button" onClick={() => edit(blank)}>
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (confirm("Remove this document and its index?"))
                    void run(async () => {
                      await api(
                        "admin/knowledge/" +
                          doc.id +
                          "/delete?revision=" +
                          doc.revision,
                        {},
                      );
                      await reload();
                      edit(blank);
                      say("Removed.");
                    });
                }}
              >
                Delete
              </button>
            </>
          )}
        </div>
      </form>
      <p role="status">{notice}</p>
      <input
        aria-label="Search guides"
        placeholder="Search guides"
        value={filter}
        onChange={(e) => search(e.target.value)}
      />
      {data?.documents
        .filter((x) =>
          (x.title + " " + x.body).toLowerCase().includes(filter.toLowerCase()),
        )
        .map((x) => (
          <button
            key={x.id}
            className="officeBox"
            onClick={(e) => {
              edit(x);
              say("");
              e.currentTarget
                .closest("fieldset")
                ?.scrollIntoView({ block: "start" });
            }}
          >
            <strong>
              {x.title} · {x.language}
            </strong>
            <small>
              #{x.id} · Revision {x.revision} · {x.chunks} passages
            </small>
          </button>
        ))}
    </>
  );
}

type Signal = {
  actor: string;
  email: string;
  event: string;
  score: number;
  latest: number;
  volume: number;
  failures: number;
  reason: string;
  observed: string;
};
export function RiskPanel({ run }: { run: Run }) {
  const [data, set] = useState<Signal[]>();
  async function load() {
    set(await api<Signal[]>("admin/risk"));
  }
  useEffect(() => {
    void run(load);
    const timer = setInterval(() => load().catch(() => {}), 30000);
    return () => clearInterval(timer);
  }, []);
  return (
    <>
      <div className="deskLine">
        <strong>{data?.length ?? "…"} alerts</strong>
        <button onClick={() => run(load)}>Refresh</button>
      </div>
      <p>
        Ten-minute activity compared with the previous 30 days. Review signals
        manually. Decisions are logged and never block users automatically.
      </p>
      {data?.length === 0 && (
        <div className="officeBox">
          No activity flagged in the current window.
        </div>
      )}
      {data?.map((r) => (
        <div className="officeBox" key={r.latest}>
          <strong>
            {r.event} · {r.score}/100 · {r.reason}
          </strong>
          <p>{r.email}</p>
          <small>
            {new Date(r.observed).toLocaleString()} · {r.volume} attempts ·{" "}
            {r.failures} unsuccessful
          </small>
          <div className="officeTools">
            {["INVESTIGATE", "CLEARED"].map((d) => (
              <button
                key={d}
                onClick={() =>
                  run(async () => {
                    await api("admin/risk", {
                      actor: r.actor,
                      event: r.event,
                      latest: r.latest,
                      decision: d,
                    });
                    window.dispatchEvent(new Event("atlasReviewed"));
                    await load();
                  })
                }
              >
                {d === "CLEARED" ? "Clear" : "Flag for investigation"}
              </button>
            ))}
          </div>
        </div>
      ))}
      <a href="/admin/audit">Review history →</a>
    </>
  );
}

type Forecast = {
  id: number;
  home: string;
  away: string;
  city: string;
  capacity: number;
  expected: number;
  sold: number;
  month: number;
  pace: number;
  peak: number | null;
  block?: number;
  gateLoad?: number;
  sellout?: string;
};
export function ForecastPanel({ run }: { run: Run }) {
  const [filter, search] = useState("");
  const [rate, capacity] = useState(240);
  const [data, set] = useState<Forecast[]>([]);
  const load = async () => set(await api<Forecast[]>("admin/forecast"));
  useEffect(() => {
    void run(load);
  }, []);
  return (
    <>
      <div className="deskLine">
        <h3>Projected demand</h3>
        <button onClick={() => run(load)}>Refresh</button>
      </div>
      <p>
        Recent sales pace weighted 65% over 7 days and 35% over 28 days. Gate
        estimates assume the current mix of seats. Times are local to Morocco.
      </p>
      <label>
        Assumed arrivals each gate can process per hour
        <input
          type="number"
          min={1}
          max={10000}
          value={rate}
          onChange={(e) =>
            capacity(Math.max(1, Math.min(10000, Number(e.target.value))))
          }
        />
      </label>
      <small>
        Scenario assumes half of the projected crowd arrives in the peak hour.
        These are planning estimates for a simulated venue.
      </small>
      <div className="deskLine">
        <a className="officeLink" href="#predictions">
          Tournament predictions ↓
        </a>
        <input
          type="search"
          aria-label="Filter forecasts"
          placeholder="Team or city"
          value={filter}
          onChange={(e) => search(e.target.value)}
        />
      </div>
      <div className="forecastGrid">
        {data
          .filter((f) =>
            [refName(f.home), refName(f.away), f.city]
              .join(" ")
              .toLowerCase()
              .includes(filter.toLowerCase().trim()),
          )
          .map((f) => (
            <article className="officeBox" key={f.id}>
              <small>
                {f.city} · {f.month < 20 ? "Limited history" : "Recent trend"}
              </small>
              <strong>
                {refName(f.home)} vs {refName(f.away)}
              </strong>
              <p>
                {f.sold} sold · {f.pace.toFixed(2)} per day
              </p>
              <progress
                max={f.capacity || 1}
                value={f.expected}
                aria-label={"Projected occupancy " + f.city}
              />
              <b>
                {f.expected.toLocaleString()} / {f.capacity.toLocaleString()} ·{" "}
                {Math.round((100 * f.expected) / Math.max(f.capacity, 1))}%
              </b>
              <small>
                Sellout ·{" "}
                {f.sellout
                  ? new Date(f.sellout).toLocaleDateString()
                  : f.capacity > 0 && f.sold >= f.capacity
                    ? "Sold out"
                    : "No estimate before close"}
              </small>
              <small>
                Peak hour ·{" "}
                {f.peak === null
                  ? "Insufficient data"
                  : String(f.peak).padStart(2, "0") + ":00"}
              </small>
              <small>
                Busiest gate ·{" "}
                {f.block
                  ? gateCode(f.block) +
                    " · " +
                    f.gateLoad +
                    " projected arrivals"
                  : "Awaiting sales"}
              </small>
              {f.gateLoad !== undefined && (
                <small>
                  {Math.ceil(f.gateLoad * 0.5) > rate
                    ? "Potential queue"
                    : "Within assumed capacity"}{" "}
                  · {Math.ceil(f.gateLoad * 0.5)} arrivals in peak hour
                </small>
              )}
            </article>
          ))}
      </div>
      <Predictions />
    </>
  );
}
