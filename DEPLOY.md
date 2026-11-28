# GARO AI: deployment guide for the new features

Files:
- `index (6).html`: the updated web app (replace your current one).
- `1-schema.sql`, `2-collab.sql` (use the `collab.sql` in this bundle), `3-admin.sql`: your existing files, unchanged except `collab.sql`.
- `4-features.sql`: new database changes. `4-features-rollback.sql`: undoes them (keeps the audit log).
- `garo-admin/`: the admin service and Admin Portal for your Oracle server.

## 1. Supabase (about 10 minutes)
1. Take a backup first: Database > Backups, or `pg_dump`.
2. SQL Editor: run in this order: `1-schema.sql`, `collab.sql`, `3-admin.sql`, `4-features.sql`. Every file can be run again safely. A final line `4-features` should appear in `schema_migrations_log`.
3. Storage: the migration creates the `user-files` bucket and sets 6 MB limits. Check Storage > Policies shows the new policies.
4. Realtime: the migration adds `notifications`, `admin_messages` and `announcements`. Check Database > Replication.
5. Authentication > URL Configuration: add your app address and the portal address to the redirect list so reset and invite emails work.
6. Keep the service-role key private. It goes only in the Oracle `.env` file, never in any HTML.

## 2. Oracle server: admin service
```
sudo useradd -r -s /usr/sbin/nologin garo
sudo mkdir -p /opt/garo-admin && sudo cp -r garo-admin/* garo-admin/.env.example /opt/garo-admin/
cd /opt/garo-admin && sudo cp .env.example .env && sudo chmod 600 .env && sudo chown -R garo: .
sudo nano .env            # fill every value (see comments inside)
sudo cp garo-admin.service /etc/systemd/system/ && sudo systemctl enable --now garo-admin
curl http://127.0.0.1:8090/healthz
```
Needs Node 18.17 or newer (`node -v`). There is nothing to `npm install`.
Portal address: copy `nginx-admin.conf` to `/etc/nginx/sites-available/`, enable it, then `sudo certbot --nginx -d garoai-admin.duckdns.org`. Your app already points to `https://garoai-admin.duckdns.org` (`CFG.ADMIN_URL`). Change it if you use another name.
Open the portal and sign in with an email listed in `SUPER_ADMIN_EMAILS` (the account must already exist and be verified). It becomes super administrator on first sign-in. Add other admins under Admins & roles.

## 3. Connect your AI server (usage, keys, maintenance)
After each AI request, send this (blank values stay blank; send only what you really know):
```
POST https://garoai-admin.duckdns.org/ingest/usage     header: x-ingest-token: <INGEST_TOKEN>
{"user_id":"<uuid or omit>","model":"...","provider":"...","status":"ok|error|timeout|blocked",
 "input_tokens":123,"output_tokens":456,"latency_ms":900,"error":null}
```
Without this the Usage pages stay empty. They never show invented numbers.
- API keys: created in the portal, stored as SHA-256 hashes. Your AI server should hash the incoming key with SHA-256 (hex) and compare it with `api_keys.key_hash`, then check `revoked_at`, `expires_at` and `scopes`, and call `touch_api_key`.
- Restrictions: `user_access` (free or restricted with daily limit) is read by your existing server through `bump_usage` as before.
- Maintenance mode: the app shows the banner from `public_settings()`. Your AI server must also refuse requests while `platform_settings.maintenance_mode` is true if you want it enforced there.
- Backups: set `DATABASE_URL` and `INGEST_TOKEN`, then add cron `0 3 * * * /opt/garo-admin/backup.sh`. A backup shows as successful only when the script reports it. Mark it verified only after you test-restore it.

## 4. Web app
Replace the app file with `index (6).html`. Nothing else to configure; Supabase URL and anon key are already inside it.

