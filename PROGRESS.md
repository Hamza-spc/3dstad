# 3DSTAD production log
## Intake
- Workspace contained vd.mp4, no prior progress log or commits. Full build required.
- Apple M1 Air, 8 GB, 7 GPU cores, Metal available in Blender 5.2.2 LTS. FFmpeg 9.1, Python 3.14.7. No Cinema 4D installation found. Approximately 9.5 GiB free at intake. Use instancing and compressed plates.
- Extracted 1 s contact sheets and detail crops in renders/reference. The 35.20 s, 30 fps reference is a 4:3 monitor presentation with a 16:9 app. Warm pools on a dark plaza, twisting perforated metal skin, high rounded corners, red LED fascia, white banks of floodlights, striped green turf. Neutral seats turn cobalt. Glass controls, white grotesk type, slim blue actions, moving pointer and ticket perforations. Reference labels disagree between stands and rows. Keep ticket, layout and view consistent.
## Production plan and pending work
1. Generate rounded rectangular bowl, stepped tiers, aisles, rails, pitch, benches, goal nets, lights, facade and district. Index real seats and instance molded shells from points with Geometry Nodes. Use procedural PBR surfaces. Check evaluated instance count and ID transforms.
2. Camera timeline in seconds: 0–5 reveal and match carousel, 5–7 rise, 7–9 stand, 9–10.6 push in, 10.6–13 block labels, 13–15 isolate, 15–22 seat map and selection, 22–24 dive, 24–28 seated pan, 28–35.2 confirmation and QR. Use the reference soundtrack. Deliver 16:9 with full-size interface.
3. Benchmark Cycles Metal, inspect stills and tune light, scale, sightlines and camera. Cache repeated plates. Composite in screen space with projected labels and seat positions.
4. Encode 1080p via FFmpeg, inspect and correct frames, verify scene and metadata, document reproduction.
## First build
- Created scripts/build.py, motion.py and render.py. Blender saved assets/stadium.blend with 30,000 unique seat records, instanced shell + pedestal, animated materials, 25 fps camera keys, procedural textures, district, facade and field.
- Current work: render and calibrate Cycles Metal test angles. Remaining: final plates, interface, encoding, visual and numerical QA, documentation.
## Look development and performance
- Dependency graph counted exactly 30,000 evaluated instances. The camera at frame 601 matched B114-R12-S10 + 1.19 m to Blender float precision. All point coordinates, angles and identifiers checked against the JSON.
- Initial CPU previews exposed overlit seats, missing tunnel cover and cropped building. Retuned spotlights, camera distance and sky, moved the near tunnel off the sightline, closed the canopy edges and repositioned end screens. Inspected revised 1080p reveal.
- First Metal shader compilation took about 4 minutes. Continued CPU look development concurrently. Production renders in progress, 12 samples at full HD for holds, smaller internal motion plates and native HD graphics. Travel script supports a slower native option with NATIVE=1.
## Composite and audit
- Modeled and rendered studio monitor opening. Generated supporting badges and the QR, which decodes to a non-redeemable demo record. Composited the projected stand and block labels, glass cards, cursor and animated two-seat checkout. The isolated picker renders the Block 114 seat instances using their availability attribute.
- Switched away from concurrent full-scene CPU/GPU rendering due to swapping. The CPU rendered the first high-resolution plate. Metal renders the rest. Approximate shutter blur on rapid moves, projected camera rotation during seated sweep. Reduced green bloom and introduced a small optical push during the sweep to cover lens boundaries.
- Reopened the revised file. All 30,000 evaluated instance transforms matched the metadata. Keyed camera poses matched sampled timeline values. Row 12 eye offset error 0.0 m. Center rays hit the playing surface or apron after 61.51, 92.45 and 61.51 m across the three seat angles.
- Pending: finish remaining Cycles plates, composite movie and verify encoded stream and final stills.

