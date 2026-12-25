# IstraFlow team pilot

Use Node 24. The normal `npm run dev` and `npm run build` still run the standalone
demo. The team server uses an independent SQLite database and never imports demo
data. From the repository root run `npm ci`, then create one account at a time
in Bash. Choose a unique password of 12 to 256 characters for each user.

```bash
export ISTRA_DB="$HOME/istra.sqlite"
read -rs -p 'New password: ' password
printf '%s' "$password" | npm run team:user -- alice "Alice" Requester
unset password
```

The login accepts letters A-Z, digits, dot, underscore, @ and hyphen. Other
roles are `Manager`, `"Finance Manager"` and `Designer`. Provision at least one
of each for the standard purchase flow. No default accounts or self-registration.
Keep the database outside publicly served directories. Use the same absolute
ISTRA_DB path for all commands. The default is istra.sqlite in the working directory.

Run `npm run team:build`, then `npm run team:start` (localhost port 3100,
overridable with PORT). Use only on a private machine. For remote access, terminate
TLS at a trusted reverse proxy and set ISTRA_SECURE=1 to require HTTPS cookies.
Sessions expire after eight hours. The in-process login limit applies to the
connecting address, shared by all clients behind a proxy.

## API

POST JSON with X-Istra set to 1 to /api/login (login, password) or /api/logout
(empty object). Use the returned HttpOnly session cookie. GET /api/state returns
revision and the role-filtered state. POST /api/commands takes userId (the
current state.personas[0].id), revision and command. The action and fields
are defined in server/commands.ts. Identity always comes from the session.
Reload and review state after 409. Never retry a write blindly.

This is a single-workspace pilot. Each command rewrites a JSON snapshot and adds
an audit record in one SQLite transaction. Concurrent edits to unrelated items
can conflict. Stop the server before copying the database for backups. Protect
backups like credentials. This is not yet designed for large datasets or
multi-instance deployment.

## Workflow lifecycle

Designers open an existing version, choose **Yeni sürüm** to work on a draft,
or **Kopyala** to start a separate workflow. Only drafts accept graph edits.
**Yayımla** validates the graph, activates the draft, and archives the previous
active version of that workflow atomically. **Arşivle** removes a version from
new submissions. Requests retain the original workflow ID and graph snapshot.
Each family has at most one open draft. Archived versions remain available for
inspection and as sources for new versions.

## Request operations

Owners and current approvers can add comments from the request detail while a
request runs. Owners can withdraw a running request. A rejected, withdrawn or
failed request can be edited and submitted once more as a new request linked
to the original. The new form uses the current published version in the same
family. The original history is immutable. A withdrawn request cannot be approved.

From **Taleplerde aç**, a current approver can use **Devret** with the login of
another user with the same role. Delegation is exclusive to that person for
the current step. After 24 elapsed hours from entering the step, it returns to
the role and moves to the front of the queue on refresh. No decision is automatic.

Owners may upload up to five PNG or PDF attachments per running request, each
up to 1 MiB. Use a simple name consisting of letters, numbers, spaces, dashes,
parentheses or underscores followed by the extension. Files are separate BLOBs
in SQLite schema v2 and only download through authorized history entries. The
server checks signatures and size but does not scan for malware. Treat files
as untrusted. Back up the database before migrating a v1 installation.

## Activity and notifications

**Genel bakış** summarizes only requests visible to the signed-in account.
Wait times use the beginning of the current approval step, including time
before delegation. Search the activity list by product, actor, request ID,
decision comment, file name or ISO date. Select a result to see the full timeline.
When visible, the page checks for updates every 15 seconds and on focus. An
in-app banner offers to load the latest records without automatically replacing
forms in progress. There are no email or background push notifications.

## Verification

Run `npm test`, `npm run lint`, `npm run build`, `npm run team:build` and
`npm run verify:team`. The last command uses a temporary server and an isolated
in-memory database. Set CHROMIUM_PATH to the system Chromium executable when
Chrome/Edge is unavailable. For the demo, run `npm run preview -- --port 4173`
and `npm run verify:e2e -- http://localhost:4173`. The GitHub verification
workflow performs both browser runs without accessing a live database.

## Language

Turkish is the default. Use **English (preview)** before signing in or open the
team edition with `?lang=en`. Sign-in, navigation, the activity overview and
core request and decision actions use a typed catalog in `src/lib/i18n.ts`.
Stored workflow names, labels, comments and historical data keep their original
language. Advanced designer controls and some validation text remain Turkish.
The standalone demo stays in Turkish.

## Container deployment

Use Docker Compose v2 in the repository root. The team service listens on
loopback port 3100 on the host and stores the SQLite file in the named data
volume. Account provisioning works from Bash as follows.

```bash
docker compose up --build -d --wait
read -rs -p 'New password: ' password
printf '%s' "$password" | docker compose exec -T team node server/user.ts alice "Alice" Requester
unset password
docker compose ps
```

Provision the other roles separately. Stop the service with `docker compose down`.
Keep the data volume and back it up before upgrades. Set ISTRA_SECURE=1
when using an HTTPS proxy. The runtime uses a non-root account.

On machines with a private HTTPS proxy, BuildKit can mount a trusted CA bundle
for npm during build only. With the default project name in the IstraFlow folder,
run `docker build --secret id=npm_ca,src=/etc/ssl/certs/ca-certificates.crt -t istraflow-team .`
and then `docker compose up -d --no-build --wait`. The certificate bundle is
not copied into the image.