## What was added (all free, no billing anywhere)
Notification centre with realtime badge and popup; @mentions (@garo, @all with owner switch, @/Username/ picker); group roles (owner, admin, member), ownership transfer, lock, delete with storage cleanup; invitation popup that never joins automatically; 6 MB and 10 file limits enforced in the browser, database and storage; avatar viewer; birthday and time zone in the profile; presence and login history; help desk and knowledge base; reports and feedback; admin to user messages (human only, user can reply, cannot start); announcements; birthday messages with templates; the full portal (users, groups, files, AI providers/models/keys/usage/access, admins and roles, health, backups, settings, audit log with CSV export).

## Please know
- Tested here: the SQL on a real PostgreSQL 16 (re-run, rollback, permissions, mentions, hierarchy, birthdays, audit immutability), the browser app against a mocked Supabase, and the admin service against a mocked Supabase (27 checks: sign-in, role limits, validation, encrypted secrets, hashed keys, ingest token). It was NOT tested against your live Supabase, real Storage uploads, real email, realtime delivery or your AI server. Try each area once after deploying, using a test account.
- Invite tokens are stored in plain text (your existing design). No IP addresses are collected. File type checks in the browser look at the file signature.
- Birthday messages choose a template at random, avoiding the person's previous one; AI polishing is optional and falls back to the template.
- Billing, subscriptions and paid plans are intentionally absent.

---
# Update: images, sandbox, welcome, icons (nothing here is deployed until you do it)

## A. Order of work
1. Back up Supabase. Run `5-group-photo.sql` (rollback: `5-group-photo-rollback.sql`).
2. `6-cloudflare-quota.sql` is **waiting for your approval**. Image generation and Understand Image stay switched off without it (the app shows "not switched on yet"). Rollback: `6-cloudflare-quota-rollback.sql`.
3. Replace the app file with `index (6).html`. Put the files from `site-assets/` in the site root next to it (favicon.ico, favicon-16/32.png, apple-touch-icon.png, site.webmanifest, garoai-icon-*.png, og-image.png). In the `<head>`, replace `SITE_URL` in the `og:image` and `twitter:image` tags with your real address (social previews need a full URL).
4. Image gateway (own small service, your existing AI gateway is untouched):
   `sudo mkdir /opt/garo-image-gateway`, copy `garo-image-gateway/`, copy `.env.example` to `.env`, fill it, install `garo-image-gateway.service`, add `nginx-image.conf` inside your `garoai.duckdns.org` server block above `location /`, reload nginx.
5. Admin portal: copy the updated `garo-admin/` (new "Cloudflare AI" page, needs the `ai.read` permission) and restart it.

## B. Cloudflare setup you must do yourself
- Create an API token limited to Workers AI, and note the account ID. They go only in the gateway's `.env`.
- **Costs are not guessed.** Read the Neuron cost of one FLUX Schnell image from your Cloudflare dashboard/pricing and put it in `CF_COST_FLUX_PER_IMAGE`. While it is 0 the gateway refuses every request (fail closed). Confirm your free allowance is 10,000 per day; the internal stop is 9,500.

## C. Image operations
| Operation | Path | Uses Cloudflare? | Uses allowance? |
|---|---|---|---|
| Ordinary sharing (groups, My files) | Supabase Storage + normal messages | Never | No. Works while the kill switch is on |
| Generate Image (FLUX) | `POST /v1/image/generate` | Only when you send a description in Image mode | Yes, reserved first |
`GET /v1/image/status` shows availability, reset time and the caller's remaining daily counts. The gateway has no attachment endpoint at all, and the operation is fixed by the endpoint, never by the request body. Every call needs a verified, non-suspended account.
Errors returned: `auth`, `unverified`, `bad_prompt`, `bad_image`, `image_too_large` (3 MB), `user_limit`, `insufficient_quota`, `kill_switch`, `cloudflare_exhausted`, `timeout`, `provider_error`, `not_configured`, `busy`, `rate_limited`.