## Delivery and final verification
- **Delivered** output/final_video.mp4, assets/stadium.blend, assets/studio.blend, assets/availability.png, crests and QR, procedural source scripts, seat and camera metadata, 167 stadium plates, presentation stills, contact sheet and README.
- Tested the reopened stadium across all 880 timeline frames. The camera matched the planned positions, angles and focal lengths. No file textures were missing. All 30,000 seat positions are unique. Evaluated transforms and forward sightlines passed. See data/scene-check.txt.
- Encoded with FFmpeg and decoded the whole 1920 × 1080 H.264 movie. Audio and picture both last 35.20 s. Checked 26 contact-sheet timestamps against the extracted reference including the entry, lookup, motion, seat view and ticket. The seated sweep has zero uncovered pixels. OpenCV decoded the finished QR as the demo pair for €360. See data/qa.json.
- Formatted the Python sources, compiled them and reran the expanded Blender audit. No production steps remain for this master.

## Differences and limits
- Cinema 4D was unavailable. The editable geometry, animation and monitor scene are in Blender. Finishing graphics and compositing are in Python.
- This is a visual reconstruction with original geometry, simplified surroundings, stylized lighting and regenerated UI. It moves from the monitor to full frame sooner and uses a consistent West Stand selection. The reference's audio is reused. This is a demonstration with simulated inventory.
- The 1080p master uses 25 fps. Fast motion uses lower-resolution internal renders, so fine detail can soften or shimmer during the dives. The seated rotation is reprojected from three same-position Cycles renders. README explains the native motion and optional UHD source settings. Neither an additional 4K master nor a Cinema 4D file was generated.

## Interactive booking website
- Built website/ as an independent Vinext project with a Cloudflare D1 booking ledger and published privately at https://tifo-stadium-3d.hamza-simou-0756.chatgpt.site. Deployment succeeded. The separate local test database does not affect hosted inventory.
- scripts/site_media.py exports clean film transitions from the Cycles plates. scripts/site_model.py exports compact meshes and all 30,000 seat records from the Blender scene. The Three.js camera is positioned from the selected seat. All demo fixtures use the same virtual arena. WebGL fallback shows sample stills.
- Type checks, build, local HTTP and React component tests passed. Two simultaneous overlapping reservations produced one success and one conflict with no partial booking. Checked wallet isolation and price verification. Tested two selected seats and subsequent ticket retrieval on remount.
- Browser access unavailable for visual or WebGL verification. Site is owner-only. Simulated fixtures and QR tickets do not connect to an official venue or payment gateway. See website/README.md.

## Direct seat-to-POV revision
- Replaced the stand, block, selection review and intermediate animation sequence with one continuous seat map and immediate camera selection. Returning preserves the camera centre and zoom of the map. Added a stadium overview, wheel/pinch zoom, keyboard preview and an optional Add seat action.
- Preloaded the mesh data. Replaced the former fixed sample fallback with a CPU rendering path using the selected position and actual meshes.
- Inspected full, close and phone-scale canvas output plus five seat perspectives. Verified mapping at 1,035 sample points. Component tests simulated taps that opened the matching POV, returned to the map and booked a pair, then retrieved the ticket on remount. Type checks, production build and concurrent booking tests passed. These tests exercised the CPU renderer without a live browser.

## Interactive 3D stadium instead of the seat grid
- Removed the two-dimensional seat grid, numbered overlays, map panel and prompts. Get tickets opens the whole 3D bowl with a small back control and camera controls. Drag to orbit, zoom to inspect seats, pan when zoomed. A click intersects the physical chair and opens its POV. An unavailable chair can be previewed, with booking disabled.
- Exported open.bin and exterior.bin from the stadium scene using scripts/site_model.py. Added lib/stadium.ts for the orbit camera, instancing and perspective picking. The CPU fallback now also supports the live zoom camera.
- Checked the whole stadium and zoomed seating renders through the software renderer, including portrait framing. The React integration test clicked actual projected seat positions, previewed a taken seat, checked the pair booking flow, and recovered the saved ticket. Type checks and the production build passed. A browser WebGL session was unavailable for direct inspection.
- Deployment succeeded on the existing owner-only URL with commit 12ed953.

