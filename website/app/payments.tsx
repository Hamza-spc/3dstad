"use client";
import { mediaUrl } from "../lib/media";

import { useEffect, useRef, useState } from "react";
import {
  Check, CircleCheck, Clock3, ChevronDown, Download, LoaderCircle,
  ReceiptText, RefreshCw, Search, ShieldCheck, Ticket,
} from "lucide-react";
import { useLanguage } from "./language";
import { api, type Fixture, type Hold } from "../lib/office";
import { rows } from "../lib/model";
import themes, { accessType, gateCode } from "../lib/designs";
import type { Run } from "./office";
import "./payments.css";

const methods = { VISA: "Visa", MASTERCARD: "Mastercard", PAYPAL: "PayPal" };
type Method = keyof typeof methods;
type Outcome = "SUCCEEDED" | "DECLINED";
type Result = { id: string; status: Outcome };
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function timestamp(locale: string, value: string) {
  return new Date(value).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });
}

export function Checkout({ hold, matches, finish, run }: {
  hold: Hold;
  matches: Fixture[];
  finish: (id: string, release: boolean) => Promise<void>;
  run: Run;
}) {
  const { tr, teams, locale } = useLanguage();
  const [now, tick] = useState(Date.now);
  const [method, choose] = useState<Method>("VISA");
  const [scenario, simulate] = useState("APPROVE");
  const [status, update] = useState<Outcome | "PROCESSING" | "READY">("READY");
  const request = useRef<{ key: string; id: string } | null>(null);
  const match = matches.find((f) => f.id === hold.fixture);
  const seats: number[] = JSON.parse(hold.codes);
  const left = Math.max(0, Math.ceil((Date.parse(hold.expires) - now) / 1000));
  const processing = status === "PROCESSING";
  const approved = status === "SUCCEEDED";
  const declined = status === "DECLINED";
  useEffect(() => {
    const id = setInterval(() => tick(Date.now()), 500);
    return () => clearInterval(id);
  }, []);

  function pay() {
    run(async () => {
      const key = method + scenario;
      // Retry an ambiguous network result with exactly the same request.
      if (request.current?.key !== key) request.current = { key, id: crypto.randomUUID() };
      update("PROCESSING");
      try {
        const [result] = await Promise.all([
          api<Result>("confirm", {
            booking: hold.booking, amount: hold.amount, method, scenario,
            requestId: request.current.id,
          }),
          wait(1250),
        ]);
        request.current = null;
        update(result.status);
        if (result.status === "DECLINED") {
          simulate("APPROVE");
          return;
        }
        await wait(720);
        await finish(hold.booking, false);
      } catch (error) {
        update("READY");
        throw error;
      }
    });
  }

  return (
    <div className="payFlow">
      <section className="payStub">
        {match && <img alt="" src={mediaUrl("/venues/" + themes[match.design].id + ".webp")} />}
        <div className="payLine">
          <span className="payTag">{tr("Simulation")}</span>
          <span className="payTimer" data-urgent={left < 60}>
            <Clock3 size={14} />
            {left ? <><span>{tr("Time left")}</span><bdi dir="ltr">{Math.floor(left/60)}:{String(left%60).padStart(2,"0")}</bdi></> : tr("Hold ended")}
          </span>
        </div>
        <h3>{teams(match)}</h3>
        {match && <p>{timestamp(locale,match.kickoff)} · {match.place}</p>}
        <p className="paySeats"><Ticket size={16} /> {tr("Section")} {hold.block} · {tr(rows(seats))}</p>
        {seats.some(id=>accessType(hold.block,id)) && <p>{tr(seats.some(id=>accessType(hold.block,id)==="Wheelchair space") ? "Wheelchair space" : "Step-free seat")} · {tr("Gate")} <bdi>{gateCode(hold.block)}</bdi></p>}
        <div className="payLine payTotal">
          <span>{tr("Total")} <small>({seats.length} × €{hold.amount / seats.length})</small></span>
          <strong>€{hold.amount}</strong>
        </div>
      </section>
      {!left && !processing && !approved ? (
        <p role="alert">{tr("Hold expired. Select your seats again.")}</p>
      ) : (
        <>
          <div role="group" aria-label={tr("Payment method")}>
            <strong>{tr("Payment method")}</strong>
            <div className="payMethods">
              {(Object.keys(methods) as Method[]).map((id) => (
                <button key={id} aria-pressed={id === method} aria-label={methods[id]} onClick={() => choose(id)}>
                  {id === method && <span className="payCheck"><Check size={11} strokeWidth={3.5}/></span>}
                  {id === "MASTERCARD" ? <span className="payMC" aria-hidden="true" /> :
                    id === "VISA" ? <i>VISA</i> : <i dir="ltr">Pay<span>Pal</span></i>}
                  <span>{methods[id]}</span>
                </button>
              ))}
            </div>
          </div>
          <label className="payLine payScenario">
            {tr("Test outcome")}
            <select value={scenario} onChange={e => simulate(e.target.value)}>
              <option value="APPROVE">{tr("Approve")}</option>
              <option value="DECLINE">{tr("Decline")}</option>
            </select>
          </label>
          {declined && <p className="payDeclined" role="alert">{tr("Payment declined. Your seats are still held. Retry to approve.")}</p>}
          <button className="primary paySubmit" data-approved={approved} onClick={pay} disabled={processing || approved || !left}>
            <span aria-live="polite">
              {processing ? <><LoaderCircle className="paySpin" size={19} />{tr("Processing…")}</> :
                approved ? <><CircleCheck size={19}/>{tr("Payment approved")}</> :
                <>{tr(declined ? "Retry payment" : "Simulate payment")} · €{hold.amount}</>}
            </span>
          </button>
          <small className="payNote"><ShieldCheck size={16} />{tr("Demo only. No money will be charged.")}</small>
        </>
      )}
      <button className="payRelease" onClick={() => run(() => finish(hold.booking, true))}>
        {tr(left ? "Release seats" : "Return to seats")}
      </button>
    </div>
  );
}

