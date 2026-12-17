import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

// Build a one-page searchable PDF without extra tools or a remote service.
function samplePdf() {
  let pdf = "%PDF-1.4\n",
    offsets = [];
  const stream =
    "BT /F1 12 Tf 40 120 Td (Purple luggage lockers are by the south entrance.) Tj ET";
  for (const object of [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 450 180] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Length " + stream.length + " >>\nstream\n" + stream + "\nendstream",
  ]) {
    offsets.push(pdf.length);
    pdf += offsets.length + " 0 obj\n" + object + "\nendobj\n";
  }
  const xref = pdf.length;
  pdf +=
    "xref\n0 6\n0000000000 65535 f \n" +
    offsets.map((n) => String(n).padStart(10, "0") + " 00000 n \n").join("");
  return Buffer.from(
    pdf + "trailer\n<< /Root 1 0 R /Size 6 >>\nstartxref\n" + xref + "\n%%EOF",
  ).toString("base64");
}

export async function evaluate(admin, guest, customer) {
  const qa = [
    ["en", "How can I refund an extra ticket?", "refund"],
    ["en", "How do I reset my password?", "account"],
    ["en", "Which payment methods are accepted?", "payment"],
    ["en", "How long can I hold seats?", "hold"],
    ["en", "How can I get wheelchair access?", "access"],
    ["fr", "Comment me faire rembourser un billet ?", "refund"],
    ["fr", "Comment transférer mon billet ?", "transfer"],
    ["ar", "كيف يمكنني تحويل تذكرة؟", "transfer"],
    ["ary", "بغيت نرجع الفلوس ديال تيكي زايدة", "refund"],
    ["ary", "فين نلقى الباب باش نوصل للبلاصة؟", "gate"],
    ["en", "What is the flag of Sweden?", null],
    ["en", "Where are the best restaurants in Tokyo?", null],
    ["en", "What is the weather in Rabat?", null],
  ];
  await guest("atlas/mine", undefined, 401);
  for (const path of ["admin/knowledge", "admin/forecast", "admin/risk"]) {
    await guest(path, undefined, 401);
    await customer(path, undefined, 403);
  }
  const lib = await admin("admin/knowledge");
  assert(lib.installed && lib.documents.length >= 32);
  for (const [lang, text, expected] of qa) {
    const result = await guest("atlas/ask", { text, lang });
    assert.equal(
      result.source?.topic ?? null,
      expected,
      text + " · " + JSON.stringify(result),
    );
    if (expected) {
      const doc = lib.documents.find((d) => d.id === result.source.id);
      assert(doc.body.includes(result.source.text));
      assert.equal(doc.language, lang);
    } else assert.equal(result.action, "unknown");
  }
  console.log(
    "Atlas",
    lib.engine,
    qa.length,
    "retrieval, citation and abstention checks passed.",
  );
  const { text } = await admin("admin/knowledge/extract", { pdf: samplePdf() });
  assert.match(text, /Purple luggage lockers/);
  const doc = {
    title: "Luggage lockers",
    body: text,
    language: "all",
    revision: 0,
  };
  await customer("admin/knowledge", doc, 403);
  const { id } = await admin("admin/knowledge", doc);
  const ask = () =>
    guest("atlas/ask", {
      text: "Where are the purple luggage lockers?",
      lang: "en",
    });
  assert.equal((await ask()).source?.id, id);
  await admin("admin/knowledge", {
    ...doc,
    id,
    body: text.replace("south", "west"),
    revision: 1,
  });
  assert.match((await ask()).source.text, /west/);
  await admin("admin/knowledge", { ...doc, id, revision: 1 }, 409);
  await admin("admin/knowledge/" + id + "/delete?revision=2", {});
  assert.notEqual((await ask()).source?.id, id);
  const prediction = await guest("atlas/predictions");
  assert.equal(prediction.matches.length, 48 * 47);
  for (const m of prediction.matches) {
    assert(Math.abs(m.win + m.draw + m.loss - 1) < 0.00003);
    assert(m.score.every((n) => n >= 0 && Number.isInteger(n)));
  }
  assert.equal(prediction.ranking.length, 48);
  for (const [key, n] of Object.entries({
    qualify: 32,
    last16: 16,
    quarter: 8,
    semi: 4,
    final: 2,
    winner: 1,
  }))
    assert(
      Math.abs(prediction.ranking.reduce((a, r) => a + r[key], 0) - n) < 1e-6,
    );
  assert(prediction.metrics.accuracy > prediction.metrics.baseline);
  const forecast = await admin("admin/forecast");
  assert(forecast.length >= 6);
  for (const f of forecast)
    assert(f.expected >= f.sold && f.expected <= f.capacity);
  for (let i = 0; i < 3; i++)
    await admin(
      "staff/scan",
      { code: crypto.randomUUID(), fixture: 10, admit: false },
      404,
    );
  const risk = (await admin("admin/risk")).find((r) => r.event === "Admission");
  assert(risk?.score > 0 && risk.score <= 100);
  const { actor, event, latest } = risk;
  const review = { actor, event, latest, decision: "CLEARED" };
  await customer("admin/risk", review, 403);
  await admin("admin/risk", review);
  await admin("admin/risk", review, 409);
  assert(!(await admin("admin/risk")).some((r) => r.latest === latest));
  console.log(
    "PDF import, re-index, deletion, projections, risk and authorization passed.",
  );
}

export async function evaluateSignals(admin, customer) {
  assert.match(process.env.PGDATABASE, /^tifo_qa_[0-9]+$/);
  const id = (await customer("session")).user.id;
  assert.match(id, /^[0-9a-f-]{36}$/);
  execFileSync("psql", [
    "-X",
    "-v",
    "ON_ERROR_STOP=1",
    "-c",
    "insert into atlas_events(actor,event,result) select '" +
      id +
      "',event,case when event='Payment' then 402 else 200 end from unnest(array['Booking','Payment','Transfer']) event cross join generate_series(1,9)",
  ]);
  const alerts = await admin("admin/risk");
  for (const event of ["Booking", "Transfer", "Payment"]) {
    const r = alerts.find((r) => r.actor === id && r.event === event);
    assert(r.score >= 45 && r.score <= 100);
    assert.match(r.reason, /automation/i);
  }
  console.log(
    "Booking velocity, automation, transfer and payment risk signals passed.",
  );
}