## Section selection in the 3D stadium
- Requested revision in progress. Use the 88 existing seat groups across three tiers. Keep the rendered stadium on screen, highlight sections on hover, frame the chosen section on click, and open the physical chair POV on the next click.
- Remaining work includes section outlines, camera controls, test renders, interaction checks and deployment.
- Implemented in-scene section outlines, hover feedback, an availability and price badge, focused camera, a dimmed perimeter, and direct chair picking within the chosen group. Back and Escape return to the overview. The selected section survives POV visits.
- Inspected software renders of straight, split corner and club-level sections at 1000×640 and 390×750. Local React tests switched sections, previewed an unavailable seat, returned to the same section, booked two available seats and retrieved the saved ticket.
- Improved the animation by keeping the center of the section on screen as the camera rotates. Added automatic refitting after a resize and support for tapping without first hovering. Verified the rotated phone view, keyboard navigation and return controls.
- TypeScript and the new tests/sections.ts checks passed for 30,000 unique seat IDs in 88 sections on four viewport sizes, including 21 transition samples per section and all seat center picks. The local component booking test passed again after the camera changes.
- Production build and existing private site deployment succeeded for commit 2934852 at https://tifo-stadium-3d.hamza-simou-0756.chatgpt.site. Saved representative CPU renderer frames in renders/sections. Browser control was unavailable, so verification used the projected geometry, rendered frames, local HTTP and component tests. The live WebGL presentation remains unverified in a browser.

## State 1 checkpoint
- The project baseline is the annotated tag `state-1` in Hamza-spc/3dstad. Future changes can proceed on main. The rollback convention is documented in AGENTS.md.
- Included the 128 tracked website files as normal files. Their tree matches the source of the private deployment at 2934852. The root project also contains the Blender scenes, scripts, seat records, rendered plates, previews and finished film.
- The supplied video and extracted reference frames remain local. A separate archive of all 16 inputs was checked against the originals in the production workspace. The snapshot excludes credentials, local databases and generated dependency directories.

## Gate-to-seat walkthrough
- Started from state-1. Adding a "naviguate" action in the seat preview. The stadium has modeled tiers, aisle gaps and rails but no spectator gate inventory, so the approach uses a simulated section gate with a path derived from chair coordinates. This is a visual demo, not verified venue routing.
- Built a procedural entrance with section lettering, scanner lanes, ceiling lights and wayfinding. Each route follows a straight or curved aisle, approaches a highlighted seat, and transitions into the original eye position. Playback supports pause, resume, seeking, skipping and replay.
- Inspected representative renders for sections 114, 115, 211, 543, 600, 801 and 820. Long routes initially showed distant proxy boxes near the gate. Updated chair detail to follow the camera and rechecked the renders. Saved a 24 fps software-rendered example in renders/walkthrough/gate-to-seat.mp4.
- All 30,000 gate-to-seat paths passed pose and motion checks, including curved rows. A React integration run exercised playback through automatic arrival, replay, skipping, a group seat change, booking two seats and reopening the saved ticket with the local test database.
- TypeScript, section checks and the production build passed. Published the updated site source 8d1ecab to the existing private URL. Verified the root website tree matches the published source and the state-1 tag is unchanged. Direct browser access was unavailable, so visual QA used the software renderer, including a portrait preview. Live WebGL playback still needs a browser check.

## State 2 checkpoint
- The owner tested and approved the gate-to-seat walkthrough. The annotated tag `state-2` preserves the approved website from feature commit `2d54430`, the route tests and the example video. The website tree matches the deployed source at `8d1ecab`.
- The earlier `state-1` tag remains at `e727ac0`. Both restore points are documented in AGENTS.md. No changes to the running site or booking database were needed for this checkpoint.

