# Tifo ticket office

The Spring Boot application serves the 3D React site and JSON API together. PostgreSQL holds accounts, sessions, the stadium catalog, inventory, reservations, support threads, audit history and email delivery jobs. Flyway installs the schema. The shared seating layout comes from `website/public/seats.json`.

## Start on the Mac

Use Java 21, Maven, Node 22.13 or newer, npm, OpenSSL and PostgreSQL 14 or newer. Put `initdb`, `pg_ctl`, `psql` and `createdb` on the shell path. Run from the repository root.

```sh
bash backend/start.sh
```

Open [Tifo](http://127.0.0.1:8080). The script creates a private local database under `backend/.data/pg` on 127.0.0.1 port 55432, installs missing web dependencies, builds the UI and launches the JAR. Use the same address when returning from an email link. The script saves generated local credentials in `backend/.data/local.env`. Keep this directory private. Restart with the same command. Ctrl+C stops Java. To stop the local database separately, run `pg_ctl -D backend/.data/pg stop`.

### Google sign-in

1. In the [Google Auth Platform](https://console.cloud.google.com/auth/clients), choose your project and finish the app branding and audience setup. Choose **External** to support personal accounts. If testing access is restricted, add the appropriate test users.
2. Create an OAuth client of type **Web application**. Register `http://localhost`, `http://localhost:8080` and `http://127.0.0.1:8080` as authorized JavaScript origins. Register the exact HTTPS website origin when hosting. This flow uses the [Google Identity Services popup](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid) with a JavaScript callback. Leave redirect URIs blank.
3. Add `export GOOGLE_CLIENT_ID='your-web-client-id.apps.googleusercontent.com'` with the actual public client ID to the ignored `backend/.data/local.env` after the initial local setup. Restart the server with `bash backend/start.sh`. Keep the client secret out of this app. When the ID is absent, Tifo skips the Google SDK and keeps the email forms available.
4. Open **Sign in → Continue with Google**. A new Gmail or Google Workspace user gets a verified customer account. Returning users see the same wallet. For an existing Tifo email or a Google account using another email provider, sign in with a verified Tifo account first. Open the profile, select **Continue with Google** and choose the matching email. Sign out and sign back in with Google to confirm the wallet is unchanged. Use **Forgot password** to set a password for a Google-only account.

The server [verifies the Google ID token](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token) against Google's signing keys, the configured client ID, issuer, time bounds and a one-use browser challenge. The database links the stable Google subject to the existing user ID. Tifo never saves Google tokens or requests Gmail or Drive permissions. Staff roles stay in the Tifo database.

### Try the three roles

1. Choose **Sign in → Create account**. Use a password with at least 12 characters. Open the newest text file for that email address in `backend/.data/mail/` and follow the verification link. Choose **Verify email**. The local mail folder also receives reset links, booking receipts and support updates.
2. Select a match, section and chair. Review the view or play **naviguate**. Add another seat in the same section and choose **Book**. The server holds the group for up to five minutes in demo mode. Confirm or release it. **My tickets** lets you resume a hold or reopen a confirmed booking.
3. Use **My tickets → Contact support → New request**. Link a booking and specify the row and seat to cancel.
4. In a separate browser profile, sign in with the generated `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `backend/.data/local.env`. Open **Tifo Admin → Admin dashboard**. To set up support, register and verify a second account, select **Users**, set its role to **SUPPORT**, then save. The staff member signs in again after a role change.
5. Open **Support inbox** as the agent, read the conversation, reply, and choose a status. For a linked booking, confirm the exact ticket and record a cancellation reason. Remaining seats stay in the wallet. Messages refresh every ten seconds. A customer reply reopens a resolved case.
6. Administrators can edit or add stadiums and matches, assign one of five 3D designs, change base prices, manage sales windows, switch a section or seat on or off, disable accounts and inspect reports and the audit trail. The admin editor uses local time, and PostgreSQL stores instants. Seat premiums follow the original tier schedule. Closing inventory controls new sales. Cancel existing tickets individually through the ticket desk.

## Verification

After a local build, run `bash backend/verify.sh`. It creates a disposable database, runs Google login and linking tests using ephemeral RSA keys, starts the packaged service on port 18080, exercises the API, then stops that instance and drops only that temporary database. The script exercises verification, invalid links, password recovery, session revocation, access restrictions, venue and fixture edits, closing sales, hold expiry, simultaneous buyers, booking privacy, support replies, partial cancellation and sales reports. Test email previews and logs are under `backend/.data/qa.*`. A live popup test requires a registered web client and access to a Google account.

## Deployment

The repository root Dockerfile builds the frontend and the Java 21 JAR. For a Java host without Docker, run `node scripts/spring-build.mjs` from website after installing dependencies, then `mvn package` in backend and run `java -jar target/tifo-1.0.0.jar`. The executable JAR includes the assets. For Render use a Docker web service at the repository root, a persistent PostgreSQL instance, and the health path `/api/tifo/catalog`. The Docker image binds to 0.0.0.0 and uses the provider's PORT. The local bootstrap script is for the Mac only.

| Environment setting | Purpose |
| --- | --- |
| JDBC_URL, DB_USER, DB_PASSWORD | PostgreSQL JDBC connection, username and password. Use the provider's TLS settings. |
| APP_ORIGIN | Exact HTTPS frontend origin, without a trailing slash. Used for mail links, secure cookies and Stripe returns. |
| GOOGLE_CLIENT_ID | Optional public OAuth web client ID for the website origin. Enables Google sign-in and account linking on the Spring edition. |
| ADMIN_EMAIL, ADMIN_PASSWORD | Bootstrap a verified admin only if no administrator exists. Use unique credentials and remove both settings after provisioning. |
| SMTP_HOST, SMTP_PORT, SMTP_USERNAME, SMTP_PASSWORD, MAIL_FROM | SMTP submission with STARTTLS. Default port 587. Local loopback previews write mail to disk if SMTP_HOST is empty. |
| STRIPE_TEST_KEY | Optional Stripe sandbox secret. Only sk_test_ credentials are accepted. Omit to use simulated confirmations. |
| PORT, BIND_ADDRESS | Defaults to 8080 and loopback when running the JAR directly. |

Use the host's secret settings. Do not put secrets in the frontend, image, or Git. The existing private Sites frontend can also relay to this API through the server binding `TIFO_API`. See [website setup](../website/README.md). Use one canonical frontend origin per deployment.

Authentication uses Spring Security, BCrypt, a seven-day random HttpOnly session cookie, and a CSRF token returned by GET `/api/tifo/session`. POST requests include the X-XSRF-TOKEN header. Password recovery links are single use and expire after 30 minutes. Public browsing includes price and availability. The server checks ownership, roles, verification, the sale window and the quoted total. A partial unique database index prevents simultaneous active tickets for the same seat and fixture.

Payments remain in test mode. With a Stripe test key, Stripe Checkout receives a server-computed total in euro cents and a 32-minute expiration. The API looks up the Checkout Session on return and polls pending sessions in the background. It checks payment state, booking reference, currency and total before issuing tickets. Cancelling a paid seat requests a partial refund using a stable idempotency key. Pending refunds are polled and the ticket desk shows the status. No live card payments or stadium admission credentials are issued. Monitor delayed mail, failed refunds and reconciliation logs before any real launch. This build has not been load tested.

## Moving earlier D1 demo bookings

The existing D1 ledger has guest keys or platform identities, with no verified link to new accounts. Keep D1 available until the mapping is reviewed. Pause old writes for the final export, back up both databases and try the import in a staging copy. Export D1 rows to `backend/.data/reservations.csv` with header and columns in order `fixture,block,seat,owner,booking,amount,created`. Supply a verified owner mapping in `backend/.data/owners.csv` with columns `legacy_owner,verified_email`. Treat both files as sensitive. From backend, run `psql -X -f import-legacy.sql` with standard PGHOST, PGDATABASE, PGUSER and credentials pointing at the intended database. The transaction rejects unmapped owners, duplicates and conflicts. Compare counts and totals before switching traffic. No live import has been performed.
