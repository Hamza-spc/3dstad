# Stadium realism pass

Paste this into a fresh Codex session on this Mac:

> Open ~/Desktop/3dstad at the root, read AGENTS.md, REALISM_HANDOFF.md and the end of PROGRESS.md. Check git status including untracked files. Continue the stadium realism work from the last verified step below. Preserve all changes and fixed tags. State 8 was approved for publication. Keep further changes local until requested. Implement and inspect real browser views, then update the handoff. Avoid restarting completed work.

## Purpose and constraints

Give the six interactive stadiums realistic real-time sports graphics. The reference screenshot shows a rectangular grass slab penetrating the rounded perimeter, weak field lines, and toy-like seating, advertising and architecture. Improve the actual browser scenes, including close seat views, map and walks. Preserve empty stands and field, 3D seat picking, premium rooms, simulated bookings, live inventory, existing seat IDs and routes, languages, accessibility, day/night and mobile. No crowd or players. Keep existing free hosting compatible. No external services, synthetic stadium backgrounds, credentials, live purchases or deployment. The reference movies are local and private.

## Checkpoint

The root annotated state-7 points to 34295da0f9f7a1293650915ec2a1ad6cdf3ebfe3 and website tree 235df20edf42279f25d33aa4da884cda8ba047b3. The nested website Git HEAD is older. All its working files were checked against the root before tagging. Use root Git. Never reset to the nested HEAD. Follow AGENTS.md for rollbacks only when requested. Tags and uncommitted work live on this Mac, not in the chat account.

## Resume

- First inspect the latest notes below. The six designs have IDs 5–10 in scripts/morocco.py. The generator supplies compact meshes shared with Blender and Three.js. The web app renders them in website/lib/stadium.ts and view.ts. The shared surface shader is in surfaces.ts. Check boards.ts and terraces.ts for additional geometry.
- Work locally. Start via ./run.sh or reuse an existing local Spring server. Build inside website with node scripts/spring-build.mjs. A running server can use backend/target/ui via Spring static-locations. Use http://127.0.0.1:8080/?fixture=5 for Hassan II and fixture=8 for Tangier. Verify the other designs too. Avoid external mail or production data.
- Check website with node_modules/.bin/tsc --noEmit, node_modules/.bin/jiti tests/NAME.ts for sections, walk, morocco, venues, assets, finder and vip, then npm run build. Verify camera and map images in actual Chrome, including small screens. Keep generated QA materials away from secrets.
- The first interactive realism pass is saved as state-8. Follow the verification and next steps below.

### Field and perimeter

Rebuilt all six bowls and checked Chrome captures in .cache/realism (ref for baseline, turf for first iteration). The first tier now clears the nearest pitch corner by 5.44 m in Hassan II, 5.17 m in Rabat and 5.79 m in Tangier. Fès originally failed the new two-metre grass margin check. Corrected the lane boundary and reran the generator successfully. The original capacity allocation and price zones are retained. The field shader now draws the paint with antialiasing, mowing patterns and wear. The 3D model has perimeter-shaped turf, steel LED board mounts, new goal frames and markings. The chair and gallery pass and matching Blender exports are complete.

### Geometry and shading

The curved injection-moulded shell is shared by all new venues through the existing tangier-chair.bin URL. The 3D picking layer retains the original section IDs and prices. Tangier lettering stays intact. Other venues use identical deterministic upholstery rules in Blender and the web client. Gate walks and price filters still use the generated seat coordinates. The new portal and gallery bays, lamp strips, roof reinforcement, entrance gates and planting are in scripts/morocco.py. The web shaders handle near-chair details and pitch paint. District lights and ground shadows are generated once from the nearby building and light geometry. Avoid radial material switches across the venue, which previously split the roof in two visibly different lighting regimes.