type Item = {
  seat: number;
  eligible: boolean;
  refund: string | null;
  refundedAt: string | null;
  reason: string | null;
};
type Entry = Result & {
  cancelled: boolean;
  booking: string;
  amount: number;
  price: number;
  method: Method;
  created: string;
  home: string;
  away: string;
  kickoff: string;
  venue: string;
  email?: string;
  block: number;
  items: string;
};
type HistoryPage = { entries: Entry[]; more: boolean };

function RefundForm({ entry, items, run, complete }: {
  entry: Entry; items: Item[]; run: Run; complete: (amount: number) => void;
}) {
  const { tr } = useLanguage();
  const available = items.filter(i => i.eligible).map(i => i.seat);
  const [selected, select] = useState<number[]>([]);
  const [reason, setReason] = useState("");
  const [request, review] = useState("");
  if (!available.length) return items.every(i => i.refund) ? null :
    <small>{tr("Used tickets and tickets past the cancellation deadline cannot be refunded.")}</small>;
  const amount = selected.length * entry.price;
  return (
    <form className="payRefund" onSubmit={event => {
      event.preventDefault();
      if (!selected.length || !reason.trim()) return;
      if (!request) return review(crypto.randomUUID());
      run(async () => {
        const result = await api<{amount: number}>("admin/refunds", {
          booking: entry.booking, requestId: request, reason: reason.trim(), seats: selected,
        });
        complete(result.amount);
      });
    }}>
      {request ? (
        <>
          <strong>{tr("Confirm refund")} · €{amount}</strong>
          <p>{tr("These tickets will be cancelled and the seats released.")}</p>
          <p>{tr(rows(selected))}</p>
          <p>{tr("Reason")} · {reason}</p>
          <div className="officeTools">
            <button type="button" onClick={() => review("")}>{tr("Back")}</button>
            <button className="primary">{tr("Confirm refund")} · €{amount}</button>
          </div>
        </>
      ) : (
        <>
          <div className="payLine">
            <strong>{tr("Refund tickets")}</strong>
            <button type="button" onClick={() => select(selected.length === available.length ? [] : available)}>
              {tr(selected.length === available.length ? "Clear selection" : "Select all")}
            </button>
          </div>
          {available.map(seat => (
            <label key={seat}>
              <input type="checkbox" checked={selected.includes(seat)}
                onChange={e => select(e.target.checked ? [...selected, seat] : selected.filter(s => s !== seat))} />
              {tr(rows([seat]))} · €{entry.price}
            </label>
          ))}
          <label>{tr("Reason")}
            <input required maxLength={240} value={reason} onChange={e => setReason(e.target.value)} />
          </label>
          <button className="primary" disabled={!selected.length || !reason.trim()}>{tr("Review refund")} · €{amount}</button>
        </>
      )}
    </form>
  );
}

