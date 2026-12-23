# WC 2030 MOROCCO

## Spring Boot edition

From the project root run `bash backend/start.sh` to build the 3D frontend and serve it with Spring Boot on [127.0.0.1:8080](http://127.0.0.1:8080). See [the backend guide](../backend/README.md) for PostgreSQL, account activation, staff roles and deployment. This edition loads the match catalog, stadium assignments, prices, availability and account tickets from the Java service. Times display in the visitor's time zone.

The standalone Java build uses `spring/main.tsx` and the same React components as Sites. For the Sites deployment, configure the Worker binding `TIFO_API` with the HTTPS origin of the Java service when ready to switch inventory. The gateway in `app/api/tifo/[...path]/route.ts` forwards only the application cookies and the CSRF token. Use the frontend origin as the backend's `APP_ORIGIN` for email links and checkout returns. Without the binding, the hosted demo uses the original D1 flow below. A configured service outage does not switch users back to D1.

See [Match day](../backend/README.md#match-day) for ticket transfers, the scanner, notifications and admin reports. Direct Spring connections use WebSockets with polling as a fallback. The Sites HTTP gateway can use polling when connected to Spring. Keep the old API names and device key when upgrading to retain existing sessions and demo wallets.

## Moroccan stadium guides

With Spring running, open [Stadiums](http://localhost:8080/stadiums). The [venue guide](../README.md#moroccan-stadiums) lists all six URLs and the model generation commands. The catalog links into the chosen fixture using its database ID. Each layout is fetched on demand and passed to both the section picker and seat viewer.

Run `node_modules/.bin/jiti tests/morocco.ts` from this directory to verify all six layouts, 24 distinct geometry assets, seat picking on three screen sizes, gate routes and price zones.

### VIP seat selection

Use the gold **VIP lounge** button on the [Hassan II map](http://127.0.0.1:8080/?fixture=5). See the [room controls and booking steps](../README.md#vip-lounge). `lib/vip.ts` maps the two rows onto zone 3 seat IDs. `lib/hospitality.ts` builds the room. `lib/lounge-camera.ts` and `lib/vip-route.ts` project the selectable chairs, align the stadium view and implement both gate routes. `app/vip-lounge.tsx` passes the choice into the existing reservation flow.

From this directory run `node_modules/.bin/jiti tests/vip.ts` for all six layouts, including seat identity, sales, wheelchair spaces, camera targets and route continuity. Run `npm test -- booking.spec.mjs -g "VIP lounge"` in `qa/` with the disposable QA server running. This creates a test account and a simulated purchase. Keep it separate from the regular database.

## Standalone Sites demo

The guest demo uses the six Moroccan fixtures with a separate D1 inventory. Dates, prices and allocations are simulated. No payments or official entry credentials are issued.

Use Node 22.13+ and run from this directory.

~~~sh
npm run install:ci
npm run build
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_booking.sql
npm run dev -- --port 5189
~~~

Apply the SQL once per local database. Hosted deployments use the Sites D1 migration. The local database is separate from the deployed one. Run node tests/reservations.mjs against the local server to exercise concurrent booking. This reserves two seats in the local database.

The interface lives in app/page.tsx and app/globals.css. Fixture labels, pricing, geography and tier mapping are in lib/model.ts. The GET and POST handler in app/api/reservations validates allocations server-side and inserts the entire group in a single database statement. Hosted tickets follow the authenticated visitor ID. Local guests use a random per-browser key. The wallet reloads tickets on each visit. A QR contains a demo reference, not a secure admission credential.

The 3D seat preview uses Three.js with simplified distant chairs. The guest server verifies seat choices against `lib/venue-inventory.json`.

The six sample fixtures pair Morocco with Portugal, Senegal, Egypt, Germany, Ghana and Tunisia. Preserve fixture IDs 5 through 10 when editing the catalog. National flags are local PNGs in `public/flags/` from [Flagpedia via FlagCDN](https://flagpedia.net/download/api).

## Exploring the six Moroccan stadiums

Switch match cards to change the architecture, surroundings and seating pattern. In **Get tickets**, choose **Exterior** to see the facade and roof. Drag or use the arrow keys on the stadium to orbit, and zoom to see the paths, planting and streets. **Seats**, Back or Escape returns to the seating view. The roof lifts out of the selection view to leave the seats visible.

Each stadium in `lib/morocco.json` has a preview, a seat layout and four compressed meshes under `public/venues/` for its bowl, shell, district and roof. See the [generation instructions](../README.md#moroccan-stadiums) to regenerate assets and editable Blender scenes.

For the archived designs, run `node_modules/.bin/jiti tests/venues.ts` to check mesh and preview uniqueness, seating patterns and the visibility of representative back-row chairs on desktop and mobile.

## Animated stadium boards

The [LED boards](lib/boards.ts) wrap around the pitch and follow the front of each upper tier. The seating map, seat views, comparisons and walkthroughs share the two images in `public/boards/`. The demo artwork uses a horizontal arrangement of the DANIOX icon and lettering. Adjust the source rectangles in `artwork()` if a replacement image has a different layout.

The images repeat every 6.8 seconds. The renderer reuses the scene depth when the camera is still and pauses scrolling for hidden tabs or reduced motion. The software renderer caches the visible screen pixels between camera changes.

## Choosing a section and seat

Get tickets opens the full 3D stadium. Hover over a section to see its outline, price and availability. Click or tap it to move into the section. Neighboring seats dim. Hover on a chair to check its row and seat number, then click to enter its POV. A taken seat still has a preview, with booking disabled.

Drag to orbit, scroll or pinch to zoom, and drag to pan when zoomed in. Back from a POV returns to the selected section. Back again returns to the overview. Reset restores the whole stadium. Keyboard users can focus the stadium, use the arrows to highlight a section, press Enter and repeat for a seat. Escape goes back. Reduced motion and CPU rendering use an immediate camera change.

The scene uses instancing and detailed shells up close. Each stadium has its own section boundaries. The camera uses the selected seat coordinates. **Add seat** supports nearby seats in the same section. Starting a different section replaces the group on seat selection. Booking only takes place on confirmation.

For the archived layout, run `node_modules/.bin/jiti tests/sections.ts` to check every section and seat projection, camera framing during transitions, and hit testing across desktop and mobile sizes. These checks do not modify reservations.

## Seat recommendations

The [finder](lib/finder.ts) uses the active fixture's price, loaded section coordinates, administrative availability rules and sold or held seats. Each suggestion occupies a contiguous run in the same section and row. For each section the finder keeps one candidate and ranks up to six sections. The view score favours seats near halfway with an elevation angle near 14 degrees. It estimates the view from geometry without simulating crowds or sightline obstructions.

The model generator supplies the lower gallery row on each profile. Seat 1 in that row becomes a wheelchair bay in the browser. Seats 2 through 7 use the level approach too. Identifiers and total capacity are preserved. The Blender sources retain their original chair instances. Run `node_modules/.bin/jiti tests/finder.ts` from this directory to check group sizes, availability, accessibility, budget and distance across all stadiums.

## Gate-to-seat walkthrough

Select a section and a chair, then press **naviguate** in the seat view. The walkthrough starts at a simulated gate, follows the aisle, turns into the row and highlights the chosen chair in turquoise. It ends in the draggable seat view. You can pause, scrub, resume, skip with Escape or the Skip button, and replay. For a group, the route follows the currently previewed seat. Playback does not hold a seat or change a reservation.

The gate names and entry passages are illustrative. The routes are based on the geometry of this demo model and are unsuitable for live stadium directions. In lib/walk.ts the aisle calculation uses the tier heights, straight stand widths, split corner arcs and lower-tier tunnel gaps from the Blender scripts. The ending camera uses the same seat coordinates and eye height as the regular POV. lib/entrance.ts builds the portal and signs, using Three.js Helvetiker with its license in public/helvetiker-license.txt. lib/view.ts handles playback and instanced geometry.

For the archived layout, run `node_modules/.bin/jiti tests/walk.ts` to verify start and finish poses, route phases and motion continuity for all 30,000 seats.
