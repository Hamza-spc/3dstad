# Tifo ticket office

The Spring Boot application serves the 3D React site and JSON API together. PostgreSQL holds accounts, sessions, the stadium catalog, inventory, reservations, support threads, audit history and email delivery jobs. Flyway installs the schema. The shared seating layout comes from `website/public/seats.json`.

## Start on the Mac

Use Java 21, Maven, Node 22.13 or newer, npm, OpenSSL and PostgreSQL 14 or newer. Put `initdb`, `pg_ctl`, `psql` and `createdb` on the shell path. Run from the repository root.

```sh
bash backend/start.sh
```

Open [Tifo](http://127.0.0.1:8080). The script creates a private local database under `backend/.data/pg` on 127.0.0.1 port 55432, installs missing web dependencies, builds the UI and launches the JAR. Use the same address when returning from an email link. The script saves generated local credentials in `backend/.data/local.env`. Keep this directory private. Restart with the same command. Ctrl+C stops Java. To stop the local database separately, run `pg_ctl -D backend/.data/pg stop`.

### Try the three roles

1. Choose **Sign in → Create account**. Use a password with at least 12 characters. Open the newest text file for that email address in `backend/.data/mail/` and follow the verification link. Choose **Verify email**. The local mail folder also receives reset links, booking receipts and support updates.
2. Select a match, section and chair. Review the view or play **naviguate**. Add another seat in the same section and choose **Book**. The server holds the group for up to five minutes in demo mode. Confirm or release it. **My tickets** lets you resume a hold or reopen a confirmed booking.
3. Use **My tickets → Contact support → New request**. Link a booking and specify the row and seat to cancel.
4. In a separate browser profile, sign in with the generated `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `backend/.data/local.env`. Open **Tifo Admin → Admin dashboard**. To set up support, register and verify a second account, select **Users**, set its role to **SUPPORT**, then save. The staff member signs in again after a role change.
5. Open **Support inbox** as the agent, read the conversation, reply, and choose a status. For a linked booking, confirm the exact ticket and record a cancellation reason. Remaining seats stay in the wallet. Messages refresh every ten seconds. A customer reply reopens a resolved case.
6. Administrators can edit or add stadiums and matches, assign one of five 3D designs, change base prices, manage sales windows, switch a section or seat on or off, disable accounts and inspect reports and the audit trail. The admin editor uses local time, and PostgreSQL stores instants. Seat premiums follow the original tier schedule. Closing inventory controls new sales. Cancel existing tickets individually through the ticket desk.

## Verification

After a local build, run `bash backend/verify.sh`. It creates a disposable database, starts the packaged service on port 18080, exercises the API, then stops that instance and drops only that temporary database. The script exercises verification, invalid links, password recovery, session revocation, access restrictions, venue and fixture edits, closing sales, hold expiry, simultaneous buyers, booking privacy, support replies, partial cancellation and sales reports. Test email previews and logs are under `backend/.data/qa.*`.

## Deployment

The repository root Dockerfile builds the frontend and the Java 21 JAR. For a Java host without Docker, run `node scripts/spring-build.mjs` from website after installing dependencies, then `mvn package` in backend and run `java -jar target/tifo-1.0.0.jar`. The executable JAR includes the assets. For Render use a Docker web service at the repository root, a persistent PostgreSQL instance, and the health path `/api/tifo/catalog`. The Docker image binds to 0.0.0.0 and uses the provider's PORT. The local bootstrap script is for the Mac only.

| Environment setting | Purpose |
| --- | --- |
| JDBC_URL, DB_USER, DB_PASSWORD | PostgreSQL JDBC connection, username and password. Use the provider's TLS settings. |
| APP_ORIGIN | Exact HTTPS frontend origin, without a trailing slash. Used for mail links, secure cookies and Stripe returns. |
| ADMIN_EMAIL, ADMIN_PASSWORD | Bootstrap a verified admin only if no administrator exists. Use unique credentials and remove both settings after provisioning. |
| SMTP_HOST, SMTP_PORT, SMTP_USERNAME, SMTP_PASSWORD, MAIL_FROM | SMTP submission with STARTTLS. Default port 587. Local loopback previews write mail to disk if SMTP_HOST is empty. |
| STRIPE_TEST_KEY | Optional Stripe sandbox secret. Only sk_test_ credentials are accepted. Omit to use simulated confirmations. |
| PORT, BIND_ADDRESS | Defaults to 8080 and loopback when running the JAR directly. |

Use the host's secret settings. Do not put secrets in the frontend, image, or Git. The existing private Sites frontend can also relay to this API through the server binding `TIFO_API`. See [website setup](../website/README.md). Use one canonical frontend origin per deployment.

Authentication uses Spring Security, BCrypt, a seven-day random HttpOnly session cookie, and a CSRF token returned by GET `/api/tifo/session`. POST requests include the X-XSRF-TOKEN header. Password recovery links are single use and expire after 30 minutes. Public browsing includes price and availability. The server checks ownership, roles, verification, the sale window and the quoted total. A partial unique database index prevents simultaneous active tickets for the same seat and fixture.

Payments remain in test mode. With a Stripe test key, Stripe Checkout receives a server-computed total in euro cents and a 32-minute expiration. The API looks up the Checkout Session on return and polls pending sessions in the background. It checks payment state, booking reference, currency and total before issuing tickets. Cancelling a paid seat requests a partial refund using a stable idempotency key. Pending refunds are polled and the ticket desk shows the status. No live card payments or stadium admission credentials are issued. Monitor delayed mail, failed refunds and reconciliation logs before any real launch. This build has not been load tested.

## Moving earlier D1 demo bookings

The existing D1 ledger has guest keys or platform identities, with no verified link to new accounts. Keep D1 available until the mapping is reviewed. Pause old writes for the final export, back up both databases and try the import in a staging copy. Export D1 rows to `backend/.data/reservations.csv` with header and columns in order `fixture,block,seat,owner,booking,amount,created`. Supply a verified owner mapping in `backend/.data/owners.csv` with columns `legacy_owner,verified_email`. Treat both files as sensitive. From backend, run `psql -X -f import-legacy.sql` with standard PGHOST, PGDATABASE, PGUSER and credentials pointing at the intended database. The transaction rejects unmapped owners, duplicates and conflicts. Compare counts and totals before switching traffic. No live import has been performed.