## D. How the shared budget behaves
Reserve first (row-locked, so parallel requests cannot overspend), then settle. Refused or invalid requests are refunded. Timeouts and unclear provider errors keep their reservation (counted as uncertain). When the day reaches the stop, or Cloudflare reports exhaustion or an auth problem, the day locks, queued jobs are cancelled and refunded, new requests are rejected with the reset time, and it unlocks by itself at 00:00 UTC. There is no unlock function and no admin override; admins can only lock earlier.

## E. Tested here (mocks only: not your live Supabase, Storage, Cloudflare or AI server)
- Gateway: 14 mocked scenarios pass (`npm test` in `garo-image-gateway`): sharing paths never reach Cloudflare, success, validation, auth, per-user cap, hard stop, kill switch, exhaustion lock, timeout, 5xx, rejected, unreadable result, 60 concurrent requests, status while locked, fail-closed without costs.
- Ledger SQL on PostgreSQL: 40 simultaneous reserves allow exactly 31 of 300; boundary, lock, rollover and `cf_verify` consistency.
- Browser: Image mode, Generate, kill-switch message, Understand (selecting makes zero calls; Ask makes one), group image helper, no horizontal overflow on a 390px phone, 27 welcome experiences with 3 chips each and no immediate repeat.

## F. Known limits
- Resuming after a lost connection re-sends the question; the server does not continue an answer after a disconnect.
- Photo sharing to the administrator thread is not added (it needs a small database change plus portal support). Say if you want it.
- Generated images are saved to My files; they are not re-shown if saving failed and you refresh.
- React projects are not previewed; Python preview downloads about 10 MB the first time.
- Group picture and image sharing logic is tested on a mock, not your live Storage.

---
# Update 2: private messages, member profiles, view once, chat pictures (read this first)

## Where does each file go?
| File | Goes to | Notes |
|---|---|---|
| `1-schema.sql`, `collab.sql`, `3-admin.sql`, `4-features.sql`, `5-group-photo.sql`, `6-cloudflare-quota.sql`, `7-dm-viewonce.sql` | **Supabase** (SQL Editor) | Run in exactly this order, one at a time. Rollback files are for emergencies only |
| `index (6).html` (rename to `index.html`) and everything in `site-assets/` | **Your website host** (your GitHub repo, if that is what publishes your site). Put the icon files next to `index.html` in the repo root | Not Oracle, not Supabase |
| `garo-image-gateway/` | **Oracle server** (`/opt/garo-image-gateway`) | Holds the Cloudflare keys. Never put these in GitHub or the web page |
| `garo-admin/` (garo-admin.zip) | **Oracle server** (`/opt/garo-admin`) | The admin portal. Restart it after updating |
| `DEPLOY.md` | **Nowhere.** It is only the instruction sheet. Keep it for yourself | |

## Why your SQL errors happened
`relation "public.schema_migrations_log" does not exist` means `4-features.sql` had not been run yet (it creates that table and many functions that 5, 6 and 7 use). Files 5, 6 and 7 now create that table themselves, and they stop with a clear message ("Run the earlier migrations first...") if an earlier file is missing. So: run `4-features.sql` first (after `1-schema.sql`, `collab.sql`, `3-admin.sql`), then 5, 6, 7. "Connection string is missing" on the 5 rollback is a Supabase editor glitch; the rollback file was simplified, open a fresh query tab and paste it again. Only run rollbacks if you want to undo something.

## New in migration 7 (needs your approval, like 6)
- Private messages between two people who share a group. Nobody else can read them, including group admins and website administrators.
- Member profile cards (tap a name or picture in a group or in Group info): picture (tap to enlarge), name, username, bio, role, Message and Block buttons. No email and no phone number is ever shown.
- "Reply privately" in a group message menu. Block and unblock.
- View once pictures in groups, private chats and the administrator chat. Pictures in the administrator chat. Short bio in profile settings.
- `once_purge_list()` is used by the admin service to erase opened view once files every 10 minutes, and any view once file after 14 days.

