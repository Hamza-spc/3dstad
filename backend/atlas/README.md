# Atlas AI

## Using the app

Start the full Spring Boot app from the repository root with `./run.sh`. Open [WC 2030 MOROCCO](http://localhost:8080/). Select the floating chat icon in the bottom-right corner of the match selection page to open Atlas. The standalone static preview lacks the Spring services.

Select English, French, Arabic or Moroccan Darija in the assistant. The app language provides the initial setting. Example questions include “Two seats together for Tunisia under €95”, “Closer to the pitch”, “Comment transférer mon billet ?”, “أريد ٣ تذاكر لمباراة مصر” and “بغيت نرجع الفلوس ديال تيكي زايدة”. The reset icon clears this tab's conversation and preferences.

The assistant supports ticketing tasks and extractive answers from published guides. It can misunderstand ambiguous phrases. A match name or city selects the fixture. With no match in the conversation it uses the highlighted match. The budget is per seat in euros. Seat results show the group total and the most distant seat's distance to the pitch. Always review the match, seat list and total.

- Ask for a seat to check the current stock, section closures, overrides, price, accessibility and adjacent seats. Results are a snapshot. The app rechecks stock and price before opening the preview or starting checkout.
- Choose **View in 3D** to open that exact seat. **Book** shows the selection again. Only explicit confirmation and a verified login can place a five-minute hold. Payment requires a separate action in the simulated checkout.
- Ask for **My tickets** to read your current tickets and holds. The Spring endpoint derives the holder from the logged-in session and omits QR secrets. Atlas cannot transfer, cancel, refund, approve payments or admit visitors.
- Use **Contact support** to write to staff. An extractive automated answer appears in eligible open threads. The help desk displays classification, tone, priority, an extractive summary and an editable suggestion. The agent chooses what to send. Every submitted support case remains accessible to staff.

## Local setup

The app uses the project's [Spring Boot and PostgreSQL setup](../README.md). The first run downloads free model files and Python packages if missing. Use `uv` or Python 3.12 with venv and pip, curl, shasum and Poppler's `pdftotext`. Run `bash backend/atlas/setup.sh` to repair the cache. The setup verifies both model files with SHA-256. Dependencies and the encoder are stored in ignored `backend/.data/atlas`. No AI service credentials are needed.

[Multilingual MiniLM](https://huggingface.co/Xenova/paraphrase-multilingual-MiniLM-L12-v2) runs locally through ONNX Runtime on two CPU threads. Spring starts a single worker over standard input and output. The worker never opens a network socket. The model handles embeddings and semantic intent matching. A constrained dialogue flow handles quantities, price limits, languages and authorized tools. The app composes answers from live data, translated prompts and retrieved text. It has no general-purpose generative model. Without the encoder, semantic retrieval is unavailable and the document editor refuses to replace an index. The standard ticket flows remain available.

This Mac uses [pgvector 0.8.1](https://github.com/pgvector/pgvector/tree/v0.8.1) with PostgreSQL 14. On another machine, install the extension for the PostgreSQL version that runs the project before starting the app. Flyway enables it where available. For an existing migrated database, run `CREATE EXTENSION IF NOT EXISTS vector` as database owner, then restart the app. Normalized 384-component float arrays are cast to vectors for exact cosine search. A Java cosine scan supports local databases without pgvector. The editor reports the active engine.

The [Atlas guides page](http://localhost:8080/admin/knowledge) accepts text, Markdown and searchable PDFs up to 2 MB. The PDF preview reads the first 40 pages. Review the imported public text before publishing. The text limit is 40,000 characters. Scanned images require separate OCR. Each revision atomically replaces the document's overlapping passages and embeddings. Deletion removes its passages. The initial 32 guides cover eight ticketing topics in four languages. Short ticketing terms boost matching topics, particularly for Darija. A low-scoring query falls back to a clarification or staff handoff. Each cited answer identifies the guide, document number and passage. Earlier chat entries remain snapshots.

## Data and interpretation

- The browser keeps the last 20 conversation turns, recent preferences and up to eight previous view features in tab-scoped session storage, separated by account. Private reservation replies are excluded from storage. Avoid sharing passwords, payment details or QR codes in questions.
- Match ranking considers sales status, budget, recent interest and price. The seat finder scores viewing angle, elevation and proximity. When there are previous previews, the default ranking gives 80% weight to the view score and 20% to similarity in price, distance and view score. Explicit cheapest and nearest requests retain their original ordering.
- [Forecasts](http://localhost:8080/admin/intelligence) projects active confirmed sales to closing time using weighted seven- and 28-day daily rates, capped at available capacity. The peak booking hour uses time-decayed counts in Morocco local time. Projected gate loads follow the current mix of sold seats. Change assumed hourly throughput to explore a queue scenario. Estimates are especially uncertain when few tickets have sold. No historical event data is fabricated.
- [Risk review](http://localhost:8080/admin/risk) compares the last ten minutes of booking, release, payment, transfer and admission events with earlier activity. The score combines burst thresholds, rejection count, automation signals and deviations from the previous 30 days of activity. These scores prioritize cases for human review. Only actor, operation, outcome and timing are logged for detection. Events expire after 30 days. The current window refreshes every 30 seconds. Review decisions go to the audit log. No automatic penalty is applied.

## Football model

[The tournament page](http://localhost:8080/groups#predictions) is a standalone simulation with no official affiliation. It uses the existing 12 sample groups from `website/lib/groups.json`. The simulation never changes real fixtures, sales, prices or ticket holders.

The [CC0 international results dataset by Mart Jürisoo](https://github.com/martj42/international_results) supplied 25,069 completed internationals from 2000 through 2025. The local CSV retains date, teams, full-time goals and neutral-ground indicator. The training script computes pre-match Elo and exponentially weighted goal difference, then fits a regularized Poisson model with a home-ground feature. It trains on 21,772 matches through 2022 and evaluates on the next 3,297 using chronological rating updates. Accuracy was 59.0% against a 47.0% majority-class baseline. Mean absolute error was 0.98 goals per side. These figures describe historical evaluation only.

After fitting all available data, the script generates every ordered pair on neutral ground and simulates 10,000 tournaments using seed 2030. The displayed score is the modal score. Groups use points, goal difference, goals scored and a random tie-break. The top two in each group and eight best third-place teams advance. Knockout pairings are randomized and tied games use an even draw to choose who advances. No official bracket is implied.

From the project root, reproduce the simulation and run the tests with the local database running and Java 21 on the path. The backend checks use a disposable loopback database and local email previews. Build the Spring jar first with `./run.sh` if needed. Restart it after retraining to serve the new model.

```sh
backend/.data/atlas/env/bin/python backend/atlas/train.py
(cd website && node_modules/.bin/tsc --noEmit && node_modules/.bin/jiti tests/atlas.ts)
(cd website && node_modules/.bin/jiti tests/finder.ts && node_modules/.bin/jiti tests/morocco.ts)
(cd website && node_modules/.bin/jiti tests/walk.ts && node_modules/.bin/jiti tests/sections.ts && node_modules/.bin/jiti tests/venues.ts)
TIFO_ATLAS_QA=1 bash backend/verify.sh
```

The retrieval checks include topic and language matching, verbatim passage grounding, out-of-scope questions, PDF ingestion, editing, stale revisions and deletion. The integration suite also checks private reservations, support roles, risk decisions, simulation totals and sales projections. These small tests detect regressions and cannot establish general accuracy.
