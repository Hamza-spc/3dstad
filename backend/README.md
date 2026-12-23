# WC 2030 MOROCCO ticket office

The Spring Boot application serves the 3D React site and JSON API together. PostgreSQL holds accounts, sessions, the stadium catalog, inventory, reservations, support threads, audit history and email delivery jobs. Flyway installs the schema. The six Moroccan models use the files at `website/public/venues/*-layout.json` and `website/lib/morocco.json`.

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

### Email verification

The signed-in user enters a six-digit code on the website. Email signup uses the existing account mail configuration. With Brevo enabled, the code goes to the registered email address. With local mail previews, open the matching text file. A code expires after ten minutes or five wrong guesses. **Resend code** replaces it, resets the attempt count and cancels any unsent copy of the previous code. The server allows four resends per account in a ten-minute window.

The browser sends the code as a string to `POST /api/tifo/profile/verify` to preserve leading zeros. Verification and `POST /api/tifo/profile/resend` require the account session and CSRF token. The challenge stores an account-bound BCrypt hash. Successful verification consumes the challenge and unlocks booking without a page reload. Verification links issued before the change remain usable until their original expiry or a resend. Password reset emails keep their single-use links. Google sign-in follows its existing verification rules.

### Try the three roles

1. Choose **Sign in → Create account**. Use a password with at least 12 characters. Signup signs you in and opens **Verify your email**. Enter the six-digit code from your inbox and choose **Verify email**. With SMTP disabled, read the newest message for that address in `backend/.data/mail/`. To finish later, sign in again or choose **Your account → Enter verification code**.
2. Select a match, section and chair. Review the view or play **naviguate**. Add another seat in the same section and choose **Book**. The server holds the group for up to five minutes in demo mode. Choose a simulated payment method or release the seats. **My tickets** lets you resume a hold or reopen a confirmed booking.
3. Use **My tickets → Contact support → New request**. Link a booking and specify the row and seat to cancel.
4. In a separate browser profile, sign in with the generated `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `backend/.data/local.env`. Open your profile and choose **Admin dashboard**. To set up support, register and verify a second account, select **Users**, set its role to **SUPPORT**, then save. The staff member signs in again after a role change.
5. Open **Support inbox** as the agent, read the conversation, reply, and choose a status. For a linked booking, confirm the exact ticket and record a cancellation reason. Remaining seats stay in the wallet. Messages refresh every ten seconds. A customer reply reopens a resolved case.
6. Administrators can edit or add stadiums and matches, assign one of six 3D designs, change base prices, manage sales windows, switch a section or seat on or off, disable accounts and inspect reports and the audit trail. The admin editor uses local time, and PostgreSQL stores instants. Moroccan designs add a section zone premium to the fixture base price. Closing inventory controls new sales. Cancel existing tickets individually through the ticket desk.

## Simulated payments

The Spring edition runs the entire payment simulation on this machine. It needs no processor, API key, card number or PayPal account. Amounts use whole euros like the existing ticket price. These demo tickets have no official affiliation or admission value.

1. Sign in as a verified fan and choose **Get tickets**, a section, an available seat and **Book seat**. Use **Add seat** first to try a partial refund. A hold covers one to six seats until five minutes elapse or sales close, whichever comes first.
2. Select **Visa**, **Mastercard** or **PayPal**. Choose **Decline** in **Test outcome** and press **Simulate payment** to exercise a failure. No ticket is issued. The retry defaults to **Approve** and keeps the original deadline. You can change the method, close and resume from **My tickets**, or release the seats. An expired hold requires a new selection. The server checks the deadline at confirmation and sweeps abandoned holds every ten seconds.
3. After approval, view the ticket and QR. Open **My tickets → Payment history** or **Your account → Payment history**. Expand an entry for its transaction ID, booking ID, match and seats. Approved attempts include a downloadable text receipt. Refund entries show each returned seat and the remaining total. The original buyer keeps the receipt after a ticket transfer. Declines are listed separately.
4. To request a refund, open **My tickets → Contact support** and identify the booking and seats. An admin can open [Payments](http://localhost:8080/admin/payments), search by email, match, booking or receipt ID and expand an approved payment. Select specific eligible tickets for a partial refund or **Select all** for all remaining eligible tickets. Enter a reason, review the amount, then confirm. The staff booking desk also records a refund when it cancels a paid demo ticket. Admission and the match cancellation deadline prevent refunds. Used seats cannot be selected. Refunding a transferred ticket also cancels the holder's pass.
5. Payment and refund confirmations are queued with the booking transaction. The local mail worker writes a mail-app-readable `.eml` and a matching `.txt` preview to `backend/.data/mail/`. They stay local even when SMTP is configured for account or support mail. Keep that folder private.

### API and consistency

- `POST /api/tifo/confirm` expects `booking`, a fresh UUID `requestId`, `method` (VISA, MASTERCARD or PAYPAL), `scenario` (APPROVE or DECLINE) and the displayed `amount`. The server calculates the amount from the locked booking. A decline is a recorded outcome. Use the same ID and payload after an uncertain network result and a new ID for an intentional retry. A hold permits up to 20 attempts.
- `GET /api/tifo/payments` returns the signed-in buyer's history. `GET /api/tifo/admin/payments?q=...` searches global history for administrators. Both accept zero-based `page` and return up to 20 entries with a `more` flag.
- `POST /api/tifo/admin/refunds` expects `booking`, `requestId`, a nonempty list of distinct seat codes in `seats` and a `reason`. The server refunds the original price per cancelled ticket. The order lock and database uniqueness constraints prevent duplicate approvals and double refunds. Replaying the same request returns the same result. Changing its payload returns a conflict. Invalid multi-seat refunds roll back the whole operation. Only admins see the internal reason in payment history.
- Flyway V4 adds a separate ledger. Existing bookings keep their tickets and do not acquire fabricated payment records. Historical external test intents require manual review. The previous optional external test gateway has been removed. The standalone guest site retains its original booking flow.

## Match day

After simulated payment, choose a method on each active ticket. V17 stores `tickets.qr_selected_at` and prevents simultaneous QR and face selection. The holder can call `POST /api/tifo/ticket-face/choose-qr` with `{"ticket":{"booking":"<uuid>","seat":1001},"code":"<pass uuid>"}`. Retrying does not queue another PDF. Send the same body to `/api/tifo/ticket-face/simulate-qr` to rehearse. The row lock serializes selection with transfers and face verification. Accepting a transfer clears the QR choice and rotates the pass. Face mode uses the existing camera challenge and transfer lock. Only the staff scanner records an admission. See [the local walkthrough](../README.md#choose-check-in-after-a-simulated-payment).

Use the Spring edition for these checks. The private guest demo uses its own booking ledger. The website keeps the selected language on the device. Choose EN, FR or عربي in the header. Arabic switches the document to right-to-left. Names, support messages, raw audit details and transactional email content retain their original language.

- **Live seats.** Open the same section in two browser profiles. Hold a seat in one. The other shows the occupied chair and updated section count. Releasing it restores availability. The Spring WebSocket at `/api/tifo/live` sends refresh signals after database commits. The browser reloads authorized data over HTTP. A disconnected Spring client polls stock every five seconds and reconnects automatically. The original demo polls every fifteen seconds. This WebSocket implementation serves one Spring process. Multiple replicas would need a shared event channel.
- **My tickets.** Select a booking, then select an individual seat to display or print its code. Each QR belongs to a single seat. Protect screenshots and printed copies as you would the ticket. The scanner accepts only codes issued by the Spring demo. These tickets do not grant real stadium entry.
- **Transfers.** Choose **Transfer ticket** for one unused seat before kickoff and enter another verified account’s email. The recipient opens the bell or **My tickets → Ticket transfers** and accepts or declines. The sender can cancel a pending request. Entry is suspended until a decision. Acceptance rotates the code and keeps the other seats with their current holders. Refunds go to the original buyer. Pending invitations expire at kickoff.
- **Notifications.** The bell shows booking, support, entry and transfer updates. Select a notice to open its destination or mark the entire list read. Only the signed-in recipient can retrieve the notices.
- **Gate scanner.** In an admin or support account, open the profile and choose **Gate scanner**. Choose the match and scan with a camera on localhost or HTTPS. Alternatively, upload an image containing one QR or paste the code printed beside the QR. Verify the section, row and seat before selecting **Confirm entry**. A preview leaves the ticket valid. Admission is final in this demo and prevents duplicates, transfers and cancellation. For demonstrations, scanning is allowed before kickoff through three hours after the scheduled start. Camera images are decoded on the device.
- **Admin dashboard.** Overview includes match filters, ticket sales, capacity, active holds, attendance, delayed email, open cases and pending transfers. The overview refreshes every fifteen seconds. Use **Export CSV** for the filtered numeric results. Financial figures are in EUR. Capacity counts seats currently enabled for sale before subtracting holds or purchases. The Operations card covers all fixtures.

The service retains the original internal package name, URL paths, session cookie names and database identifiers for backward compatibility. Branding in the Google consent dialog is managed separately in the Google Cloud project.

## Verification

After a local build, run `bash backend/verify.sh`. It creates a disposable database, runs Google login and linking tests using ephemeral RSA keys, starts the packaged service on port 18080, exercises the API, then stops that instance and drops only that temporary database. The script exercises verification codes, expiry, failed attempts, resends, single use, password recovery, session revocation, access restrictions, venue and fixture edits, closing sales, hold expiry, simultaneous buyers, booking privacy, support replies, partial cancellation, payment decline and retry, concurrent approvals, replay, payment history, refund rollback, full and partial refunds, local receipts, sales reports, WebSocket stock and private event routing, per-seat transfer decisions, QR rotation, concurrency at the gate and notification privacy. Test email previews and logs are under `backend/.data/qa.*`. A live popup test requires a registered web client and access to a Google account.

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
| Payments and refunds | `/admin/payments` |
| Support inbox | `/admin/support` |
| Gate scanner | `/admin/scanner` |

Support staff can access their inbox, booking desk and scanner from their account on the main site.

## Deployment

The repository root Dockerfile builds the frontend and the Java 21 JAR. For a Java host without Docker, run `node scripts/spring-build.mjs` from website after installing dependencies, then `mvn package` in backend and run `java -jar target/tifo-1.0.0.jar`. The executable JAR includes the assets. For Render use a Docker web service at the repository root, a persistent PostgreSQL instance, and the health path `/api/tifo/catalog`. The Docker image binds to 0.0.0.0 and uses the provider's PORT. The local bootstrap script is for the Mac only.

| Environment setting | Purpose |
| --- | --- |
| JDBC_URL, DB_USER, DB_PASSWORD | PostgreSQL JDBC connection, username and password. Use the provider's TLS settings. |
| APP_ORIGIN | Exact HTTPS frontend origin, without a trailing slash. Used for mail links and secure cookies. Defaults to Render's RENDER_EXTERNAL_URL when present. Set explicitly for a custom domain. |
| GOOGLE_CLIENT_ID | Optional public OAuth web client ID for the website origin. Enables Google sign-in and account linking on the Spring edition. |
| ADMIN_EMAIL, ADMIN_PASSWORD | Bootstrap a verified admin only if no administrator exists. Use unique credentials and remove both settings after provisioning. |
| SMTP_HOST, SMTP_PORT, SMTP_USERNAME, SMTP_PASSWORD, MAIL_FROM | SMTP submission with STARTTLS. Default port 587. Local loopback previews write mail to disk if SMTP_HOST is empty. |
| PORT, BIND_ADDRESS | Defaults to 8080 and loopback when running the JAR directly. |

Use the host's secret settings. Do not put secrets in the frontend, image, or Git. The existing private Sites frontend can also relay to this API through the server binding `TIFO_API`. See [website setup](../website/README.md). Use one canonical frontend origin per deployment.

Authentication uses Spring Security, BCrypt, a seven-day random HttpOnly session cookie, and a CSRF token returned by GET `/api/tifo/session`. POST requests include the X-XSRF-TOKEN header. Password recovery links are single use and expire after 30 minutes. Public browsing includes price and availability. The server checks ownership, roles, verification, the sale window and the quoted total. A partial unique database index prevents simultaneous active tickets for the same seat and fixture.

## Moving earlier D1 demo bookings

The existing D1 ledger has guest keys or platform identities, with no verified link to new accounts. Keep D1 available until the mapping is reviewed. Pause old writes for the final export, back up both databases and try the import in a staging copy. Export D1 rows to `backend/.data/reservations.csv` with header and columns in order `fixture,block,seat,owner,booking,amount,created`. Supply a verified owner mapping in `backend/.data/owners.csv` with columns `legacy_owner,verified_email`. Treat both files as sensitive. From backend, run `psql -X -f import-legacy.sql` with standard PGHOST, PGDATABASE, PGUSER and credentials pointing at the intended database. The transaction rejects unmapped owners, duplicates and conflicts. Compare counts and totals before switching traffic. No live import has been performed.


## Stadium inventory

Flyway V6 adds six separate illustrative fixtures and venue designs 5 through 10. Each design uses a distinct range of section numbers. On startup, Spring expands each missing active layout into the seats table under a transaction lock and verifies its capacity. Seat numbers are encoded as row times 1,000 plus the seat number. The combination of fixture, section and seat identifies a ticket.

Flyway V7 closes fixtures using the archived layout 0, cancels their holds, confirmed bookings and pending transfers, and invalidates active ticket QR codes. It preserves the historical records and simulated payments without issuing refunds. The catalog and admin selectors use active layouts only.

Use **Admin → Seats** to set availability for the chosen venue. Prices and holds are checked server-side. A stadium cannot switch to a different seating layout through the editor. Create a separate venue for a new layout. To change existing section identifiers, prices or row counts in the generator, include a database migration for the affected layout and protect active orders. Changing the generated files alone will leave previously seeded inventories unchanged.

Run `bash backend/verify.sh` from the root after packaging with JDK 21. Verification creates a separate local database, checks section counts and all 24 price zones, and exercises invalid holds, availability changes, payments and refunds.