## New in the app
- Messages tab next to Chats and Groups, with an unread badge. On phones a strip with Chats, New Chat, Groups and Messages stays at the top of groups, private chats and the admin chat.
- The @ list shows small round pictures.
- Chats: you can now attach a picture (JPG, PNG, WebP). Choosing it calls no AI. Pressing Send with the picture attached asks Garo Vision (Gemma, on your own server) about it. Videos are refused with a clear message. To create pictures use + then Generate Image (FLUX).
- The + menu scrolls with a visible scrollbar when the screen is short.

## Honest limits
- View once cannot stop screenshots or a screen recording, and nothing on the web can. It stops normal re-opening, sharing and downloading.
- Pictures in the administrator chat go from the user to the administrators. Administrators replying with pictures is not built.
- Private chats support pictures (no documents yet). Group message retry after a failed send is not built.
- Tested here against mocks and a test PostgreSQL (35 database checks for private messages and view once pass, plus browser tests). Not tested against your live Supabase, Storage or Cloudflare.

---

# Update 3: the 9,500 Neuron quota, support chat, 5 models (read this first)

Nothing here is deployed. Everything was tested only against mocks and a throwaway test Postgres, never your live Supabase, Cloudflare or Oracle server.

## Your questions, answered plainly
**Is the 9,500 quota already built?** Yes. FLUX uses a daily budget, and the stop is 9,500 of your 10,000 free Neurons. It is enforced by the **Oracle gateway** (`garo-image-gateway`), not by Cloudflare. Cloudflare only does what the gateway asks it to.
**Which folder is it in?** Three places work together, and you need all three:
| Piece | Where it runs | What it does to your backend |
|---|---|---|
| `garo-image-gateway/` (upload to Oracle `/opt/garo-image-gateway`) | Oracle | The only thing that talks to Cloudflare. Before every picture request it **reserves** the Neuron cost in the shared ledger. If the reservation would pass 9,500 it refuses and never calls Cloudflare. It also enforces per-user daily limits, locks the day at the stop, and cancels queued jobs. |
| `6-cloudflare-quota.sql` and `8-owner-quota-events.sql` (run in Supabase) | Supabase | Hold the shared ledger: one row per UTC day, reserve/settle functions, the lock (it clears itself at 00:00 UTC), model on/off switches and the event log. This is the single source of truth, so a restart of the gateway cannot reset the count. |
| `garo-admin/` (upload to Oracle `/opt/garo-admin`) | Oracle | Shows and controls. The "Cloudflare AI" page shows usage against 9,500, history, recent requests and top users, and lets an admin switch FLUX off (with a reason, audited) or lock the day early. It cannot unlock or raise the limit. |
Both Oracle folders must be uploaded. Neither does anything useful for quotas without the SQL files.

## Your pasted plan, phase by phase
| Plan item | Status |
|---|---|
| One shared 9,500 quota for both models | **Built** (ledger rows are per day, not per model) |
| Reserve before each call, atomic | **Built** (row lock; 40 parallel requests allowed exactly what fit) |
| Hard shutdown at 9,500 | **Built**; the code clamps `CF_HARD_STOP` to 9,500 max even if `.env` says more |
| Lock survives restart, clears at day rollover | **Built** (stored in the DB, UTC day) |
| Per-user daily limits | **Built, but set in the gateway `.env`** (`PER_USER_DAILY_IMAGES`, `PER_USER_DAILY_ANALYSES`); not editable in the portal |
| Per-model on/off | **Built** (migration 8 + portal switches) |
| Admin dashboard | **Built** (Cloudflare AI page) |
| Warnings at 7,000 / 8,500 / 9,000 | **Partly**: written to the gateway log and shown as a level in the portal. No email or push alerts |
| Mandatory tests | **Done on mocks**: 16 gateway tests, ledger concurrency and boundary tests, 10 checks for migration 8 |
| Cloudflare account steps | **You must do these** (below) |
Honest differences from the plan text: the gateway is plain Node with no dependencies (not Python/Docker); the ledger is in Supabase Postgres; and "reset works" is proven by the day-rollover logic and tests, not by waiting for a real midnight.

