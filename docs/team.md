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