function Transaction({ entry: e, admin, run, complete }: {
  entry: Entry; admin: boolean; run: Run; complete: (amount: number) => void;
}) {
  const { tr, locale } = useLanguage();
  const items: Item[] = JSON.parse(e.items);
  const refunds = items.filter(i => i.refund);
  const returned = refunds.length * e.price;
  const paid = e.status === "SUCCEEDED";
  const status = tr(!paid ? "Declined" : !returned ? "Paid" :
    returned === e.amount ? "Refunded" : "Partially refunded");
  const game = tr(e.home) + " " + tr("vs") + " " + tr(e.away);
  const date = (value: string) => timestamp(locale, value);
  function download() {
    const text = [
      "WC 2030 MOROCCO · " + tr("Digital receipt"),
      tr("Simulation") + " · " + tr("Independent concept demo"),
      tr("Receipt") + " " + e.id,
      tr("Booking") + " " + e.booking,
      date(e.created) + " · " + methods[e.method] + " · " + status,
      game + " · " + e.venue + " · " + date(e.kickoff),
      tr("Section") + " " + e.block,
      ...items.map(i => tr(rows([i.seat])) + " · €" + e.price),
      tr("Total") + " €" + e.amount,
      ...refunds.map(i => [tr("Refunded"), date(i.refundedAt!), i.refund, tr(rows([i.seat])), "−€" + e.price].join(" · ")),
      tr("Net total") + " €" + (e.amount - returned),
      tr("Demo only. No money will be charged."),
    ].join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    a.download = "WC2030-" + e.id + ".txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  }

  return (
    <details className="payEntry">
      <summary>
        <span>
          <strong>{game}</strong>
          <small>{date(e.created)} · {methods[e.method]}</small>
          {admin && <small>{e.email}</small>}
        </span>
        <span>
          <strong>€{e.amount}</strong>
          <small data-state={!paid ? "declined" : returned ? "refunded" : "paid"}>{status}</small>
        </span>
        <ChevronDown size={16}/>
      </summary>
      <div className="payDetails">
        <strong>{tr(paid ? "Digital receipt" : "Payment attempt")}</strong>
        <small>{tr(paid ? "Receipt" : "Reference")} · <bdi>{e.id}</bdi></small>
        <small>{tr("Booking")} · <bdi>{e.booking}</bdi></small>
        <p>{e.venue} · {date(e.kickoff)}</p>
        <p>{tr("Section")} {e.block} · {tr(rows(items.map(i => i.seat)))}</p>
        {paid && <>
          <div className="payLine"><span>{items.length} × €{e.price}</span><strong>€{e.amount}</strong></div>
          {refunds.map(i => (
            <div className="payRefundLine" key={i.seat}>
              <div className="payLine"><span>{tr(rows([i.seat]))}</span><strong>−€{e.price}</strong></div>
              <small>{tr("Refunded")} · {date(i.refundedAt!)}</small>
              <small><bdi>{i.refund}</bdi></small>
              {i.reason && <p>{tr("Reason")} · {i.reason}</p>}
            </div>
          ))}
          <div className="payLine"><strong>{tr("Net total")}</strong><strong>€{e.amount - returned}</strong></div>
          <button onClick={download}><Download size={16}/> {tr("Download receipt")}</button>
          {e.cancelled && !returned && paid && <p>{tr("Booking cancelled")}</p>}
          {admin && !e.cancelled && <RefundForm entry={e} items={items} run={run} complete={complete}/>}
        </>}
      </div>
    </details>
  );
}

export function PaymentHistory({ admin = false, run }: { admin?: boolean; run: Run }) {
  const { tr } = useLanguage();
  const [data, setData] = useState<HistoryPage>();
  const [error, fail] = useState("");
  const [query, search] = useState("");
  const [page, navigate] = useState(0);
  const [version, reload] = useState(0);
  const [refund, report] = useState(0);
  useEffect(() => {
    let active = true;
    setData(undefined);
    fail("");
    const path = admin ? "admin/payments?q=" + encodeURIComponent(query) + "&" : "payments?";
    api<HistoryPage>(path + "page=" + page)
      .then(result => { if (active) setData(result); })
      .catch(e => { if (active) fail(e.message); });
    return () => { active = false; };
  }, [query, page, admin, version]);
  function refresh(amount = 0) {
    report(amount);
    reload(v => v + 1);
  }
  function go(next: number) {
    navigate(next);
    report(0);
    document.querySelector(".paymentsDialog")?.scrollTo(0,0);
    if (admin) window.scrollTo(0,0);
  }

  return (
    <div className="payHistory">
      <div className="payLine">
        <small className="payNote"><ReceiptText size={16}/>{tr("Simulated payments only")}</small>
        <button aria-label={tr("Refresh")} onClick={() => refresh()}><RefreshCw size={16}/></button>
      </div>
      {admin && <form className="paySearch" onSubmit={event => {
        event.preventDefault();
        search(String(new FormData(event.currentTarget).get("q")).trim());
        go(0);
        refresh();
      }}>
        <input name="q" type="search" maxLength={100} placeholder={tr("Email, match, receipt or booking")} aria-label={tr("Search payments")} />
        <button><Search size={16}/> {tr("Search")}</button>
      </form>}
      {!!refund && <p role="status"><CircleCheck size={18}/>{tr("Refund confirmed")} · €{refund}</p>}
      {error ? <p role="alert">{tr(error)}</p> : !data ? <p>{tr("Please wait…")}</p> : <>
        {!data.entries.length && <p>{tr("No payments found.")}</p>}
        {data.entries.map(entry => (
          <Transaction key={entry.id} entry={entry} admin={admin} run={run} complete={refresh} />
        ))}
        {(page > 0 || data.more) && <div className="payLine">
          <button disabled={!page} onClick={() => go(page - 1)}>{tr("Previous")}</button>
          <span>{page + 1}</span>
          <button disabled={!data.more} onClick={() => go(page + 1)}>{tr("Next")}</button>
        </div>}
      </>}
    </div>
  );
}