## Step by step
1. In Cloudflare, confirm the account is on the **Workers Free** plan with no paid Workers AI plan or card-on-file billing for it. This is what truly guarantees no bill; the 9,500 stop is a second guard.
2. Create an API token with **Workers AI** permission only. Copy the token and the account ID into the gateway `.env` only. Never paste them in chat or in the website.
3. Find the Neuron cost of one FLUX Schnell image on your Cloudflare Workers AI pricing/dashboard. Put it in `CF_COST_FLUX_PER_IMAGE`. It is not guessed here; at 0 the gateway refuses everything.
4. Back up Supabase, then run in order: 5, 6, 7, then **8** (`8-owner-quota-events.sql`). Run 8 only after you approve it. Rollbacks exist for each.
5. Upload `garo-image-gateway` and the updated `garo-admin` to Oracle (see Update section A for service and nginx steps), fill the `.env`, restart both.
6. Put `index (6).html` on the site as `index.html`, plus `site-assets/`, and the new `terms.html` and `privacy.html` from `site-pages/` (compare with your current ones first, since I could not see them).
7. Test: open Cloudflare AI in the portal (it should show 0 of 9,500), make one image, and watch it rise by your configured cost. Try the model switch and then switch it back on.
8. Each day glance at the portal. Warn level appears at 7,000.

## New in the app
- **Contact support** (Help, landing footer, FAQ): a form that opens a chat with Website Administration, with GARO AI, garoai.003@gmail.com shown. Guests see the email and a Log in button.
- **5 models** in the picker: Garo Chat, Think, Code, Image (FLUX), Vision (Gemma).
- **Group owner** is now always an admin, so they can change the group picture. Migration 8 also repairs existing groups.
- **Loading dots animate**, and model loading no longer blocks the app (8 second limit).
- Help, FAQ, landing page, cookie text, Terms and Privacy mention pictures.

---

# Fix: the "schema_migrations_log does not exist" error (read before running any SQL)

**Cause:** `4-features-rollback.sql` was run. That file REMOVES everything added by `4-features.sql`, including the `schema_migrations_log` table that files 5 to 8 write to, plus functions like `notify_group` and `group_owner`. The rollback files are only for undoing a step; they are never part of the normal run.

**Correct order, with no rollback files:** `1-schema` → `2-collab` → `3-admin` → `4-features` → `5-group-photo` → `6-cloudflare-quota` → `7-dm-viewonce` → `8-owner-quota-events`.

**Since 4-features-rollback was already run:** run `4-features.sql` again (it is safe to re-run and restores everything), then 5, 6, 7 and 8 from this latest set. Use the new `5-group-photo.sql` from this delivery, not the older copy: the new one creates the log table itself and stops with a clear message if part 4 is missing.

Tested on a fresh test database with your exact files: 1, 2, 3, 4, the 4 rollback, then 5 fails; after re-running 4, files 5 to 8 all succeed, run again without errors, and their rollbacks followed by a re-run also succeed.

**"Models 3 ready":** that box was a fixed label. The 3 are the text models on your own server (Chat, Think, Code); FLUX runs on Cloudflare and Gemma on your own server. It now says "5 ready" to match the model list.


---
# Update 4 (final): READ THIS FIRST. Administrator, edit, scan to join, PDF/Word, Google

## 1. Supabase: run ONE file only
Supabase > SQL Editor > New query > paste all of `GARO-SETUP-ALL.sql` > Run. Run it again any time: it is safe. Do NOT run anything in `DANGER-rollbacks/` or the old numbered files (4-9). At the end a table appears: every row must say OK. This is what creates the Administrator, the user directory (with phone numbers), edit windows and the admin inbox. Nothing is deleted.
The Administrator is `digaroinyang@gmail.com` (table `site_admins`). Create/confirm that account, then log in with it: the Admin portal appears in your profile menu.