## Five fixture designs
- Started from state-2. Applied the five color pairs in fixture order. Two games at Allianz Arena have distinct designs while retaining the original match data. All designs share the original seat coordinates, section IDs and walking routes. The reservation service and database are unchanged.
- Generated five editable Blender scenes in assets/venues with diamond panels, a cable-supported wave roof, exposed trusses, garden terraces or interwoven ribbons. Added surrounding buildings, trees, street lights, roads, paths and landscaping. Each facade, roof and district exports as a separate browser mesh. The website loads the selected match's geometry and colors its seats, gate and POV.
- Added Exterior and Seats controls to the 3D overview. Section picking still opens first. The roof is hidden in selection mode to keep the chairs exposed. An X distinguishes taken chairs from dark upholstery. Adjusted geometry and framing after preview checks for roof clipping and district edges. Used cwebp to encode the 1080p Cycles renders because the installed FFmpeg lacked a WebP encoder.
- Reopened all five scenes with scripts/check_venues.py. Verified 30,000 distinct seats with the correct instance position and orientation in each. Regenerated all 15 meshes independently and compared them byte for byte with the packaged assets. Saved a visual comparison in renders/venues/comparison.jpg and chair, gate and POV samples in renders/venues/interiors.jpg.
- TypeScript and production build passed. Tests covered 88 sections and every seat at four viewport sizes, 30,000 gate routes, five unique asset sets and rear-row visibility. Local component tests switched all five matches and exercised the exterior, return, section, seat, POV and walkthrough at desktop and phone sizes. Browser access was unavailable. Visual checks used Cycles and the software renderer, so live WebGL still needs visual verification in a browser.
- Published source 52efd15 to the existing private site at https://tifo-stadium-3d.hamza-simou-0756.chatgpt.site. Preserved the approved state-1 and state-2 tags. No new public checkpoint has been created.

## Morocco fixtures
- Changed the website's five match cards to Morocco vs Brazil, France, Spain, Argentina and Japan in order. Replaced club crests in the cards, wallet and printable tickets with locally stored national flags from Flagpedia. Kept the dates, prices, stadium designs and booking IDs in place. Existing demo tickets follow the renamed fixture slots.
- Verified the ordered home page labels over local HTTP and inspected each flag. The local React test selected a seat, played the walkthrough, simulated a booking and reopened the ticket for each opponent. All five cards, wallet entries and tickets matched their fixture and flag pair. No live test bookings were made. Direct visual verification in a browser remains unavailable.
- TypeScript, section, walkthrough and venue tests passed. Built and published source 71e34d0 to the existing owner-only site at https://tifo-stadium-3d.hamza-simou-0756.chatgpt.site. The local website tree matches the published source. The two checkpoint tags and original CGI film remain unchanged.

## Spring Boot ticketing
- Starting at 4929854, which includes the Morocco story and fixed wallet. Building an integrated Java 21 + PostgreSQL edition. Keep the current D1 demo and its bookings available during the cutover. No external Java service, email sender or Stripe keys connected at start.
- Built the Spring Boot and PostgreSQL app with account registration, email verification and password reset, protected sessions, role checks, profile editing, an admin dashboard, ticket management and a support inbox. Imported the original layout into a shared seat table, with per-stadium availability overrides. The match editor manages sale windows, venue assignments, base prices and cancellation deadlines.
- Added atomic seat holds, expiry, confirmations, email jobs, audit events, one-seat cancellations, reporting and optional Stripe test checkout and refunds. Packaged the React front end with the service. Added a Dockerfile and a separate transactional CSV importer for verified legacy owner mappings.
- Fixed a Spring bean name collision, reading configuration through a proxied component, and an issue where the framework invalidated the request token after each authenticated request. The local start script now runs a separate JAR copy so a new build does not invalidate classes in the running app.
- Passed TypeScript, both frontend production builds, Maven packaging, all section, seat, route and venue checks, and backend/verify.sh using isolated PostgreSQL databases. Checked simultaneous buyers, repeated confirmations, session revocation, admin edits, sales close, expiry, support inbox privacy, cancellation of one ticket in a group, rebooking, reporting and a synthetic legacy import. A React component run against the real local API covered signup and verification, 3D selection, walkthrough, checkout, wallet, support and administrator screens.
- The combined app runs on http://127.0.0.1:8080. Local messages go to backend/.data/mail and bootstrap credentials are in backend/.data/local.env. These and all databases are excluded from Git. Browser access was unavailable for visual checks. Docker daemon unavailable. External SMTP delivery and Stripe test transactions require provider credentials.
- Published the gateway and shared frontend at Sites source 6be9362 to the existing private URL. The remote site uses its D1 demo until a Java host, PostgreSQL and email provider are provisioned and TIFO_API is configured. Render connection is pending. Existing D1 data has not been imported. Ownership mapping and a final export are required for cutover.
