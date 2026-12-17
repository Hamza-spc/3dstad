# WC 2030 MOROCCO ticket office

The Spring Boot application serves the 3D React site and JSON API together. PostgreSQL holds accounts, sessions, the stadium catalog, inventory, reservations, support threads, audit history and email delivery jobs. Flyway installs the schema. The shared seating layout comes from `website/public/seats.json`.

## Start on the Mac

Use Java 21, Maven, Node 22.13 or newer, npm, OpenSSL and PostgreSQL 14 or newer. Put `initdb`, `pg_ctl`, `psql` and `createdb` on the shell path. Run from the repository root.

```sh
bash backend/start.sh
```

Open [WC 2030 MOROCCO](http://127.0.0.1:8080). The script creates a private local database under `backend/.data/pg` on 127.0.0.1 port 55432, installs missing web dependencies, builds the UI and launches the JAR. Use the same address when returning from an email link. The script saves generated local credentials in `backend/.data/local.env`. Keep this directory private. Restart with the same command. Ctrl+C stops Java. To stop the local database separately, run `pg_ctl -D backend/.data/pg stop`.

### Local Brevo email

The Mac launcher reads `backend/.data/brevo.properties` when all three identity fields below have values and `SMTP_HOST` is unset. The file stays outside Git. Keep it private with file mode 600. Use the SMTP login from Brevo, a dedicated SMTP key and an address verified for sending. Keep credentials out of chat, logs and shell history.

```properties
spring.mail.username=
spring.mail.password=
tifo.mail-from=
spring.mail.host=smtp-relay.brevo.com
spring.mail.port=2525
```

Restart with `bash backend/start.sh`. The local launcher enables SMTP connection testing and TLS hostname checks when the file is complete. Blank fields keep the default local preview mode. For deployment use the environment settings below.

### Google sign-in

1. In the [Google Auth Platform](https://console.cloud.google.com/auth/clients), choose your project and finish the app branding and audience setup. Choose **External** to support personal accounts. If testing access is restricted, add the appropriate test users.
2. Create an OAuth client of type **Web application**. Register `http://localhost`, `http://localhost:8080` and `http://127.0.0.1:8080` as authorized JavaScript origins. Register the exact HTTPS website origin when hosting. This flow uses the [Google Identity Services popup](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid) with a JavaScript callback. Leave redirect URIs blank.
3. Add `export GOOGLE_CLIENT_ID='your-web-client-id.apps.googleusercontent.com'` with the actual public client ID to the ignored `backend/.data/local.env` after the initial local setup. Restart the server with `bash backend/start.sh`. Keep the client secret out of this app. When the ID is absent, WC 2030 MOROCCO skips the Google SDK and keeps the email forms available.
4. Open **Sign in → Continue with Google**. A new Gmail or Google Workspace user gets a verified customer account. Returning users see the same wallet. For an existing WC 2030 MOROCCO email or a Google account using another email provider, sign in with a verified WC 2030 MOROCCO account first. Open the profile, select **Continue with Google** and choose the matching email. Sign out and sign back in with Google to confirm the wallet is unchanged. Use **Forgot password** to set a password for a Google-only account.

The server [verifies the Google ID token](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token) against Google's signing keys, the configured client ID, issuer, time bounds and a one-use browser challenge. The database links the stable Google subject to the existing user ID. WC 2030 MOROCCO never saves Google tokens or requests Gmail or Drive permissions. Staff roles stay in the WC 2030 MOROCCO database.

### Try the three roles

1. Choose **Sign in → Create account**. Use a password with at least 12 characters. Open the newest text file for that email address in `backend/.data/mail/` and follow the verification link. Choose **Verify email**. The local mail folder also receives reset links, booking receipts and support updates.
2. Select a match, section and chair. Review the view or play **naviguate**. Add another seat in the same section and choose **Book**. The server holds the group for up to five minutes in demo mode. Confirm or release it. **My tickets** lets you resume a hold or reopen a confirmed booking.
3. Use **My tickets → Contact support → New request**. Link a booking and specify the row and seat to cancel.
4. In a separate browser profile, sign in with the generated `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `backend/.data/local.env`. Open your profile and choose **Admin dashboard**. To set up support, register and verify a second account, select **Users**, set its role to **SUPPORT**, then save. The staff member signs in again after a role change.
5. Open **Support inbox** as the agent, read the conversation, reply, and choose a status. For a linked booking, confirm the exact ticket and record a cancellation reason. Remaining seats stay in the wallet. Messages refresh every ten seconds. A customer reply reopens a resolved case.
6. Administrators can edit or add stadiums and matches, assign one of five 3D designs, change base prices, manage sales windows, switch a section or seat on or off, disable accounts and inspect reports and the audit trail. The admin editor uses local time, and PostgreSQL stores instants. Seat premiums follow the original tier schedule. Closing inventory controls new sales. Cancel existing tickets individually through the ticket desk.

## Match day

Use the Spring edition for these checks. The private guest demo uses its own booking ledger. The website keeps the selected language on the device. Choose EN, FR or عربي in the header. Arabic switches the document to right-to-left. Names, support messages, raw audit details and transactional email content retain their original language.

- **Live seats.** Open the same section in two browser profiles. Hold a seat in one. The other shows the occupied chair and updated section count. Releasing it restores availability. The Spring WebSocket at `/api/tifo/live` sends refresh signals after database commits. The browser reloads authorized data over HTTP. A disconnected Spring client polls stock every five seconds and reconnects automatically. The original demo polls every fifteen seconds. This WebSocket implementation serves one Spring process. Multiple replicas would need a shared event channel.
- **My tickets.** Select a booking, then select an individual seat to display or print its code. Each QR belongs to a single seat. Protect screenshots and printed copies as you would the ticket. The scanner accepts only codes issued by the Spring demo. These tickets do not grant real stadium entry.
- **Transfers.** Choose **Transfer ticket** for one unused seat before kickoff and enter another verified account’s email. The recipient opens the bell or **My tickets → Ticket transfers** and accepts or declines. The sender can cancel a pending request. Entry is suspended until a decision. Acceptance rotates the code and keeps the other seats with their current holders. Refunds go to the original buyer. Pending invitations expire at kickoff.
- **Notifications.** The bell shows booking, support, entry and transfer updates. Select a notice to open its destination or mark the entire list read. Only the signed-in recipient can retrieve the notices.
- **Gate scanner.** In an admin or support account, open the profile and choose **Gate scanner**. Choose the match and scan with a camera on localhost or HTTPS. Alternatively, upload an image containing one QR or paste the code printed beside the QR. Verify the section, row and seat before selecting **Confirm entry**. A preview leaves the ticket valid. Admission is final in this demo and prevents duplicates, transfers and cancellation. For demonstrations, scanning is allowed before kickoff through three hours after the scheduled start. Camera images are decoded on the device.
- **Admin dashboard.** Overview includes match filters, ticket sales, capacity, active holds, attendance, delayed email, open cases and pending transfers. The overview refreshes every fifteen seconds. Use **Export CSV** for the filtered numeric results. Financial figures are in EUR. Capacity counts seats currently enabled for sale before subtracting holds or purchases. The Operations card covers all fixtures.

The service retains the original internal package name, URL paths, session cookie names and database identifiers for backward compatibility. Branding in the Google consent dialog is managed separately in the Google Cloud project.

## Verification

After a local build, run `bash backend/verify.sh`. It creates a disposable database, runs Google login and linking tests using ephemeral RSA keys, starts the packaged service on port 18080, exercises the API, then stops that instance and drops only that temporary database. The script exercises verification, invalid links, password recovery, session revocation, access restrictions, venue and fixture edits, closing sales, hold expiry, simultaneous buyers, booking privacy, support replies, partial cancellation, sales reports, WebSocket stock and private event routing, per-seat transfer decisions, QR rotation, concurrency at the gate and notification privacy. Test email previews and logs are under `backend/.data/qa.*`. A live popup test requires a registered web client and access to a Google account.

## Administration pages

Sign in as an administrator and open **Your account → Admin dashboard**, or open [the overview](http://localhost:8080/admin). Each tool has a separate address. Use the sidebar on desktop or the page selector on mobile. If you open a bookmark while signed out, sign in on that page to continue.

| Tool | Path |
| --- | --- |
| Overview and reports | `/admin` |
| Matches | `/admin/matches` |
| Stadiums | `/admin/stadiums` |
| Seat availability | `/admin/seats` |
| Users and roles | `/admin/users` |
| Audit log | `/admin/audit` |
| Bookings | `/admin/bookings` |
| Support inbox | `/admin/support` |
| Gate scanner | `/admin/scanner` |

Support staff can access their inbox, booking desk and scanner from their account on the main site.

## Deployment

The repository root Dockerfile builds the frontend and the Java 21 JAR. For a Java host without Docker, run `node scripts/spring-build.mjs` from website after installing dependencies, then `mvn package` in backend and run `java -jar target/tifo-1.0.0.jar`. The executable JAR includes the assets. For Render use a Docker web service at the repository root, a persistent PostgreSQL instance, and the health path `/api/tifo/catalog`. The Docker image binds to 0.0.0.0 and uses the provider's PORT. The local bootstrap script is for the Mac only.

| Environment setting | Purpose |
| --- | --- |
| JDBC_URL, DB_USER, DB_PASSWORD | PostgreSQL JDBC connection, username and password. Use the provider's TLS settings. |
| APP_ORIGIN | Exact HTTPS frontend origin, without a trailing slash. Used for mail links, secure cookies and Stripe returns. Defaults to Render's RENDER_EXTERNAL_URL when present. Set explicitly for a custom domain. |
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