## 2. Where each file goes
- `index.html` (same as `index (6).html`), `terms.html`, `privacy.html`, `robots.txt`, `sitemap.xml`, `favicon.ico`, and the contents of `site-assets/`: upload to the ROOT of your GitHub Pages repo (digaro24-ux.github.io). Commit.
- `garo-image-gateway/` and `garo-admin/`: Oracle server, as in the earlier sections. Set `SUPER_ADMIN_EMAILS=digaroinyang@gmail.com` for garo-admin.
- The Admin portal tabs Blocking, API keys and Activity log use your AI server (garoai.duckdns.org). Add digaroinyang@gmail.com to its admin emails if they say it did not accept the login. Inbox, Users, Groups and My profile work from Supabase alone.

## 3. Google: getting found when people search "garo ai"
Done in the page: title, description, canonical, Open Graph, JSON-LD, robots.txt, sitemap.xml and crawlable text.
You must do:
1. Open https://search.google.com/search-console and add the property `https://digaro24-ux.github.io/` (URL prefix).
2. Choose the HTML tag method, copy the `<meta name="google-site-verification" ...>` tag and paste it in index.html where the comment says "Google Search Console", upload, then press Verify.
3. Sitemaps > submit `sitemap.xml`. URL Inspection > paste the home URL > Request indexing.
4. Put the link on your social profiles, bio and anywhere you can; keep the name "GARO AI" the same everywhere. A custom domain (e.g. garoai.com) helps a lot.
Honest note: nobody can guarantee a top-2 position. New sites usually take days to weeks to appear, and "garo" is also an existing brand name, so ranking for "garo ai" comes from the steps above and from links to your site.

## 4. Not tested on real hardware
Camera QR scanning (tested with a stubbed camera), real Supabase and your AI server (tested against mocks and a test Postgres).
Deleting a thread or group in the portal removes the database rows; stored picture files are not purged.


---
# Update 5: Admin dashboard, Files, Birthdays, Settings, Audit (read this first)

Run `GARO-SETUP-ALL.sql` again in the Supabase SQL Editor (it now includes Part 10, safe to re-run; every row of the final table must say OK). Then upload the new `index.html` to your GitHub Pages root.

Admin portal (log in as digaroinyang@gmail.com > profile menu > Admin portal) now has:
- **Dashboard**: total users, online now, offline, total chats, registration trend (7/14/30/90 days), AI model usage, system health.
- **Files**: every uploaded file, search, filter by type, delete one or many (removes the real file), export the list as CSV.
- **Birthdays**: message library (add, edit, switch on/off, delete, preview), "Send due greetings now", recent greetings. Greetings also go out by themselves: each person's own browser asks for theirs when they open the site on their birthday (in their time zone), and it can never send twice in a year. No server needed.
- **Settings**: platform name, contact email, maintenance mode and message, allow registrations, notifications and mentions switches, birthday switches.
- **Audit**: every Administrator action (setting changes, file deletions, birthday library changes), newest first, cannot be edited.
- Existing tabs unchanged: Inbox, Users, Groups, My profile, Blocking, API keys, Activity log.

Notes
- "Online now" counts people whose browser pinged in the last 2 minutes (the site pings once a minute while open).
- "AI model usage" stays empty until your Garo AI server reports usage; it never shows made-up numbers.
- Birthdays are never listed to the Administrator, only counts and the greetings sent.
- The ChatGPT link you sent only showed a login page to me, so I built from your dashboard picture. If it had other requirements, paste its text and I will add them.


---
# Update 6: full Admin portal (sidebar), user management, activity, storage, announcements (read first)

