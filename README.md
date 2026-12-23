# WC 2030 MOROCCO

[Public demo](https://wc2030-morocco.pages.dev) · Cloudflare Pages serves the stadiums. Northflank hosts the Spring Boot API and PostgreSQL database independently of the local app. See [public deployment](ops/public/README.md).

## Spring Boot and PostgreSQL

From the project folder, run `./run.sh` to start the local database and app. Then open [WC 2030 MOROCCO](http://localhost:8080). The [ticket office guide](backend/README.md) covers registration, local email previews, administrator credentials, the customer service inbox, seat holds, simulated payments and refunds, reporting, deployment and importing earlier reservations. The Java build packages the 3D React app and API together.

See the [match-day guide](backend/README.md#match-day) to try live seat updates, QR scanning, ticket transfers, in-app alerts, English, French and Arabic, and admin reports.

## Explore the skyboxes

Run `./run.sh` and open [the Tangier seat map](http://localhost:8080/?fixture=8) or choose **Get tickets** on a match. Select **Skyboxes** beside **VIP lounge**. The arrows switch between Executive, Royal and Panoramic. Each of the six venues has three suites with five bookable balcony seats each. These 90 places share their inventory and pricing with the stadium map.

Drag to look around, then use WASD, arrow keys or the touch pad to walk. Try the TV, drinks fridge, buffet, menu and sofa. The TV shows fixture information. Menu prices are illustrative and there is no catering checkout. Walk through a side door or tap **Balcony**, then select a chair or use **Seats** to try its view and book it.

[Royal interior](renders/skyboxes/royal.jpg) · [Menu](renders/skyboxes/menu.jpg) · [Chairs](renders/skyboxes/chairs.jpg) · [Balcony](renders/skyboxes/balcony.jpg) · [Seat view on a phone](renders/skyboxes/sit.jpg)

## Choose check-in after a simulated payment

Choose a seat on the confirmation screen or in **My tickets**. **My seat** takes you to the seat without requesting the camera, even before choosing a method. Resolve any pending transfer before choosing check-in. Each seat has its own choice.

- **QR code** → **Confirm QR check-in** queues the ticket PDF and leaves the seat transferable. Accepting a transfer replaces the code and lets the new owner choose a method.
- **Verify Face ID** uses the website’s camera check. Read the consent notice, grant access on localhost or HTTPS and look straight ahead in even light. A successful scan locks transfers for that seat and queues its PDF. There is no passkey prompt.

Use **Simulate check-in** to walk up to the gate. QR mode presents a phone to the automated scanner. In face mode tap **Click to scan your face** on the terminal and look straight ahead for a new comparison. A failed check leaves the gate closed. After approval the route continues with a close-up of the turquoise marker and a walk to the seat. Rehearsals are repeatable and leave staff admissions and attendance counts unchanged.

[QR reader](renders/skyboxes/scan.jpg) · [Face terminal](renders/skyboxes/face-desktop.jpg) · [Seat focus](renders/skyboxes/way.jpg)

### How the camera check works

Spring Boot processes square JPEG samples in memory using [three bundled OpenCV models](backend/src/main/resources/face/README.md). Both enrollment and gate checks use distinct frames from one frontal pose. The server runs the spoof classifier and compares against the saved reference when one exists. It leaves the original seat binding and reference expiry unchanged. No microphone, file upload, device passkey, fingerprint or paid provider is used. The server checks the session, current holder, ticket pass and transfer state before locking a seat. The client cannot submit a verification result.

The first successful scan enrolls the current user. Future seat scans match that reference. The app discards camera frames and saves one encrypted biometric template per account for 30 days from enrollment. **Profile → Delete face reference** removes it from the live database. Expired references stop matching immediately and are purged hourly while the app runs. Past backups can still contain encrypted data. Removing the template leaves existing seat locks in place. After expiry or deletion, complete setup again before starting another face rehearsal.

Keep the local key at `backend/.data/ticket-face.key` private, separate from database backups. Spring generates it on first use. For containers, persist `/app/.data` or configure `TIFO_FACE_KEY_FILE` for a protected local path. A missing key with unexpired references prevents verification. Restore the matching key with a database restore. V14 remains in the migration history. V15 preserves previous locks and retires credential verification. V17 adds the per-seat QR choice alongside the existing face binding.

This is a local simulation. Enrollment establishes a face reference for the signed-in account without checking an identity document. The camera checks and RGB classifier can reject a genuine person or accept sophisticated replay, virtual-camera or synthetic input. These checks have no certified assurance for physical admission. Assess consent, retention, accessibility, identity proofing and presentation-attack performance before considering public use.

The Java tests use [licensed synthetic inputs](backend/src/test/resources/faces/README.md). The isolated browser suite in `qa/face.spec.mjs` substitutes a camera stream and runs the real Spring endpoints and models. Run `TIFO_EXTENDED_QA=1 bash backend/verify.sh` against an up-to-date package with the local PostgreSQL and browser test dependencies installed.

## Try the app with mock fans

Run `./run.sh --simulate` from the project root to start the local sandbox. Open the [local matchday simulator](http://127.0.0.1:8090/simulation). The regular ticketing app starts with `./run.sh` at port 8080. Wait for [sandbox readiness](http://127.0.0.1:8090/actuator/health/readiness) to show UP. Always use `127.0.0.1` for the sandbox.

1. Choose **Admin** and click **Run 20 events**. Keep Morocco vs Germany selected to see the Tangier stadium, or choose any match with sales open. The server runs one event about every three seconds, even while you explore other pages. **Stop run** ends the sequence. You can also open **Trigger a single event** for 13 individual scenarios.
2. Switch between **Sold** and **Checked in**. The [admin attendance dashboard](http://127.0.0.1:8090/admin/matchday?fixture=8) and simulator use the same 3D map. It refreshes every five seconds. White outlines identify sections that changed since the previous refresh. Hover or tap a section for its count and assigned gate. [Preview a batch of admissions](renders/tournament/simulator.png).
3. Try **Support** and reply to **One extra ticket for Tangier**. Use **Sandbox** to switch to **Fan**, then open **Contact support** to read your reply. Yasmine also has a three-seat booking and an incoming transfer. You can close My tickets and book additional seats through the normal 3D checkout.
4. Return as **Admin** to inspect sales, payments, refunds, cases, queue activity, risk flags and gate counts. **Hold & watch** creates a hold and a waitlist subscription. Follow it with **Release hold**. **Test queue** briefly enables a single place on a match with the room disabled and restores the setting.

The initial sample has 3,299 fictional accounts. The six showcase matches and the first tournament match have bulk-generated history. Live scenarios use the normal services for bookings, simulated payments, receipts, support, transfers and admissions. On an empty match, create a sale before scanning tickets. One browser profile shares one role across tabs. Use a separate browser profile for simultaneous roles.

The simulator uses a separate local PostgreSQL database named `tifo_simulation`, separate session cookies and the Spring `simulation` profile. Its role cards use public demo credentials. Keep it local, use fictional information and never expose port 8090 through a tunnel. Google login and external email are disabled. Signup codes and receipt previews appear in `backend/.data/simulation/.data/mail/`.

- Stop with Ctrl+C. Restarting with `./run.sh --simulate` keeps previous activity. A stopped run does not resume automatically.
- For a clean rehearsal, stop the simulator first and run `./run.sh --simulate --fresh`. This archives the previous database as `tifo_simulation_YYYYMMDD_HHMMSS` and the mailbox as `mail-YYYYMMDD_HHMMSS` on the same Mac. Each archive uses additional disk space.
- To verify the simulator, start it with the sample setup, leave automatic activity stopped and run `node backend/verify-simulation.mjs` in another terminal from the root. It adds sample actions, signs up a test fan, checks authorization and verification, retries a payment, exchanges a private message and checks QR admission and duplicate rejection.

## Tournament and matchday

Open [Tournament](http://localhost:8080/tournament) below the featured matches. Filter by date, round, team, city or tickets on sale. Select a team to see its profile, a group for its six matches or **Tickets** to open that fixture’s 3D seat map. Visit the [groups](http://localhost:8080/groups), [Morocco](http://localhost:8080/teams/MAR) and the [knockout bracket](http://localhost:8080/tournament/bracket). Select any tie to inspect the score and follow its path to the next round.

Preview the [desktop calendar](renders/tournament/calendar.png), [Arabic mobile calendar](renders/tournament/calendar-ar.png) and [3D attendance dashboard with synthetic test data](renders/tournament/attendance-simulation.png).

This independent example uses the existing 48-team sample draw and six Moroccan venues. The 104 fictional matches run from 12 June to 23 July 2030 in Moroccan time. The six original showcase matches keep separate inventory and bookings. Only the six showcases appear in the default home carousel. Knockout sales require both teams to qualify. All payments remain simulated.

Sign in with an administrator account on the same host to use these pages.

| Page | Controls |
| --- | --- |
| [Tournament](http://localhost:8080/admin/tournament) | Swap team positions before the first result, edit kickoff and sales, publish or correct a score, enter penalties and clear results. |
| [Sales](http://localhost:8080/admin/sales) | Filter the payment ledger by date, method and fixture. Compare orders, declined attempts, gross, refunds and net revenue by day, method or match. Refunds count on their issue date. |
| [Live attendance](http://localhost:8080/admin/matchday) | Switch between sold and checked-in seats in the 3D stadium. Inspect sections, arrivals per minute and assigned gates. The dashboard polls every five seconds. The gate comes from the ticket since a scan has no turnstile identifier. |
| [Waiting rooms](http://localhost:8080/admin/traffic) | Set the number of concurrent admissions per fixture. Zero disables the room. See the queue, admissions and ticket watch counts. |
| [Support analytics](http://localhost:8080/admin/service) | Inspect workload, unanswered cases, priorities, first replies and resolution times by current assignee and category. |
| [Forecasts](http://localhost:8080/admin/intelligence), [risk review](http://localhost:8080/admin/risk) and [Atlas guides](http://localhost:8080/admin/knowledge) | Filter demand and gate estimates, inspect the standalone tournament simulation, review flagged activity and maintain indexed guidance. |

The draw gives three points for a win and one for a draw. Ties use goal difference, goals scored, draw position and team code. The top two in each completed group qualify. After all 72 group matches, the best eight third-place teams join them with no immediate group rematch. This is a sample ranking and pairing policy. Atlas predictions use the original sample groups independently of admin changes and never update results. The bracket has 16 opening ties, eight in the next round, four quarter-finals, two semi-finals, a third-place match and a final. Drawn knockout games need a decisive shootout. Publishing closes sales. Outstanding holds block publication. Changes that would replace teams with an existing result or active tickets are rejected.

For a high-demand fixture, a verified fan joins the waiting room from the stadium map. Keep the tab open to retain a place. Waiting entries expire after two minutes without renewal. Admission lasts ten minutes or until a hold succeeds. **Join waitlist** on the map separately requests a one-time in-app notice after a hold, cancellation, refund or seat reopening releases an available seat. The alert gives no priority or guarantee.

Spring and PostgreSQL are required. Flyway V12 creates the draw and schedule once. V13 adds room admissions, watches and the release queue. Run `TIFO_EXTENDED_QA=1 bash backend/verify.sh` after packaging the app with local PostgreSQL running, the QA browser installed and port 18080 free. It uses a disposable database for the full competition, booking, browser, load and recovery checks. Avoid entering test results into the persistent database.

## Phase 5 · Testing, monitoring and recovery

Use `./run.sh` for the regular app. [Readiness](http://127.0.0.1:8080/actuator/health/readiness) checks Spring and PostgreSQL. Sign in as an administrator on the same host to open [Swagger UI](http://127.0.0.1:8080/swagger-ui/index.html).

- `./ops/check.sh` runs the full local verification suite, including a separate checkout database and a temporary Docker stack.
- `./ops/stack.sh up` starts an independent development app with Grafana, Prometheus and centralized logs. Stop it with `./ops/stack.sh down`.
- `./ops/backup.sh` snapshots the native local database. The [engineering guide](ops/README.md) covers setup, test scope, recovery into a new database and CI delivery.

## Daylight, directions and Atlas AI

Use the sun or moon in the header or stadium camera controls to switch lighting. The choice stays in this browser. Select **naviguate** or **Level route** in a seat preview to watch the walkthrough from the gate to your seat. Select **Skip** to jump straight to your seat view.

Open **Atlas AI** using the floating chat icon in the bottom-right corner of the match selection page. Try “Two seats for Tunisia under €95 each” followed by “Closer to the pitch”. Open the suggested view in 3D, or select Book and confirm to go to simulated checkout. Use **Groups → Tournament predictions** for the independent 48-team simulation. Administrators have separate Forecasts, Atlas guides and Risk review pages.

See [Atlas setup, data sources and verification](backend/atlas/README.md) for the local model, PostgreSQL search, privacy, forecasts and tests.

## Simulated checkout

Sign in with a verified account, choose a seat in the stadium and select **Book seat**. Choose Visa, Mastercard or PayPal. Set **Test outcome** to **Decline** to see a retry, or **Approve** to receive the demo ticket. Open **My tickets → Payment history** for downloadable receipts. Administrators can review payments and refund tickets at [Payments](http://localhost:8080/admin/payments).

See the [checkout](renders/checkout/checkout.png), [mobile retry](renders/checkout/retry-mobile.png), [refund review](renders/checkout/refund.png) and [payment guide](backend/README.md#simulated-payments). The simulator runs locally, collects no card details and moves no money. This is an independent concept with no official tournament affiliation.

## Interactive stadium

The [website](website/README.md) opens an interactive 3D stadium. Hover over a section to see its price and availability, select it to zoom in, then pick a seat to see its view. The six Moroccan venues have 377,957 individually addressable seats across 608 sections.

Select **naviguate** beside the seat details to walk through a simulated gate to your chosen chair. [Watch an example from Section 114](renders/walkthrough/gate-to-seat.mp4). The demo uses the stadium model for its routes. Use official venue directions at real events.

### Find and compare seats

Open [a sample fixture](http://localhost:8080/?fixture=7) and choose **Find seats**. Set the number of people from one to six. Enter a limit per seat in euros or a maximum distance in metres. The finder shows available places together in one row and displays the total. **Best view** favours midfield, moderate elevation and proximity. **Lowest price** and **Closest** prioritise price and distance respectively. The distance limit applies to every seat in the group and measures horizontal distance to the nearest pitch boundary.

Use **Compare top two** for the first two results. To compare your own choices, preview any seat, press **Compare views**, then select a second seat on the map or in the finder. Drag inside either 3D view. Choosing a view keeps its group together. **Book** asks Spring to recheck availability, the sales window and price before placing a hold.

Select **Wheelchair space** for one bay with up to five companions, or **Step-free seats** for chairs along the rear gallery of the lower tier. The web model designates 196 bays and 1,176 adjacent chairs across six stadiums. **Level route** shows a wider gate and a flat approach. These are illustrative layouts for the simulation. Confirm actual access with the venue.

### Moroccan stadiums

Open [Stadiums](http://localhost:8080/stadiums) in the Spring app. Each stadium has a guide, a sample match, four price zones and links to the interactive exterior and the seating bowl. Browse the [six exterior renders](renders/venues/morocco.png), [directory](renders/venues/stadiums.png), [Hassan II entrance](renders/venues/hassan-ii-gate.png), [view from the upper tier](renders/venues/hassan-ii-view.png) and [Fès phone view](renders/venues/fes-mobile.png).

| Guide | Model capacity | Sections | Demo opponent | Blender scene |
| --- | ---: | ---: | --- | --- |
| [Grand Stade Hassan II](http://localhost:8080/stadiums/hassan-ii) | 115,000 | 144 | Portugal | [Tent canopy](assets/venues/hassan-ii.blend) |
| [Prince Moulay Abdellah](http://localhost:8080/stadiums/rabat) | 69,500 | 116 | Senegal | [Woven facade](assets/venues/rabat.blend) |
| [Grand Stade de Marrakech](http://localhost:8080/stadiums/marrakech) | 41,245 | 72 | Egypt | [Ochre towers](assets/venues/marrakech.blend) |
| [Ibn Batouta Stadium](http://localhost:8080/stadiums/tangier) | 75,600 | 124 | Germany | [Open bowl and glazed galleries](assets/venues/tangier.blend) |
| [Grand Stade d’Agadir](http://localhost:8080/stadiums/agadir) | 41,144 | 80 | Ghana | [Earth terraces](assets/venues/agadir.blend) |
| [Complexe Sportif de Fès](http://localhost:8080/stadiums/fes) | 35,468 | 72 | Tunisia | [Blue track](assets/venues/fes.blend) |

The capacity targets come from [CAF’s 2025 venue announcement](https://www.cafonline.com/afcon2025/news/caf-and-morocco-loc-announce-host-cities-and-venues-for-totalenergies-caf-africa-cup-of-nations-morocco-2025/) and [Populous’s proposed Hassan II design](https://populous.com/showcases/stade-hassan-ii). The supplied collage informed the forms and colors. These independent models are illustrative. The seat positions, section gates, ticket prices, fixtures and walking paths are simulated. Actual stadium plans and future capacities may differ. Follow official venue directions on match day.

The [Tangier model](http://localhost:8080/?fixture=8) takes its seating design from [OMSI’s virtual tour](https://omsi.it/fr/visite-virtuelle-du-stade-tanger/). Try section **8025, row 26, seat 1** to face the TANGER lettering. Compare the [midfield view](renders/venues/tangier-view.png), [end stand](renders/venues/tangier-goal.png) and [upper tier at night](renders/venues/tangier-night.png). Tangier opens in daylight until a visitor explicitly chooses a lighting mode.

Blender and the browser read the same per-seat colour indices in `tangier-layout.json`. The letters occupy sections 8211 through 8216. The Tangier chair mesh uses the same local coordinates and scale as the shared chair. Regenerate it with `python3 scripts/morocco.py tangier`, then use `VENUES=tangier` on the Blender command below.

The browser loads only the selected district, shell, roof, bowl and row data. WebGL uses instancing, lower detail in the distance and section outlines for aerial picking. The walkthrough starts at the section access gate, goes down the aisle and across the selected row, and finishes at the same camera position as the seat view. For example, section 5250 uses gate H3-50. Exterior entry structures are architectural illustrations. The animation does not simulate a route from a particular street entrance.

### VIP lounge

With `./run.sh` running, open [Hassan II](http://127.0.0.1:8080/?fixture=5) or choose **Get tickets** for a match. Click the gold **VIP lounge** button beside **Find seats** on the map or in a seat view. You can explore the room without signing in.

1. Use the side arrows to browse boxes. Point at a chair to see its row and number. Select it to see the pitch from that seat. Drag or use the arrow keys to look around.
2. Choose **Add seat** to keep the current choice and return to the room. Select up to six places in the same box. Remove a place using its row and seat chip. Clear the selection to switch boxes. A lock marks an unavailable place.
3. Choose **Navigate** in the room to walk in from its gate. Choose it from a chair to follow the route to that seat. **Skip** ends the preview. The usual verification check still applies to **My seat** on purchased tickets.
4. Check the total and choose **Book** for simulated checkout. The room layout is illustrative. The price, gate, section and seat IDs come from the same inventory as the stadium map. Booking on either screen reserves the same places.

[Watch the 37-second walkthrough](renders/cinematic-local/vip-lounge.mp4) · [Room preview](renders/cinematic-local/07-lounge.jpg) · [Two selected seats](renders/cinematic-local/12-selected-seats.jpg) · [Gate](renders/cinematic-local/13-entry.jpg) · [Phone layout](renders/cinematic-local/14-phone-selection.jpg)

There are 140 boxes across the six venues. Each represents 11 existing premium places in two rows. The 1,540 places include 48 wheelchair spaces. No extra capacity or separate lounge credential is created. The box and corridor are procedural Three.js geometry. The pitch view uses the selected seat’s stadium coordinates. The room loads on demand and reuses the renderer when you switch boxes. Reduced motion shortens camera moves.

### Stadium settings and the interactive walkthrough

Open [Tangier](http://localhost:8080/?fixture=8). Use the sliders icon on the home page, stadium map or seat view. Select **Sunset** and **High**, turn on **Matchday atmosphere**, then choose a seat and start the walkthrough.

- **Auto** chooses a rendering budget from browser hardware hints. Low keeps a small generated texture. Medium and above add surface relief, reflections, extra netting, light glows and street activity. High and Ultra add depth of field during the gate pause. Ultra increases the near-seat detail radius.
- **Matchday atmosphere** animates flags and stadium displays. The plaza, seats, lounge and pitch remain free of human figures at every quality setting. Reduced motion stops ambient animation and bypasses the gate zoom.
- **Stadium sound** starts off and stays local to the tab. The browser synthesizes crowd ambience and a chant rhythm, with a gate announcement when a suitable local voice is available. Lighting, quality and atmosphere preferences persist in browser storage.
- The home page uses existing venue stills with color adjustments. The software renderer retains simplified lighting and geometry. No external media generation service or new backend is required.

Archived graphics samples from before the VIP revision may show figures. [Earlier Tangier walkthrough](renders/phase-6/tangier.mp4) · [Previous chairs](renders/phase-6/previous.jpg) · [Updated chairs](renders/phase-6/day.jpg) · [Tangier at sunset](renders/phase-6/sunset.jpg) · [Fès at night](renders/phase-6/fes-night.jpg)

Run `node scripts/surface.mjs` inside `website/` to regenerate the ETC2 texture. The build fingerprints it for caching. Use `node_modules/.bin/jiti tests/assets.ts` in that directory to check the mip chain, lighting probes and rendering budgets. With the QA server running on port 18080, run `npm test -- graphics.spec.mjs` from `qa/` for the mobile controls and walkthrough test.

### Rebuilding the venue models

The assets are already included. To regenerate or check the six models, run from the repository root with Python 3, Blender and cwebp on PATH.

```sh
python3 scripts/morocco.py
blender -b --factory-startup --python-exit-code 1 -P scripts/morocco_blender.py
blender -b --factory-startup --python-exit-code 1 -P scripts/check_morocco.py
(cd website && node_modules/.bin/jiti tests/morocco.ts)
```

For a single render, prefix the Blender generation command with `VENUES=hassan-ii`. Set `SPP=8` for more samples or `SCALE=50` for a smaller preview. The [layout generator](scripts/morocco.py) defines the profiles and writes compact seat rows. Rebuild the app after changing assets. Preserve the existing section and seat codes and migrate any inventory changes explicitly in PostgreSQL.

### Archived 3D designs

The five original stadium designs are archived for the earlier film and the State 3 checkpoint. Their fixtures are closed and their tickets are invalid. The editable source files remain available below.

| Match | Palette | Architecture | Editable scene |
| --- | --- | --- | --- |
| Morocco vs Brazil | Red and white | Diamond facade and rounded rim | [Quilt](assets/venues/quilt.blend) |
| Morocco vs France | Blue and white | Suspended wave roof and vertical fins | [Sail](assets/venues/sail.blend) |
| Morocco vs Spain | Yellow and black | Steel trusses and corner floodlights | [Forge](assets/venues/forge.blend) |
| Morocco vs Argentina | Green and white | Stepped terraces and scalloped canopy | [Grove](assets/venues/grove.blend) |
| Morocco vs Japan | Red and green | Woven ribbons, twin arches and palms | [Arc](assets/venues/arc.blend) |

The [palettes](website/lib/venues.json) follow match order. To regenerate the browser meshes, Blender scenes and 1080p fixture previews on the Mac, run these commands from the project root with Blender and `cwebp` installed. The scripts overwrite generated variants and leave the original animated film scene intact.

```sh
BLENDER=/Applications/Blender.app/Contents/MacOS/Blender
python3 scripts/venues.py
SAVE=1 SCALE=100 SPP=14 "$BLENDER" -b -t 4 --python-exit-code 1 -P scripts/venues.py
"$BLENDER" -b --python-exit-code 1 -P scripts/check_venues.py
for id in quilt sail forge grove arc; do
  cwebp -quiet -q 93 "renders/venues/$id.png" -o "website/public/venues/$id.webp"
done
```

Use `VENUES=0,2` on either generation command to rebuild just the first and third designs. The Blender check reopens all five files and compares each chair's identifier, position and orientation with the inventory. See the [website tests](website/README.md) for the browser assets and seat picking.

## Saved versions

[State 4](https://github.com/Hamza-spc/3dstad/tree/state-4) captures the six Moroccan stadiums, intelligent seat selection, day and night lighting, the Skip-only walkthrough and [Atlas AI](backend/atlas/README.md) before Phase 4. The Spring Boot project includes migrations through V10. To open this checkpoint in a separate folder, run these commands from the repository root.

```sh
git fetch origin tag state-4
git worktree add --detach ../3dstad-state-4 refs/tags/state-4
```

[State 3](https://github.com/Hamza-spc/3dstad/tree/state-3) includes simulated checkout, refunds and email signup codes.

[State 2](https://github.com/Hamza-spc/3dstad/tree/state-2) adds the approved **naviguate** walkthrough and playback controls. Use `state-2` in the commands below to open that version.

The annotated Git tag [state-1](https://github.com/Hamza-spc/3dstad/tree/state-1) preserves the section-to-seat booking flow before the walkthrough and the CGI production files. To open a separate copy without changing current work, run the following from the project root.

```sh
git fetch origin tag state-1
git worktree add --detach ../3dstad-state-1 refs/tags/state-1
```

The snapshot includes the website source, public assets, seat inventory, database schema, tests, Blender scenes, scripts, rendered plates and final film. Live reservations, credentials and local build caches stay outside Git. The original reference video and its frame extracts are local production inputs. Running the website does not require them.

## CGI production

Watch [the finished booking journey](output/final_video.mp4) or [review the sequence at a glance](renders/contact.jpg). The movie is a 35.20 second CGI product demonstration with an animated pointer. The fixture, prices, inventory and non-redeemable ticket are illustrative.

## Open the project

Open [stadium.blend](assets/stadium.blend) in Blender 5.2.2. The active camera is **Journey**. Use the timeline markers to inspect each stage. The model uses metres, Z up and the field centre as the origin. The stadium is an original interpretation of the supplied visualization, with a 105 × 68 m pitch. The labels refer to the example fixture. The model is not a survey of the Allianz Arena.

| Frame | View |
| ---: | --- |
| 1 | Three-quarter stadium and surrounding district |
| 176 | Vertical plan and West Stand |
| 268 | Stand with hospitality gallery and two main decks |
| 367 | Block 114 |
| 601, 642, 683 | Left, centre and right views from Row 12, Seat 10 |

The stadium file includes all geometry, the camera track, animated seat color, lights and procedural materials. **The screen graphics are a separate compositing pass.** The silver monitor has its own [studio scene](assets/studio.blend). The UI, projection, atmosphere, motion effects and ticket timing live in [film.py](scripts/film.py). The film starts inside a monitor presentation and pushes to full-screen 16:9. The supplied 4:3 video keeps its monitor visible for longer.

### Seat editing

- In collection 03, inspect the Geometry Nodes modifier on **Reserved seating**. The source mesh has one vertex per seat. Each point carries block, row, seat and yaw. The two hidden source objects are the editable molded shell and steel pedestal. Edit these to change all seats. Avoid realizing all instances on the 8 GB machine.
- [seats.json](data/seats.json) follows the point order. Each record gives a unique ID, block, row, seat, floor position in metres, yaw in radians about Z and pre-selection availability. The chair faces local −Y. The West Stand lies along positive Y.
- The example pair is B114-R12-S10 and B114-R12-S11. The eye point is (6.3675, 51.5, 6.43), 1.19 m above seat 10's floor anchor. A fixed eye pans across the pitch. The ticket uses €180 per seat, €360 total.
- [motion.py](scripts/motion.py) writes the camera keys, [camera.json](data/camera.json) and [screen.json](data/screen.json). The latter holds projected coordinates for labels and seat highlights. Keep the camera and projection data together if changing the framing. [map.py](scripts/map.py) isolates 504 real instances for the availability pass and reads their status from JSON.
- The concrete, metal, grass and seat finishes use built-in Blender materials. No third-party texture pack or remote assets are required.

## Reproduce on macOS

Run commands from this folder. This build used the M1 Metal device in Blender 5.2.2 LTS, Python 3.14, the macOS Helvetica Neue family and FFmpeg 9.1 with libx264. The original vd.mp4 supplies the AAC soundtrack and four small supporting crest crops. The primary pair of badges is drawn in [badges.py](scripts/badges.py). Keep the source video in place for sound and badge extraction. Review permissions for the supplied audio and branding before external distribution.

```bash
cd ~/Desktop/3dstad
python3 -m venv .venv
.venv/bin/python -m pip install -r scripts/requirements.txt
BLENDER=/Applications/Blender.app/Contents/MacOS/Blender
```

### Recompose from included plates

```bash
.venv/bin/python scripts/film.py 1.5 12 19 27.5 33
bash scripts/finish.sh
```

The first command writes individual PNGs at times in seconds. The second rebuilds the MP4, verifies it and exports full-size stills. The compositor streams RGB frames directly to FFmpeg. The final stream uses 1920 × 1080, 25 fps, BT.709 and H.264. The source runs at 30 fps. Both have the same duration.

### Regenerate the editable scenes and plates

Use a working copy if you have manual edits. Rebuilding writes the generated scenes, metadata and assets again. The plate queue resumes by file name. Move the previous plate directory aside when changing geometry, light, camera or quality.

```bash
bash scripts/build.sh
.venv/bin/python scripts/badges.py
"$BLENDER" -b --factory-startup --python-exit-code 1 -P scripts/studio.py
"$BLENDER" -b --factory-startup assets/stadium.blend --python-exit-code 1 -P scripts/check.py
# Only when invalidating an existing cache
mv renders/plates "renders/plates-$(date +%Y%m%d-%H%M%S)"
bash scripts/plates.sh
bash scripts/finish.sh
```

The travel queue uses 167 unique Cycles plates. It holds native HD views at 12 samples and uses 52% or 65% linear resolution with 3–4 samples for moving shots. Denoising and a short projected shutter reduce motion noise. The ease-in and ease-out use short reprojections of the adjacent hero views. For the seated rotation the compositor transforms three camera plates from the same eye using lens and rotation matrices, feathers their overlap and applies a small zoom to fill the frame. The availability layer expands into the picker and contracts back to the selected seats. All stadium imagery comes from the generated scene.

Use `NATIVE=1 SPP=12 bash scripts/plates.sh` with an empty plate folder to render the motion plates at native HD. Set `CPU=1` to force CPU rendering. First-time Metal kernel compilation can take several minutes. Keep the rendering jobs sequential on 8 GB machines.

### Optional UHD stills or source plates

```bash
mkdir -p renders/uhd
UHD=1 SCALE=100 SPP=16 DEST=renders/uhd "$BLENDER" -b --factory-startup assets/stadium.blend --python-exit-code 1 -P scripts/render.py -- 1 683
```

This sets the 3D render to 3840 × 2160. The included interface and movie master are designed at 1080p. For a fast test use `SCALE=40 SPP=4` without UHD.

## Verification

[Scene audit](data/scene-check.txt) records direct transform checks and sightline ray casts. [Movie audit](data/qa.json) records the decoded QR, sampling times and coverage checks. Run `.venv/bin/python scripts/qa.py` to decode the complete film and regenerate the [contact sheet](renders/contact.jpg). The [production log](PROGRESS.md) tracks iterations and limitations. Initial look tests are in renders/development and reference extractions are in renders/reference.

To add bulk fictional bookings and matchday attendance to the regular local database, run `bash backend/seed-mock-data.sh` once. This is separate from the sandbox database and adds records to local admin reports. It creates 3,296 mock users. It cannot be undone with the simulator reset command. The seed script refuses to run again after installation.