The initial Blender export exposed a shadowed vector variable in the seat mask. Corrected it and checked all 377,957 regular chair transforms across six files. The second pass refined foliage, sky and facades. Adjusted the clipping distance, horizon and tree shading after inspecting Hassan II. The final Blender verification passed for all six scenes. VIP inventory remains independent. All 140 VIP boxes with 1,540 reservable places passed tests including 48 wheelchair spaces.

### Current status and reproducible checks

State 8 is the approved realism release. The interactive experience uses the existing Three.js renderer and shared procedural geometry. Blender provides the editable models and Cycles renders. No Unreal Engine project or streaming server was added. No new purchases, dependencies, database migrations or deployment. Check live release status independently on Pages and Northflank.

- Inspect renders/realism/index.html offline. The slider compares actual Chrome captures from State 7 and the new working tree. See renders/realism/hassan-mobile.jpg and hassan-exterior.jpg too. The six updated Blender scenes live in assets/venues. The matching 1600 × 900 PNGs are in renders/venues. The matching WebP assets are in website/public/venues.
- Use the root repository. Run git log -1 and git status. Check port 8080 before starting the app again. This session used 127.0.0.1 on port 8080 with local PostgreSQL on port 55432, static files from backend/target/ui and outbound mail disabled. For ordinary local use the existing ./run.sh launcher is unchanged. Never point QA or new previews at production.
- Regenerate geometry only when needed with python3 scripts/morocco.py. If changing a venue, also regenerate its editable model and images. For example run VENUES=hassan-ii SPP=8 blender -b --factory-startup --python-exit-code 1 -P scripts/morocco_blender.py. Omit VENUES to export all six. Use blender -b --factory-startup --python-exit-code 1 -P scripts/check_morocco.py to verify instance transforms. The original Mac has cwebp and Metal. Run one Blender job at a time on 8 GB RAM.
- Rebuild the Spring UI after changing assets with (cd website && node scripts/spring-build.mjs). Use node qa/venue-previews.mjs 5 8 to inspect changed viewpoints on loopback. Omit IDs for all six. Use MOBILE=1 LIGHT=sunset node qa/venue-previews.mjs 5 to inspect mobile. Output goes to .cache/realism. This script never books. It blocks requests to other origins.
- Local verification logs are in .cache/realism, which is ignored by Git. See final-check.log, tests.log, full.log, final-perf.log, release-check.log and final-qa.log. The isolated API tests and all nine Playwright scenarios passed during this pass. After final visual adjustments, checked the production build, TypeScript, the Moroccan venue and asset tests, actual Chrome captures, asset budgets and Blender transforms again. IDs, gates, per-row quantities and pricing stayed identical across 608 sections compared to State 7. The updated lower tiers change the physical camera coordinates of affected seats. The closest corner clears the LED faces by approximately 4.2 m in Rabat.

### Next work

1. Review the comparison and local website with the owner. The next logical visual upgrade is high-resolution, licensed material references for concrete, seat plastic and facade elements, better nearby vegetation and more varied street architecture. Preserve empty venues. These models remain illustrative. Shadows are approximate and the far chairs and buildings use simplified geometry.
2. Test on actual iPhone Safari and a midrange Android device before promising mobile frame rates. Chrome phone emulation ran locally. Measure first-load work separately from transfer size. Keep the existing limits in qa/stadium-performance.mjs. Heavy assets should remain lazy-loaded.
3. If publication is requested, check git status and diff from state-7, follow ops/public/README.md for the separate Pages release and verify Northflank and the public URL. Do not move tags or overwrite the nested website checkout. Do not deploy on account change alone.

### Local hospitality and gate update · 23 December 2026

The three suite variants per stadium use the existing VIP camera and field renderer. See website/lib/vip.ts for mapping, suite-interior.ts for furnishings, suite-walk.ts for controls and collision bounds, and checkpoint.ts for the animated phone and face terminal. The seats reference existing stock. Preserve the regular route and the gate pause as independent paths. Only Simulate check-in passes an atGate callback. README.md has controls and previews. PROGRESS.md records the local V17 migration and isolated verification. No deployment or checkpoint changes.