1. **Run `GARO-SETUP-ALL.sql` again** (it now has Part 11; safe to re-run; every row of the final table must say OK, 133 rows). Then upload the new `index.html`, `terms.html`, `privacy.html`.
2. The Admin portal now has a sidebar (menu button on phones):
   - **Main:** Dashboard, Usage & analytics, Storage.
   - **User management:** All users (live partial search by name, username, email, phone or user ID; filters for status, verification, activity, registration date), Login activity, Help desk inbox, Groups.
   - **Developer & AI:** API keys, Blocking and Server activity log (these talk to your Garo AI server), File management.
   - **System:** System health, Audit logs, Platform settings, Administrators.
   - **Communication:** Announcements, Birthdays, Feedback & reports, Knowledge base, My profile.
3. Open a user (All users > Manage) to see their profile, usage, sign-in history; edit name and username; message them; email a password-reset link; sign them out of every device; suspend or reactivate; add private notes. Everything is written to Audit logs.
4. **Passwords:** nobody can read a password. "Send password reset link" uses Supabase's normal recovery email. Setting a new password directly needs the Supabase admin key, so it lives only in the Admin Console on your Oracle server (garo-admin), never in the website.
5. **Files:** admin can search, filter, preview, download, and delete files (the real file is removed from Supabase Storage). Users already manage their own files in Profile > My files, and the 6 MB / 10 files limits are enforced in the app.
6. **Announcements** go to every user's Notifications (or to people you pick) and show how many received and opened them.
7. **What is not in the website portal on purpose** (they need your servers or secrets, so they stay in the Oracle Admin Console `garo-admin`): provider API secrets, AI model/provider configuration, role levels (Support Officer, Analyst, Developer), backups, CPU and RAM. The website portal has one level, Administrator; add more administrators in System > Administrators (owner only).
8. Real data only: charts and numbers come from your database. AI request and token figures stay empty until your AI server reports usage.


---
# Update 7: API key gateway for your other projects (Oracle)
Folder: `garo-api-gateway` (zip provided). Full steps are in its `README.md`.
Short version: run GARO-SETUP-ALL.sql, copy the folder to /opt/garo-api-gateway, fill `.env` (Supabase keys, UPSTREAM_URL of your AI server), start the service (port 8096), add the three nginx parts from `nginx-api.conf`, then generate keys in the website: profile > Admin portal > API keys (digaroinyang@gmail.com).
Your projects then call `https://garoai.duckdns.org/v1/chat/completions` with `Authorization: Bearer garo_...`.
Tested here with a fake Supabase and a fake AI server (35 checks). Not yet tested against your real AI server: after installing, run the curl test in the README.
Upload the new `index.html` too (its key help text now says garo_ keys).

## Update 8: Administrator can open view once pictures + scroll bar on the user panel
1. Supabase > SQL Editor > run the new GARO-SETUP-ALL.sql (now 12 parts, safe to run again; every check row must say OK, 134 rows).
2. Upload the new index.html to GitHub (replace the old one).

## Update 9: AI answer toolbar, Administrator can't message themselves, Terms and Privacy
1. Supabase > SQL Editor > run the new GARO-SETUP-ALL.sql (13 parts, safe to run again; every row at the end must say OK).
2. Upload index.html, terms.html and privacy.html to GitHub (replace the old ones).

## Update 10: Betalytica (football analysis) + AI conversations viewer
1. Supabase > SQL Editor > run the new GARO-SETUP-ALL.sql (15 parts, safe to run again; every row at the end must say OK).
2. Upload index.html, terms.html and privacy.html to GitHub (replace the old ones).
3. On Oracle install the engine: follow `betalytica-engine/README.md` (venv, `.env`, systemd service, nginx snippet), then run `python -m betalytica all` once.
4. Admin portal > Developer & AI > Football models and jobs (models, accuracy, jobs, server status) and Football analyses (every user analysis with its trace).
5. Admin portal > User management > AI conversations: read users' saved AI chats and search them. Every open and search is written to the audit log, and the Privacy Policy now says so.
6. Betalytica is 18+ only: the engine checks the date of birth and the user's confirmation before it runs.

