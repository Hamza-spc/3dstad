# WC 2030 MOROCCO

## Spring Boot edition

From the project root run `bash backend/start.sh` to build the 3D frontend and serve it with Spring Boot on [127.0.0.1:8080](http://127.0.0.1:8080). See [the backend guide](../backend/README.md) for PostgreSQL, account activation, staff roles and deployment. This edition loads the match catalog, stadium assignments, prices, availability and account tickets from the Java service. Times display in the visitor's time zone.

The standalone Java build uses `spring/main.tsx` and the same React components as Sites. For the Sites deployment, configure the Worker binding `TIFO_API` with the HTTPS origin of the Java service when ready to switch inventory. The gateway in `app/api/tifo/[...path]/route.ts` forwards only the application cookies and the CSRF token. Use the frontend origin as the backend's `APP_ORIGIN` for email links and checkout returns. Without the binding, the hosted demo uses the original D1 flow below. A configured service outage does not switch users back to D1.

See [Match day](../backend/README.md#match-day) for ticket transfers, the scanner, notifications and admin reports. Direct Spring connections use WebSockets with polling as a fallback. The Sites HTTP gateway can use polling when connected to Spring. Keep the old API names and device key when upgrading to retain existing sessions and demo wallets.

## Original Sites demo

A working reservation demo with shared inventory for five illustrative fixtures. Five original stadium designs share a 30,000-seat layout. Dates, prices and allocations are simulated. No payments or official entry credentials are issued.

Use Node 22.13+ and run from this directory.

~~~sh
npm run install:ci
npm run build
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_booking.sql
npm run dev -- --port 5189
~~~

Apply the SQL once per local database. Hosted deployments use the Sites D1 migration. The local database is separate from the deployed one. Run node tests/reservations.mjs against the local server to exercise concurrent booking. This reserves two seats in the local database.

The interface lives in app/page.tsx and app/globals.css. Fixture labels, pricing, geography and tier mapping are in lib/model.ts. The GET and POST handler in app/api/reservations validates allocations server-side and inserts the entire group in a single database statement. Hosted tickets follow the authenticated visitor ID. Local guests use a random per-browser key. The wallet reloads tickets on each visit. A QR contains a demo reference, not a secure admission credential.

Public WebP and H.264 files are original Cycles shots. The companion production folder includes scripts/site_media.py and scripts/site_model.py for exporting them and the instanced Blender geometry. The seat preview is interactive Three.js with simplified distant chairs. Devices without WebGL2 use a CPU depth buffer to project the same model from the chosen seat. Seat positions are in public/seats.json, with each row represented by row number, chair number, x, y, z, yaw and availability. The server verifies choices against lib/inventory.json.

Morocco plays Brazil, France, Spain, Argentina and Japan in that order. The carousel, wallet and tickets share the same fixture list. Bookings store the fixture index, so renaming a fixture changes its label on existing demo tickets. Keep the order aligned with the stadium designs. National flags are local PNGs in `public/flags/` from [Flagpedia via FlagCDN](https://flagpedia.net/download/api) at 160 pixels wide. The previous club crest assets came from [ESPN](https://www.espn.com/). Confirm usage rights and connect authorized live inventory and payment processing before a commercial launch.

## Exploring the five stadiums

Switch match cards to change the architecture, surroundings and seating pattern. In **Get tickets**, choose **Exterior** to see the facade and roof. Drag or use the arrow keys on the stadium to orbit, and zoom to see the paths, planting and streets. **Seats**, Back or Escape returns to the seating view. The roof lifts out of the selection view to leave the seats visible.

The palettes in `lib/venues.json` follow the fixture order in `lib/model.ts`. Each ID has a Cycles preview and three compressed meshes in `public/venues/` for the shell, district and roof. The companion `scripts/venues.py` generates these assets and the editable Blender scenes. Keep the seat patterns in that script and `lib/venues.ts` in sync. Two fixtures are listed at Allianz Arena, so each match has its own interpretation of the venue.

Run `node_modules/.bin/jiti tests/venues.ts` to check mesh and preview uniqueness, seating patterns and the visibility of representative back-row chairs on desktop and mobile.

## Choosing a section and seat

Get tickets opens the full 3D stadium. Hover over a section to see its outline, price and availability. Click or tap it to move into the section. Neighboring seats dim. Hover on a chair to check its row and seat number, then click to enter its POV. A taken seat still has a preview, with booking disabled.

Drag to orbit, scroll or pinch to zoom, and drag to pan when zoomed in. Back from a POV returns to the selected section. Back again returns to the overview. Reset restores the whole stadium. Keyboard users can focus the stadium, use the arrows to highlight a section, press Enter and repeat for a seat. Escape goes back. Reduced motion and CPU rendering use an immediate camera change.

The open bowl in public/open.bin comes from the companion Blender stadium. The scene uses instancing, detailed shells up close and a reduced chair mesh at distance. lib/sections.ts traces the 88 sections along the actual rows and projects the outlines for hover and focus feedback. lib/stadium.ts frames the section in the current aspect ratio and uses perspective ray picking on its chairs with a small tolerance for touch. The POV camera is placed 1.19 m above the selected floor point. Add seat supports nearby seats in the same section. Starting a different section replaces the group on seat selection. Booking only takes place on confirmation.

Run `node_modules/.bin/jiti tests/sections.ts` to check every section and seat projection, camera framing during transitions, and hit testing across desktop and mobile sizes. These checks do not modify reservations.

## Gate-to-seat walkthrough

Select a section and a chair, then press **naviguate** in the seat view. The walkthrough starts at a simulated gate, follows the aisle, turns into the row and highlights the chosen chair in turquoise. It ends in the draggable seat view. You can pause, scrub, resume, skip with Escape or the Skip button, and replay. For a group, the route follows the currently previewed seat. Playback does not hold a seat or change a reservation.

The gate names and entry passages are illustrative. The routes are based on the geometry of this demo model and are unsuitable for live stadium directions. In lib/walk.ts the aisle calculation uses the tier heights, straight stand widths, split corner arcs and lower-tier tunnel gaps from the Blender scripts. The ending camera uses the same seat coordinates and eye height as the regular POV. lib/entrance.ts builds the portal and signs, using Three.js Helvetiker with its license in public/helvetiker-license.txt. lib/view.ts handles playback and instanced geometry.

Run `node_modules/.bin/jiti tests/walk.ts` to verify start and finish poses, route phases and motion continuity for all 30,000 seats.
