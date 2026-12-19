# Public demo

[WC 2030 Morocco](https://wc2030-morocco.pages.dev) uses Cloudflare Pages for static assets and the API proxy. Northflank runs the Spring Boot service `wc2030-api` and its linked PostgreSQL addon `wc2030-db`. Payments are simulated. When the API is unavailable the gateway offers a read-only schedule snapshot and rejects writes.

## Releases

GitHub Actions checks and packages changes on main. Northflank separately builds the repository Dockerfile and deploys pushes to main. Check [readiness](https://wc2030-morocco.pages.dev/actuator/health/readiness) and confirm that the public session contains a CSRF token and has no previewOnly flag.

Cloudflare Pages is published separately. After installing website dependencies, run `node scripts/spring-build.mjs` from `website/`. From the repository root, run `./ops/public/pages-build.sh`. It prints the staging directory containing the UI, gateway and public preview data. To publish a reviewed release, replace STAGING_DIRECTORY with that path in the following command.

```sh
website/node_modules/.bin/wrangler pages deploy STAGING_DIRECTORY --project-name wc2030-morocco --branch main --no-bundle
```

The gateway reads API_ORIGIN and GATEWAY_KEY from Pages production settings. Redeploy Pages after changing them. The optional Spring gateway filter activates when TIFO_EDGE_KEY is configured. Spring supplies the Google web client ID through the session endpoint. Set GOOGLE_CLIENT_ID on Northflank to override the hosted demo default. Register the exact public origin in Google Auth Platform.

The hosted Spring profile requires a persistent Northflank runtime secret named `TIFO_FACE_KEY`. Set it once to 32 random bytes encoded as standard Base64 and keep the same value across builds, restarts and replicas. Never commit it. Missing or malformed keys disable scanning. Local development defaults to the private key file. A lost key cannot decrypt prior references. Affected holders can remove their own reference in Profile and scan again. Verified seats retain their transfer locks.

The hosted demo profile replays fictional matchday data once. See [project history](../../PROGRESS.md) for the fixture mapping and totals. Keep local databases, runtime credentials and face data private.

## Retired Mac deployment

The old tunnel scripts `resume.py` and `start-api.sh` are retained for reference. Leave the `retired` marker in the private runtime on the original Mac so recovery cannot redirect the public site to the old database. Use `./run.sh` for local development.