## Update 11: Installed-app mode (Add to Home screen on Android)
1. Upload to the same GitHub folder as index.html: `index.html`, `sw.js` (new) and `site.webmanifest` (replace the old one).
2. On the phone, remove any old installed copy, open the site in Chrome, menu > Install app / Add to Home screen.
3. Everything app-like only applies when launched from the home screen. In a normal browser tab the site looks and behaves exactly as before.

## Update 12: Loading skeleton
Upload the new index.html. A full-page skeleton (no text, only grey shapes) covers the whole screen while the site starts, signs a user in or loads their chats: the full landing page for new visitors, the sign-in card for login links, the chat layout for returning users. It fades away when ready. Phones and desktop both. No other files needed.

## Update 13: Sandbox
Upload the new index.html, terms.html, privacy.html and GARO-SANDBOX.md. A "Sandbox" button appears in the sidebar (also reachable from the "Sandbox" button on code blocks in chat). It needs no database change and no server. Python and SQL download their engines from jsDelivr/cdnjs on first use, so the site must be allowed to reach those (default on GitHub Pages). Run `sw.js` unchanged.

## Update 14: Betalytica engine data sources
Replace the engine folder with the new `betalytica-engine.zip` (keep your `.env` and `data/`). New: football-data new leagues, openfootball, StatsBomb, your own CSV imports, daily refresh timer, SearXNG/YaCy test. See the engine README. Run `python -m betalytica ingest`, `research-test`, then train and backtest. The website needs no change.

## Update 15: Ask Garo inside the Sandbox + Open in Sandbox
Upload the new index.html, privacy.html and GARO-SANDBOX.md. Chat projects (new chat and groups) get a "Open in Sandbox" button, and Ask Garo in the Sandbox now builds and changes files from a text prompt. No server change: it uses your existing /v1/chat endpoint.

## Update 16: Apps hub, Sandbox topic marquee, birthday in Profile
Upload the new index.html and GARO-SANDBOX.md. The sidebar now has one Apps button (Betalytica and Sandbox inside; Betalytica is hidden when the account is known to be under 18). Sandbox Ask Garo keeps a saved conversation per project and edits files instead of rebuilding them. Profile has a Birthday section pre-filled from sign-up. No SQL or server change.


## Update 17: Voice and video calls (chats and groups) + Call Garo
1. Supabase > SQL Editor > run the new GARO-SETUP-ALL.sql (15 parts, safe to run again; every row at the end must say OK). If you already ran parts 1-14 you can run only 15-calls.sql instead.
2. Upload the new index.html, terms.html and privacy.html.
3. Read GARO-CALLS.md. Calls work without more setup on most home and office networks. On many phone networks they need a TURN server (coturn on your Oracle machine); the guide shows exactly how.
4. Call Garo (the phone button at the top of New Chat) needs nothing new: it uses the browser's speech recognition and your existing AI server. It works in Chrome, Edge and Safari; Firefox has no speech recognition.

## Update 18: Ask Garo (research + Garo Code), Sandbox menu, Garo Vision on Gemma
1. Upload the new index.html and GARO-SANDBOX.md. No SQL this time.
2. **Pictures use Gemma.** The "⚠ Not Found" you saw on image upload was the page calling a Cloudflare route (`/v1/image/understand`) that your Oracle gateway does not have. That route and the old picture-reading model are now removed everywhere (page, image gateway, admin page, docs). The page sends the picture to `POST /v1/chat` with `model: "garo-vision"` and the base64 picture in `messages[-1].images` (and also a top-level `images` list), which is the shape your patched gateway reads. If the gateway expects a different field name, change it in `visionAsk()` in index.html. Image generation (FLUX) is unchanged. Upload the new `garo-image-gateway/server.js`, `garo-admin/server.js` and `garo-admin/public/admin.html`; any old picture-reading settings left in `garo-image-gateway/.env` are simply ignored.
3. Quick check from the server: `curl -s https://garoai.duckdns.org/health` should answer, and a picture sent from the page should reach `garo-vision` in the gateway log. A slow first answer is normal while gemma3:4b loads.
