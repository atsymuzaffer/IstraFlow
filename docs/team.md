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
roles are `Manager`, `"Finance Manager"` and `Admin`. Provision an Admin for the
studio and a requester and both managers for the standard purchase flow. A
legacy Designer account no longer grants studio privileges. No default accounts or self-registration.
Keep the database outside publicly served directories. Use the same absolute
ISTRA_DB path for all commands. The default is istra.sqlite in the working directory.

Run `npm run team:build`, then `npm run team:start` (localhost port 3100,
overridable with PORT). Use only on a private machine. For remote access, terminate
TLS at a trusted reverse proxy and set ISTRA_SECURE=1 to require HTTPS cookies.
Sessions expire after eight hours. The in-process login limit applies to the
connecting address, shared by all clients behind a proxy.

## User portal and management

Staff sign in to **İş merkezim**. Open **Süreçler** in the sidebar, expand a
folder and select the process name. On phones use the bottom **Süreçler**
button. On tablets use the folder tree icon. Searching opens matching branches
temporarily. Clearing search restores the previous folder selection.

The selected form opens in the workspace. Use **Taslağı kaydet** to save work
and **Taslağa dön** in the work center to resume it. Opening a form creates no
request. Select **Talebi Oluştur** to submit, then track progress in **Talepler**.
The work center also offers pins, pending reviews and personal history.

Accounts with management permissions land on their first authorized tool.
**Kullanıcı portalı** switches to everyday work. **Yönetim alanı** returns to
the management tools. Admins also need the Requester role to start a process.

In **Akış Tasarımı**, open **Başlatma yetkisi** on a draft. Set **Katalog klasörü**
to a path such as `Bilgi Teknolojileri / Servisler`. Empty paths use the
department or the general folder. Choose the branch, department and additional
roles, save and publish. Folder names only group entries. Start rights apply
to each published process separately. Review access and personal history do
not confer start rights. Refresh an open portal after a publication.

[Desktop portal](screenshots/team/portal.png) · [Start form](screenshots/team/portal-form.png) · [Phone menu](screenshots/team/portal-mobile.png) · [Management](screenshots/team/portal-management.png)

## API

POST JSON with X-Istra set to 1 to /api/login (login, password) or /api/logout
(empty object). Use the returned HttpOnly session cookie. GET /api/state returns
revision and the role-filtered state. POST /api/commands takes userId (the
current state.personas[0].id), revision and command. The action and fields
are defined in server/commands.ts. Identity always comes from the session.
Reload and review state after 409. Never retry a write blindly.

This is a single-workspace pilot. Each command rewrites a JSON snapshot and adds
an audit record in one SQLite transaction. Workspace-wide edits retain revision checks. Concurrent
reviews can proceed independently when their own requests are unchanged. Stop the server before copying the database for backups. Protect
backups like credentials. This is not yet designed for large datasets or
multi-instance deployment.

## Workflow lifecycle

Admins with design permission open an existing version, choose **Yeni sürüm** to work on a draft,
or **Kopyala** to start a separate workflow. Only drafts accept graph edits.
**Yayımla** validates the graph, activates the draft, and archives the previous
active version of that workflow atomically. **Arşivle** removes a version from
new submissions. Requests retain the original workflow ID and graph snapshot.
Each family has at most one open draft. Archived versions remain available for
inspection and as sources for new versions.

### Connect or redirect steps

In **Akış Tasarımı**, open a draft and choose **Düğümleri bağla**. Select
a source, an output branch when applicable, and a target. Choose **Bağla**.
Selecting a connection on the canvas first preselects that output. The
[connection editor](screenshots/team/connect-condition.png) lists destinations
by name. It excludes the start, the source itself and existing connections
from that source.

You can also drag from a right output onto the destination card or its left
input, or click the two ports in sequence. If a single output already has
a destination, the editor shows it first. **Hedefi değiştir** keeps the connection ID and condition branch.
Escape cancels the change. **Bağlantıyı kaldır** keeps both nodes. Recheck
the graph after removing a link, especially if a decision uses that link.

## Connected processes in the team pilot

An automation step (**Süreç işlemi**) can start separate requests, store a typed
value, read a saved SQL list or choose a route. Add it to an existing connection
using **Araya adım ekle**. For multiple exits, choose **Yeni bağlantı** in
**Düğümleri bağla** for each destination or drag from the output handle.
The standalone demo has no server worker for these operations.

### Walkthrough with purchasing, warehouse and production

1. Publish two processes called **Depo kontrolü** and **Fabrika planlama**.
   The general template gives both a required subject field. Choose the
   appropriate approval role for each. The original applicant must have
   permission to start both processes.
2. Create a purchasing draft. Select **İnceleme** and add a custom action
   (**Özel işlem ekle**) called **Üretime aktar**. Choose a stable code such as
   `release`, require a reason and save. Standard approval remains available.
3. To send only this action to production, insert **Süreç işlemi** after the
   review and select **Çoklu karar**. Connect one exit to the process group
   described below and a separate exit to a normal review or end step.
   Choose the prior decision as the source, select **Üretime aktar** on the
   group exit and leave the other exit blank as the default. Without a
   decision step, all accepting buttons follow the same outgoing connection.
4. On the group step choose **Bağlı süreç başlat** and add two branches
   with **Kol ekle**. Choose each published version, give it a distinct name
   and check the mappings. Required fields with matching keys and types are
   suggested automatically. The values come from the latest validated form.
   Leave **Tamamlanmasını bekle** checked for both. Set a 24-hour timeout.
   Connect the success exit to the next step.
5. Use **Akışı dene** to try a decision. The preview leaves the workspace
   untouched. It models successful required branches, skips writes and stops
   before an external read. It does not authorize actions or verify reasons.
6. Publish and submit as a requester. Complete the purchasing review with
   **Üretime aktar** and a reason. In **Talepler**, open the parent request
   and inspect **Akış yolu** and **Bağlı talepler**. Follow each link to see
   the corresponding decisions. Refresh when updates are announced. The
   parent advances once both required branches approve, in either order.

![Two open branches awaiting approval in a purchasing request](screenshots/team/linked-requests.png)

[Designer](screenshots/team/linked-designer.png) /
[Preview](screenshots/team/linked-preview.png) /
[Mobile history](screenshots/team/linked-mobile.png)

### Rules for operators and designers

- A single-role approval accepts up to ten extra actions. A required extra
  role is checked in addition to the active assignment. The server validates
  reasons and required fields after applying permitted edits. Changing a
  caption preserves routing. Changing a code requires updating its routes.
- **Değişken ata** snapshots a normalized form value as text, number, date,
  Boolean or table. Values are scoped to one execution and cleared on
  correction. A child receives only explicitly mapped inputs. Its status
  controls the join. Child edits never overwrite the parent form.
- **SQL verisi oku** requires source permission in the designer. It runs an
  immutable saved list with the original applicant's current user, branch,
  department and form selection filters. A scalar must have one row within
  the saved limit. The count is the number of rows returned within that
  limit. A table has `value`, `label` and the configured extra columns,
  subject to the usual 100-row and 48,000-character grid limits. An empty
  result and a failed read have separate optional exits. Either stops the
  process by default. Raw SQL results stay on the server unless deliberately
  mapped into a child form. Review the receiving audience before mapping.
- **Çoklu karar** compares a scalar field, variable or decision code to
  distinct exact values. Leave one exit blank for unmatched values. Dates
  use YYYY-MM-DD, numbers use a decimal point and Booleans use `true` or
  `false`. Every incoming path must first assign the selected variable.
- A group can have up to 12 branches. A request tree can have 32 descendants
  and six levels below the root. Versions are pinned. If a target is retired
  before launch, republish the parent with a valid target. The whole group
  fails to start if a target is unavailable or unauthorized, a mapping is
  invalid or a required value is missing. Private fields and partially
  visible tables cannot be forwarded. Child entry forms with SQL lookups
  or autofill are currently unsupported. Use a separate read step to supply those values.
- An unchecked branch runs independently. A required branch rejection,
  cancellation, failure or timeout stops the normal path. Under **Sorun
  yaşanırsa**, each outcome can instead open a separate human approval.
  Other children keep their own lifecycles. Late completions never reopen a
  resolved join. The timeout runs from group entry and is checked on
  transitions and by the 15-second worker.
- Linked requests retain separate IDs, snapshots and timelines. A link
  never grants access. After launch the parent cannot be withdrawn or
  returned for correction. Linked requests cannot use one-click
  resubmission. To review a failure, inspect the affected child's history
  with an authorized account.
- For an ERP write after the join, put **SQL değiştirici** on the success
  exit, bind `@_requestId` and enforce uniqueness at the target. The journal
  claims each execution and step once. Recovery checks resume waiting
  groups but never replay parked SQL writes. Inspect uncertain outcomes
  using the [write journal](#sql-write-journal-and-operator-reviews).

Run `node --test server/processes.test.ts` for the integration cases.
After `npm run team:build`, run `node scripts/verify-processes.mjs` for
the two-child browser example. It uses temporary accounts and a disposable
workspace. This check also runs under `npm run verify:team`.

## Request operations

Owners and current approvers can add comments from the request detail while a
request runs. Owners can withdraw a running request before SQL writes or child launches. A rejected, withdrawn or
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

Provision the initial Admin separately. Stop the service with `docker compose down`.
Keep the data volume and back it up before upgrades. Set ISTRA_SECURE=1
when using an HTTPS proxy. The runtime uses a non-root account.

On machines with a private HTTPS proxy, BuildKit can mount a trusted CA bundle
for npm during build only. With the default project name in the IstraFlow folder,
run `docker build --secret id=npm_ca,src=/etc/ssl/certs/ca-certificates.crt -t istraflow-team .`
and then `docker compose up -d --no-build --wait`. The certificate bundle is
not copied into the image.

## Company administration

Before upgrading, stop the service and back up ISTRA_DB. Opening it migrates
schemas 1 to 3 to version 4. Bootstrap a full admin by following the CLI example
with role Admin. Use **Kullanıcılar** to create a user, assign roles and set the
branch, department, job title and manager. The activation code is displayed once.
Deliver it privately. It only permits setting the initial password. The user
must sign in again after activation. Account updates close existing sessions.
Disabling a user preserves history and sends delegated work back to the pool
or to an eligible replacement. No self-administration or self-approval.

An admin can grant independent accounts, design, publish, sources, write and
audit permissions. Only a full admin can manage another admin. Grant business
roles separately to act as an approver or start requests. Approval pools are
role-wide. Only assign a role to users cleared to see its entire queue.
The server enforces access at the command boundary and hides SQL definitions
from participants. Use **Başlatma yetkisi** on a draft to narrow the catalog. A requester
must match both nonempty organization fields exactly and have at least one
of the listed extra roles. Empty restrictions admit all requesters. Server
checks also cover form lookups, drafts and submissions.

## SQL sources and mutation steps

Set ISTRA_SQL_CONFIG to the absolute path of a trusted JSON file outside the
checkout and static directory. No connections to real data are needed to try
the built-in read-only IstraFlow catalog. Example for a dedicated test system:

```json
[
  {"id":"Test","driver":"sqlite","path":"/srv/fixtures/test.sqlite","tables":["Cities","Tickets"],"writable":["Tickets"]},
  {"id":"Reporting","driver":"mssql","host":"db.example.org","port":1433,"database":"Reporting","schema":"dbo","username":"lookup","passwordVariable":"REPORTING_PASSWORD","tables":["PublicCities"]}
]
```

Use a separate database and a least-privilege principal. Never expose the
workspace database, secrets, or private columns through a source. Prefer
purpose-built views for filtered reads. SQL Server requires a trusted TLS
certificate. The optional writable array defaults to empty. A writable table
must also be in tables. Grant only the operations needed. Use distinct aliases
and credentials for read and write access. The server administrator controls
hosts and secrets. Studio admins select aliases and inspect columns, filters
and preview rows. The user filter binds the authenticated account ID.
Saved lists are immutable. Make a named copy to change a list. Submission
validates membership against fresh data and preserves the display label.

**SQL değiştirici** accepts one parameterized INSERT, UPDATE or DELETE. Bind
form keys with @ and use @_requestId for the server-generated request ID.
Missing optional values bind NULL. Review edits are validated and calculations
are refreshed before routing. The statement editor supports templates like

```sql
INSERT INTO Tickets (RequestId, Title) VALUES (@_requestId, @subject)
UPDATE Tickets SET Title = @subject WHERE RequestId = @_requestId
DELETE FROM Tickets WHERE RequestId = @_requestId
```

Use one line per node. The grammar accepts bare or bracketed identifiers,
a list of assignments and equality predicates joined by AND. It does not
execute free-form batches. Restrict UPDATE and DELETE to a trusted scope,
preferably the immutable request ID. A form key alone is not authorization.
One affected row is required or the external transaction rolls back. Effects
of triggers and cascades are outside this check. Avoid them on targets.
Use a unique target key when possible. Put writes after all approvals.

A local intent and a unique claim per execution and node prevent automatic
replays. The external transaction and local state commit are independent.
On failure or interruption, inspect writes (pending/check), the execution
and the destination by request ID before manual reconciliation. There is
no automatic retry or distributed rollback. Prior external writes survive
a later rejection. The same request cannot be withdrawn or automatically
resubmitted once a write step is reached. A crash before claiming a parked
step can leave it waiting for operator reconciliation. Do not change a
connection alias to point at a different system during an active workflow.

## Review policies

An approval node may use an optional return button. A return requires a
reason and puts the record in the owner's personal queue. Corrections keep the
same request and history, use the pinned form version and repeat the workflow
from the start. After an external write, returns are disabled.

Use a single role for editable review fields and optional supervisor routing.
If the requester's active supervisor holds that role they have priority until
the configured deadline. Otherwise the role pool handles it. A parallel
approval uses separate roles with either the first decision or one positive
decision per role. A rejection ends the review immediately. No actor can
approve twice in the same parallel step or approve their own request. Review
roles must have enough distinct members. Parallel reviews do not support
editing or delegation. Deadlines use elapsed hours and are checked when
loading a queue. They never automatically approve or reject.

## Form studio

Select a form on a draft canvas and choose **Form tasarla**. Click or drag
a control into the central layout. The inspector edits the selected field.
Use the arrows to reorder without dragging, clone a field or undo local edits.
**Formu dene** checks test input without submitting or invoking write nodes.
Live lookups need the published form. Use **Uygula** to persist the layout.

A field may share a row on wider screens or start a named section. Visibility
can depend on an unconditional checkbox or a single-choice selection. Hiding
a field omits its value on the server. Conditional layout is presentation
logic, not an access boundary. Detail rows contain a description, positive
integer quantity and unit price with up to two decimal places. Totals are
computed in cents. Detail and multi-select values use JSON strings, subject
to the 4096-character per-field limit. The total is a display value.

### Arrange a responsive row

Open [**Satır şablonları**](screenshots/team/row-templates.png) in **Form tasarla**.
Pick a pattern such as **4 + 8**. Choose **Yeni satır ekle** to add two text
fields after the selection, then set **Alan türü** on each. To arrange existing
fields, select the first and Shift-click the last, or use **Birden fazla seç**.
Choose **Seçime uygula**. The number of adjacent fields must match the pattern
and they must share a tab and section. **Geri al** reverses the whole edit.

Use **Alan genişliği** for the base size. **Tablet genişliği** overrides it
between 480 and 767 pixels of available form width. Below 480 pixels fields
stack unless **Telefon genişliği** is set to 6 / 12. A narrow side panel can
therefore use the phone layout even on a desktop. **Kart içinde göster**
adds a border and padding. Check the three sizes with **Formu dene**.

### Choose an input control

**Araç ara** searches all five toolbox groups, including collapsed groups.
Add a control by clicking or dragging. For compatible existing fields,
**Giriş görünümü** changes the editor while keeping the underlying type.

| Control | Stored value |
| --- | --- |
| Aramalı liste | Single option or SQL lookup key. Enter selects the only matching result. |
| Etiket seçimi | Multiple choices, encoded as a JSON array string. |
| Seçim düğmeleri | One radio choice. |
| Açma kapama anahtarı | Checkbox value `yes` when on. |
| Yıldız puanı | Integer from 1 to 5. |
| Yüzde kaydırıcısı | Integer from 0 to 100. |
| Artırmalı sayı | Nonnegative number with controls to add or subtract one. |

See the same example in the [desktop portal](screenshots/team/widget-form.png)
and [phone layout](screenshots/team/widget-phone.png). Search filters the
options already loaded for that field. It never sends the search phrase
to the database. SQL lists retain the saved lookup permissions and limits.

## Reports and recovery

Admins with **Şirket raporları** see aggregate counts per published or archived
workflow version. The report contains no employee form values. Only users with
the additional **Rapor indirme** permission can download the spreadsheet CSV.
SQL writers with report access also see unresolved operation IDs.

To take a verified SQLite snapshot, provide a trusted source file and a fresh
destination in a private directory on the server. Use the same command to
restore a snapshot to another new file. For a coordinated restore, pause writes
and stop the service before switching databases.

```bash
npm run team:backup -- "$ISTRA_DB" "$HOME/company-backup.sqlite"
npm run team:backup -- "$HOME/company-backup.sqlite" "$HOME/company-restored.sqlite"
```

Compare the printed revision, account, request and execution counts. A nonzero
unresolved count requires checking external writes. The copy strips sessions,
validates database integrity, foreign keys and the workflow state, and refuses
to overwrite a file. Discard partial copies if the command fails. Keep the
original database for rollback and select the restored path with ISTRA_DB.
Protect the private backup as carefully as the service database. It includes
accounts, attachments and audit history. It cannot restore external SQL data.
Reconcile writes since the backup before restarting any workflows.

## SQL column mapper

A designer with **Veri kaynakları** and **SQL yazma** can add **SQL** to a draft
and choose a writable connection, table and operation. Map the columns to form
variables, the original submitter ID (@_ownerId) or request ID (@_requestId).
Use **SQL düzenle** to edit the generated statement and **Sütun eşleme** to read
a compatible statement back into the mapper. Changing the connection, table or
operation resets the mapping. Use **Yazmadan kontrol et** to validate identifiers,
form variables and the target schema. This check reads metadata only and cannot
guarantee write privileges, type conversion, constraints or row count. Publication
rechecks the schema. Reserved system keys cannot be defined as new form fields.

## Related tables and dependent selections

A list may use one inner join. Choose **İlişkili tablo** and the two matching
columns from the same configured connection. Keys and filter columns come
from the base table, labels from the related table. Both tables must be
allowed and all columns are validated against their live schema. Use a view
for more complex relationships. Duplicate result keys are rejected.

For a cascading list, put a single-choice or SQL list first in the form.
Use **Form alanı** on the child list and enter the earlier field's key.
For example, bind Cihazlar.Birim to the selected department code. The studio
preview omits parent filters so the designer can inspect available rows.
Publication rejects forward references, conditional parents and parents
that can be changed by a reviewer. Changing the parent clears any downstream
selections. On submission the server rechecks each parent before resolving
the next list, including when a saved draft is reopened.

**Şubem** and **Departmanım** use the signed-in account's branch and
department, never browser input. A missing profile value yields no results.
Use these filters or dedicated views to restrict access. An employee's
own choice of department is not an access control.

## Grouped conditions and path preview

The first condition can be combined with up to nine additional rules in one
group. Choose **VE** for all or **VEYA** for at least one. Single conditions
keep the original representation. Each condition event records its decision
and, for groups, each predicate result, so later reviewer edits cannot change
the recorded explanation.

Click **Akışı dene** to try the saved graph with sample values in the browser.
The preview shares the live form normalization, calculation and branch
selection logic. It assumes approval without edits and successful SQL steps.
It does not create a request, inspect staff availability, resolve live lists
or execute SQL. Provide example lookup codes manually. Apply panel changes
before testing. The publication checks still run independently.

## Work center and assignments

**Üstlen** claims a shared, single-role approval in the same revision-checked
transaction as other request actions. It records the actor without resetting
the deadline. A claimed task becomes available to the role again at expiry.
Parallel and overdue items cannot be claimed. The work center orders tasks
by deadline and separates shared, personal, due today and overdue work.
Requests can be searched by title, process name, full ID or displayed suffix.

The team work center and approval list page already-visible tasks in groups of
20. Search matches all words in the title, process, submitter, approval step,
role or request ID (including the displayed #suffix). Turkish dotted and
dotless I are interchangeable. The process picker groups workflow versions.
The home queue includes returned forms under all and personal tasks. Filtering
never grants access or searches other form fields. Pagination limits rendered
rows, not the permission-filtered HTTP state.

Opening a task from home locates its page. Filtering an open approval off
screen hides its decision controls while preserving the draft until another
task is opened or the view is left. Clear the filter to resume. The form is
disabled during submission. After a task leaves the queue, explicitly select
the next task to review it.

SQLite schema v5 adds a pins table for account-specific favorites. Stop the
server and back up the database before upgrading. Favorites follow the active
version of the same workflow family. Saved drafts retain the original version.
Only currently authorized and active entries appear on the home screen.
Draft contents load on demand and are excluded from browser storage.

## Expense tables, calculations and conditional requirements

The **Masraf bildirimi** template starts with line items, a derived numeric
total and a reason above 10,000 TRY. This is a sample threshold. Adjust it to
the organization's own policy in the studio.

To build the same rule, add **Detay tablosu**, then **Sayı**. Select the table
under **Tablo toplamı**. The resulting read-only value is available in routing
rules and parameterized SQL like any other numeric field. The server calculates
the sum in integer kuruş and rejects conflicting submitted totals.

For an optional field, use **Koşullu zorunluluk**, choose an always-visible
numeric field and enter the threshold. The field becomes mandatory only
when visible and strictly above the threshold. Values are recomputed and
validated after permitted approval edits and on resubmission. Give reviewers
access to dependent inputs if their edits could make those inputs mandatory.

## Permission change preview

In **Kullanıcılar**, select an account and edit its roles to preview grants,
revocations, affected personal assignments and direct reports. The directory
exposes assignment counts by user and role. It does not expose titles,
identifiers or field values from the underlying requests. A replacement
must share every affected role. The server repeats eligibility checks under
the workspace revision lock, invalidates prior sessions and refuses a change
that would leave a pending role unstaffed.

## Tabs and SQL autofill

Give form fields the same **Sekme** name to display them together. Unnamed
fields appear in **Genel**. Submission checks the whole form and opens the
first invalid tab. In **Veri kaynakları** select up to eight additional base
table columns. In the form studio bind a text, numeric, email or phone field
to a SQL selection under **Otomatik doldur**. Choose the option code, label
or an approved additional column. Only mapped projections are included in
the end-user options response. Users with access can inspect those columns
for every returned row. Use a scoped view to restrict data.

Saved forms retain their values. On submission and correction the server
reads the source again, verifies the selection and rebuilds the derived
fields. A conflicting supplied value blocks submission. Use **SQL verilerini
yenile** to review changes. Approval steps cannot override the projected
fields. In a local path preview enter sample values in place of live SQL.

## Configurable tables

Create a draft from **Sipariş formu** or add **Veri tablosu** in the form
studio. The existing fixed **Detay tablosu** remains available. Add, reorder
and label up to 20 columns. Keys are unique identifiers. Cells support text,
numbers, dates, checkboxes, choices, one SQL list per table, formulas and
an expandable detail table with the original line item format.
Select an SQL list and bind text or numeric columns using **SQL’den getir**.
Selecting a product fills the mapped cells in that row. **SQL listesini
getir** replaces the rows with all available options up to the table limit.
Only mapped additional columns are returned to form users.

Formulas support parentheses, literals and +, -, * and / over earlier
numeric columns. Example: units * price - discount. An empty optional
operand means zero. Decimal calculations round each formula result to two
places. Define a number field with **Tablo toplamı** to make a column sum
available for thresholds, routing and writing. Totals cover all rows
regardless of the current search, sort order or grouping. Row numbers refer
to stored order. Group totals cover the visible group.

Grant edits both on individual columns and on the approval node's grid field.
Reviewers cannot add or remove rows, change SQL cells or bypass formulas.
The server rechecks the submitted SQL rows, role permissions, locked cells,
formula outputs and aggregate totals independently of the browser.

A table holds up to 100 rows and 48,000 serialized characters. The JSON
request limit is 256 KiB. Excel download uses .xlsx with stable field keys
as headers. For imports edit the downloaded single-sheet template in place
and use plain values, ISO dates and SQL option codes. The importer rejects
spreadsheet formulas, files above 1 MiB and sheet data above 2 MiB. It
recomputes mapped columns and formulas before replacing any rows.
Nested detail values use JSON. Downloads contain the entire table.

### Write one SQL record per grid row

Use **Çalışma biçimi** to select an editable table in the SQL node. Bind
`@_rowNumber` (one-based, original row order) or `@_row_<column key>`
alongside header values. A submitted order with two rows produces two
statements. Sorting and filtering the display do not change this order.

```sql
INSERT INTO OrderLines (RequestId, LineNo, Amount)
VALUES (@_requestId, @_rowNumber, @_row_amount)
```

The server checks the final rows and recalculates formulas before writing.
For row updates and deletes include both a row parameter and a request or
owner identifier in the filter. Use a unique key in the destination, such
as (RequestId, LineNo). Missing filter values and identical repeated filter
tuples fail before execution. An empty grid fails the write. Each statement
must affect exactly one record. An error rolls back all rows in this node's
external transaction. Separate nodes and the workflow database are separate
transactions. The SQL Server batch limit here is 2,000 bound values. After a
timeout, inspect the target and the write journal before any manual retry.

### Timers and the notification center

Team schema version 6 preserves earlier audit history, supports server actors
and adds per-user read receipts. Back up the SQLite workspace before upgrade.
There is no new system login. A null audit actor is displayed as **Sistem**.

* Insert **Zamanlayıcı** on a path with one outgoing edge. It waits from 1
  to 525,600 minutes after entry, using elapsed time including weekends and
  downtime. The team server checks on startup and every 15 seconds. A
  stopped server processes overdue timers on restart. The engine uses the
  submitted snapshot and the existing SQL claim journal. The designer preview
  skips elapsed time and external writes. Cycles through SQL, timer or
  notification nodes are rejected on publication.
* **Bildirim** sends the configured text to the request owner's in-app list
  and records it on the shared timeline. Use text suitable for all participants.
  The flow continues without waiting for the owner to read the notice.
* **İş merkezim → Bildirimler** shows the latest 100 visible notices. Open
  one to refresh and go to the task or request. Receipts are account-specific.
  Notices refresh every 30 seconds while the work center is visible. No
  external email, SMS or browser push service is involved.
* A pending review has one live notice. Its default early reminder is one
  hour before the deadline or half the review window, whichever is shorter.
  Enter a different lead time in minutes on the approval node, or 0 to
  disable the early reminder. A new reminder phase becomes unread. Overdue
  notices follow the approval queue's existing delegation and role rules.
  Completed tasks leave that queue. Owners also see decisions, corrections
  requested, comments from others and failures in their updates.

### Insert steps without rewiring

In a team draft, use **Araya adım ekle** at the top of the node palette.
Choose a connection (the selected edge is preselected) and an approval,
timer, notification or authorized SQL step. A single revision replaces the
edge with two connected segments. The original source, branch label and edge
ID stay together. The editor moves downstream cards to make space in a
left-to-right diagram. Free-standing steps still use the regular palette.

### Calculate amounts across form fields

On a numeric field in **Form tasarla**, turn on **Formülle hesapla**. Insert
an earlier numeric key with a button or type it into **Alan formülü**.
For example, after a grid subtotal named `total`, define a fee field as
`total * 0,20` and a gross amount as `total + fee`. The example rate is
illustrative. You can reference earlier formulas, mapped numbers and table
sums. Names must start with a letter or underscore and may also contain
digits. Conditional fields, cycles, functions and arbitrary code are
excluded. Reordering or removing sources revalidates the design.

Use parentheses and the four arithmetic operators. Decimal literals accept
a comma or point. Expressions allow 160 characters. Numbers in expressions
allow ten integer and four fraction digits. Empty optional numeric inputs
count as zero. Division by zero and invalid totals stop submission. Results
round half up to two decimals at each field. The browser updates previews
while editing. The server derives the values again on submission and after
review edits before checking required fields, conditions and SQL bindings.

### Repeatable integration checks

* `npm run verify:concurrency` runs an isolated local HTTP server and a fresh
  in-memory workspace with 100 requests. Twelve synthetic reviewers read
  their queues and try to claim one shared task concurrently. Exactly one
  claim must succeed. Other reviewers must lose both the task and its notice.
  Latencies describe this fixture only. The command ignores the operator's
  SQL configuration. It also runs in CI.
* `npm run verify:mssql -- ReportingTest` is an opt-in live driver check.
  Use a dedicated SQL Server test alias in `ISTRA_SQL_CONFIG` with a trusted
  TLS certificate and the password in its configured environment variable.
  No customer schema is needed. The command creates only session-local
  `#IstraFlowCheck` tables, binds Turkish text and decimal values, runs
  INSERT, UPDATE and DELETE and checks a deliberate zero-row rollback.
  Separate temporary tables verify a filtered lookup with a numeric extra
  column and request presence with both existing and absent IDs. It
  never references the alias's allowed business tables. A passing check
  verifies driver behavior, not the permissions or schema of production
  targets. Ordinary tests exercise the generated batches with a stub.

### Team concurrency and polling

The team client sends the latest visible event ID with actions on an existing
request, including review, claim, delegation, comment and attachment. Under the
SQLite write lock the server accepts an older workspace revision only when
the same execution's last event still matches. All access, assignment and
form rules are checked again. A concurrent comment, vote or reassignment on
that request invalidates the action. A stale action returns HTTP 409, never
an automatic retry. Legacy clients without a marker retain revision checks.

The state endpoint issues a viewer-specific watch token. Unchanged polls
send just the token, actor ID and revision. A changed workspace, profile or
delegation deadline triggers a fresh permission-filtered state. Polling
does not replace open forms. Only the parsed database snapshot for reads
is reused. Response bodies and access decisions are never reused across
accounts.

Run `npm run verify:load` to exercise 50 simultaneous reviewers and 1,000
requests against a disposable local SQLite file. Each reviewer has 19
private tasks and 50 shared tasks. The test checks task isolation, payload
sizes, 100 notification reads and 50 independent simultaneous decisions.
Read its timing data as a local regression baseline. It does not simulate
real network latency, password hashing at login, or an external SQL server.

### Safe submission retries and workspace storage

Back up the workspace before upgrading to schema 7. A fresh team form
creates a UUID in browsers with `crypto.randomUUID` (HTTPS or localhost).
A new submission can proceed past unrelated edits. The server still checks
the current account, audience, active version, options and input. If the
response is lost, resending the same form from the open panel returns
the existing request. The server stores only the account, key, input
fingerprint and request ID in the receipt table. The receipt is committed
with the request. It prevents a second SQL write even after a restart.
Reusing that key with different data is refused. Reopening the form
creates a new key. Corrections, resubmissions from a prior request and
clients without a key retain the original revision checks. Always verify
the request list before starting over after a lost connection.

Identical graph snapshots are stored once per serialized workspace, using
exact content equality. On read, executions reference immutable historical
graphs. The live editable workflow never replaces a submitted version.
Old inline graphs remain readable and compact on the next workspace write.
The HTTP state format stays expanded and permission-filtered. Restore with
a team server supporting the backup's schema version.

The load check also submits 50 independent forms concurrently and repeats
all 50 with the original keys. It asserts unique requests, receipts and
audit counts, and reports encoded and inline JSON byte counts. These sizes
exclude SQLite metadata, files, indexes and backups.

### SQL write journal and operator reviews

Stop the service and take a verified backup before upgrading to schema 8.
This adds an append-only review history linked to the audit revision. Keep
backups private because they now also contain operator notes. Upgrading
preserves the original write records. A schema 7 server cannot open a
schema 8 file.

In **Şirket raporları**, select **SQL işlemleri** and search by request ID,
displayed suffix, process, step, connection, table or operation. Choose the
status filter to browse reviewed records and successful writes. On a phone,
tap a row to view the details and **Listeye dön** to return.

Both reports and SQL write permissions are required. The journal includes
the workflow version, SQL step, connection alias, target table, operation,
request identifier and start time. They come from the recorded step without
connecting to the target. It does not return statements, parameters, form
values or driver messages. Use the request ID to check the destination
independently. Do not put customer data or secrets into review notes.

* A parked SQL step without a claim is listed as unclaimed. A pending claim
  has no recorded result. Both permit notes only, as the operation may still
  be running. A persistently parked or pending step needs investigation.
* After an indeterminate outcome (check), verify the effect of the operation
  in the destination, including every expected row. Record either applied or
  not applied, with a mandatory note. If uncertain, add a note and leave it
  open. A new note can reopen a reviewed case. Each entry records the
  reviewer, decision, observed status and time. Earlier entries are retained.
* Successful writes are read-only. Review actions never retry SQL, change
  the original write status, restart the workflow or turn a failed request
  into an approval. Resolve business consequences separately.

GET /api/reports/writes supports filter (open, reviewed, completed or all),
query and 1-based page. Each page has at most 20 entries. POST to the
same path checks the actor, request, execution, node, observed status,
start time and latest review revision in a write transaction. A stale edit
returns 409. GET /api/reports continues to return up to 100 open summaries
with a separate openWrites count. Backups use the same open definition.
The aggregate CSV excludes all journal details and notes.

**Hedefte ara** is an optional read-only presence check for open, indeterminate
writes. The administrator must also have **Veri kaynakları** permission. The
original INSERT must bind exactly one column to @_requestId, or the original
UPDATE or DELETE must use that parameter in exactly one WHERE predicate.
The server derives the target and key from the recorded step, checks the
current connection and writable table allowlist, and binds the stored request
ID. This never accepts a custom query, connection, table or search value.
Grant SELECT on the request key column to the configured account only if
using this feature. Keep connection aliases stable across workflow versions.

POST /api/reports/writes/inspect checks the current session and review both
before and after the read. It returns only a timestamp, matching row count
and overflow flag (over 100). No data cells, counts or diagnostic results
are stored by the check. Existing rows, additional WHERE conditions and
replica lag can all make the count inconclusive. The query inspects only the
request identifier, not the contents, affected rows or transaction outcome.
It never chooses a review result or bypasses manual verification.

### Form rules and dependent table choices

Search the form toolbox, then drag a control above or below an existing
field. Use the arrow buttons for keyboard placement. Redo is available
until the next edit. **Tekli seçim** uses radio buttons and **Web adresi**
validates HTTP(S) addresses without embedded credentials.

Visibility and approval edit conditions support checkbox state, choice
equality or inequality and numeric comparisons. Use an unconditional input
as the controller. An approval edit condition further restricts the fields
enabled on the approval node. The server checks the incoming values before
any edits and rejects attempts to remove a locked field by hiding it.

For a cascading table, create a SQL list with the filter column selected
as an extra column. Use a dedicated list for the table. Add a required,
non-reviewable choice column before the SQL column. In **Satır filtresi**
pick that choice and map **SQL filtre sütunu**. The server combines the
saved restrictions with a parameterized equality comparison per distinct
allowed choice. Up to 16 distinct filter values are queried per form.
Changing a parent cell clears its dependent selection and recalculates
mapped cells in that row. Excel imports and final submissions also resolve
the scoped options. Bulk list replacement is unavailable on scoped grids.

### Reusing steps and assigning approvals

In a draft, use **Araya adım ekle** on an edge after the form. **Alt süreç
ekle** lists published versions from other process families containing a
linear chain of up to 32 approvals, timers and notifications. The designer
can preview the steps before inserting them. This copies the chosen version
into the draft with fresh IDs. The parent form, request and timeline remain
the only ones. Subsequent publication or archival of the source has no
effect on this copy. SQL, branches and field edit grants are excluded.
Set any required edit permissions explicitly on the new steps.

A single approval can prefer the applicant's supervisor, branch or department.
For branch and department matching the system assigns the active eligible
role holder with the fewest personal tasks, breaking ties by login. A blank
profile, no match or missing supervisor leaves the role pool responsible.
The assignment is recorded once at entry. The usual overdue fallback applies.

A parallel approval can require all roles, the first decision or a minimum
number of approvals. Each vote uses one distinct actor and one outstanding
role. A rejection ends the request immediately. Parallel approval does not
allow personal assignment or field editing.

### Company performance and scheduled email

The company report includes the last seven calendar days in Europe/Istanbul.
Select a date to compare submissions with final approval and rejection counts
on that day, even when the application started earlier. Open, failed and
cancelled cases do not count as decisions. The role chart counts outstanding
role slots. A parallel step can appear under several roles until its voting
rule is satisfied. The late filter keeps the totals of roles with overdue
tasks. No form values or individual names are included. The CSV columns
are unchanged.

**Upgrade**. Stop the service and make a verified, private backup before
upgrading a workspace to schema 10. The schema 9 migration adds a mail delivery
journal even when mail is disabled. Older servers cannot open this database.
Restore the earlier backup if rolling back. Keep mail disabled during recovery
until the restore boundary has been checked for possible duplicate messages.

**Opt-in SMTP**. No mail is sent by default. To enable the minute worker,
store a protected JSON file outside the repository and web root. Set
`ISTRA_MAIL_CONFIG` to its absolute path and `ISTRA_SMTP_PASSWORD` to the
SMTP password via the service secret manager. Restart after changes. Example
with placeholder values only:

```json
{
  "host": "smtp.example.org",
  "port": 465,
  "username": "service@example.org",
  "from": "service@example.org",
  "portal": "https://portal.example.org/",
  "since": "2027-01-01T09:00:00+03:00",
  "recipients": [
    {"userId": "replace-with-stable-id", "email": "reviewer@example.org"}
  ]
}
```

Use verified addresses and account IDs from the administrator staff directory
(`GET /api/staff`), never login names. Keep one entry per account, up to 500.
Use the actual activation timestamp for `since` to avoid historical notices.
Port 465 uses implicit TLS. Other ports require STARTTLS. Both verify the
certificate. Supply the root CA through Node's trust store if necessary.

At startup and every minute the worker rechecks access, unread state and the
latest 100 visible notices. It sends one plain-text summary per account with
new notice counts and an HTTPS portal link. No request titles, identifiers,
comments, form data or SQL are sent. Assignment, reminder and overdue stages
have independent receipts. Email does not mark portal notices as read.

Administrators with reports and accounts permissions see aggregate batch
counts after the first attempt. **Accepted** means SMTP acceptance, not inbox
delivery. For a stale sending batch or a check result compare the timestamps
and account with the SMTP provider's logs. There is no automatic retry after
an uncertain outcome. A read-only check on the workspace is:

```sql
SELECT batch, user_id, claimed_at, status, COUNT(*) AS notices
FROM mail_deliveries WHERE status IN ('sending','check')
GROUP BY batch, user_id, claimed_at, status ORDER BY claimed_at DESC;
```

### Checking schema changes

Under **Veri kaynakları**, choose a connection and table, then click
**Tablo kullanımını denetle**. The server retrieves only the table's current
column metadata. It checks saved lists, including filters, extra columns and
both sides of joins. An administrator who also has design and SQL write
access can see references in currently published SQL steps, including
predicate columns and changes to the application write allowlist.

This on-demand report checks one table at a time. Repeat it for the other
side of a join. It does not check types, database privileges, business
records, drafts or historical snapshots. It never sends form contents or
SQL statements to the browser. No mutation is performed by this operation.

For isolated SQL Server testing, define a separate test alias in a private
configuration file. A placeholder table name is sufficient. The temporary
table verification never queries it. Example for a dedicated test host:

```json
[{
  "driver": "mssql", "id": "ReportingTest",
  "host": "sql-test.example.org", "database": "IntegrationTest",
  "username": "workflow_pilot", "passwordVariable": "ISTRA_PILOT_PASSWORD",
  "tables": ["PilotPlaceholder"], "writable": []
}]
```

Set `ISTRA_SQL_CONFIG` to that file in the test process only, inject
`ISTRA_PILOT_PASSWORD` from the secret manager, and run
`npm run verify:mssql -- ReportingTest`. The test requires a trusted server
certificate and a login that can create session-local temporary tables.
Do not pass credentials in arguments or enable this alias in the team service.

The check also refreshes the source editor's column list. If a mapped
column disappeared, the editor preserves its name, disables preview and
save, and marks the missing selection. Replace the missing mapping or
remove an obsolete extra column explicitly. This does not change any
previously published workflow.

## Studio tools and team operations

Use the team build and a dedicated database. Back up the database before
starting the updated service. Schema 10 adds draft history, outbound delivery
receipts, scheduled forms, leave plans and personal dashboards. A server with
an older schema requires the corresponding backup. Active plans contain form
values and dashboards store filter text. Protect these files as company data.

### Draft editing and rehearsal

In **Akış Tasarımı**, choose a draft. The layout tool arranges steps in
columns. Select a step other than Start and use the copy and paste buttons
or Ctrl/Cmd+C and Ctrl/Cmd+V. Paste duplicates the selected source step as
currently saved in this draft, with new identifiers and no edges. Reconnect
the copy and check its conditions, variable references and data mappings.
Apply local edits in the inspector before using these tools.

Ctrl/Cmd+Z undoes a saved draft edit. Ctrl/Cmd+Shift+Z or Ctrl+Y redoes it.
History retains the last 25 changes by the latest editor. A divergent edit
drops redo history. A different editor's change or publication closes the
previous history. **Akışı dene** evaluates the saved graph with sample inputs.
After the first run, changing input updates the path. Step through it or play
the sequence. Select alternative exits to check failure handling. A rehearsal
does not submit requests, send messages or contact SQL or HTTP services.
Reads pause at the query unless a configured alternative is selected.
[View a rehearsal](screenshots/team/rehearsal.png).

### Outbound REST and webhooks

An operator can set `ISTRA_HTTP_CONFIG` to the absolute path of a protected
JSON file outside the repository and web root. For containers mount the
file read-only and use its container path. With no file there are no targets.
The following example uses non-routable sample destinations.

```json
[
  {
    "id": "production_event",
    "url": "https://events.example.invalid/production",
    "method": "POST",
    "webhook": true,
    "bearerVariable": "PRODUCTION_EVENT_TOKEN",
    "fields": ["subject"]
  },
  {
    "id": "inventory_update",
    "url": "https://inventory.example.invalid/requests",
    "method": "PATCH",
    "fields": ["subject", "quantity"]
  }
]
```

Provide the optional bearer credential through the named server environment
variable. Keep endpoint IDs stable and unique. Existing versions resolve IDs
against the current file at run time. Give a changed destination a new ID.
Only authorize trusted HTTPS endpoints. GET sends selected fields as query
parameters, which can appear in access logs. POST, PUT, PATCH and DELETE send
a JSON object. A webhook uses POST with `event` set to `workflow.step`,
`requestId`, `entry` and a `data` object containing the selected values.

A designer needs design, data sources and write privileges. Add a process
operation, select **REST API / Webhook**, choose an alias and select permitted
form keys. Restricted fields cannot be published for delivery. The server
uses the latest saved form values. It follows the normal exit for HTTP 2xx.
Connect a second exit and select it in **Hata olursa** to route failures for
review. With no failure exit the request fails. Response bodies are discarded.
The worker blocks redirects and times out after 10 seconds. Each step entry
has a durable claim and an `Idempotency-Key` header. An interrupted attempt
with unknown outcome is never retried automatically. Check the receiver
before any manual recovery. A failure branch should lead to review when a
call might already have changed external data.

### ERP purchase order pilot

Back up the stopped Team database before upgrading. Opening it upgrades schema
11 to 12 and adds a nullable order reference to `deliveries`. Restore the backup
with the previous release if reverting. Reconcile orders created after the backup
with the receiving system before restarting work.

Use the HTTP configuration above and add this object to its array. Store the
token in the service environment. Keep it out of the JSON and browser. Only
grant the token permission to create orders on the intended system.

```json
{
  "id": "purchase_orders",
  "operation": "purchaseOrder",
  "url": "https://erp.example.invalid/orders",
  "method": "POST",
  "bearerVariable": "ERP_ORDER_TOKEN",
  "fields": ["product", "quantity", "unitPrice"]
}
```

In a draft of the purchase workflow, insert a process operation on the link
from the final approval to the end. Select **REST API / Webhook**, then
**ERP siparişi / purchase_orders**. The three fields are locked. Use required,
unrestricted fields named `product` (text), `quantity` and `unitPrice` (numbers).
Each branch that should send an order needs its own step. In the sample workflow
these are the low-value manager exit and the high-value finance exit. A branch
without the step finishes without sending anything.

The receiver must support this contract or use an adapter. Configure the currency
and supplier on the receiving side for this single-item pilot. Use a sandbox first.

- Accept an authenticated HTTPS POST with JSON such as
  `{"requestId":"example-123","product":"Kablo","quantity":2,"unitPrice":3}`.
  The approved product must contain 1–256 characters, quantity must be a positive
  integer and unit price must be positive and at most 1 trillion.
- Enforce uniqueness on the `Idempotency-Key` header (`purchase-<requestId>`)
  in the ERP transaction too. Never use another generic endpoint for the same order.
- Confirm creation with HTTP 200 or 201 and an `X-Order-Id` response header such
  as `PO-42`. Use 1–64 ASCII letters, digits, dots, underscores or hyphens, starting
  with a letter or digit. Send only a reference safe for request participants.
  Response bodies are ignored.
- Inspect the request history for the reference. For a timeout (10 seconds),
  pending response, missing reference or other failure, the workflow stops.
  Check the ERP using the request ID before taking manual action. A new request
  gets a new key. The original delivery is never automatically resent.

The SQLite journal records the key, execution, node, start time, delivery status,
HTTP code and confirmed reference. A crashed worker leaves a claim which becomes
uncertain on processing after 60 seconds. Never delete a claim to force a retry.
Run `node --test server/operations.test.ts` for the offline receiver checks.

### Scheduled starts

Open a published form in the user portal, enter the values and enable
**Zamanlayarak başlat**. The browser converts local time to an instant.
Choose one run, every 24 hours or every 168 hours. The first run must be in
the next two years. Each owner can have 50 active plans. The server checks
every 15 seconds, coalesces missed runs into one and keeps the original UTC
cadence. A plan targets its original version. At each run it rechecks the
owner, audience, form rules and SQL options. If validation fails it stops
the plan. Review or cancel plans under **İş merkezim → Zamanlanmış süreçlerim**.
Cancelling a plan leaves requests already opened in place.

[View a scheduled start](screenshots/team/plan-request.png)

### Organization and leave

With account management permission, use **Kullanıcılar** to search the
organization tree, open accounts, edit one row in the permission matrix
or schedule coverage. The existing account protections apply and a permission
change closes the affected user's sessions. Use the account editor to change
the primary manager, transfer work or change administrator status.

Leave dates include the last day in Türkiye time. Choose two active users
with a shared approval role. Coverage applies only to individually assigned
tasks of that role, including new assignments during the period. Shared
queues, parallel approvals, original deadlines and the ban on self-approval
remain in force. Overlapping leave and onward coverage are blocked. Ending
or cancelling a plan returns unfinished covered tasks to the original
eligible assignee. History records each change.

[View the permission matrix](screenshots/team/role-matrix.png) ·
[View a leave plan](screenshots/team/absence.png)

### Personal dashboards and SQL reports

Open **Şirket raporları → Pano ve SQL raporları**. Each reporting account
can save up to 12 cards and reorder them by drag handle or arrow button.
**Yeni rapor** offers a table, KPI or bar chart. Choose columns in order,
a text filter, source ordering and optionally a group and count, sum or
average. Calculations ignore empty numeric cells and round to four decimals.
The process summary has one row per process version.

SQL reports require the data sources permission as well. Use an existing
read-only SQL list with explicit exposed columns. The server applies its
profile filters and row limit first. Report filters, ordering and aggregates
operate on those returned rows, up to 500. Lists that need a parent selection
are excluded. A report on a limited list cannot establish a full-database
total. For full totals expose a suitable aggregate view through the SQL
configuration. Preview the report, then save it to the personal board.
The export permission adds Excel and PDF to each card. Downloads run the
query again and may include newer data. Excel treats user text as literal
strings. PDF includes Turkish glyphs, repeated column headings and row numbers.

[View a webhook step](screenshots/team/webhook-step.png) ·
[View the report editor](screenshots/team/report-editor.png) ·
[View the personal board](screenshots/team/personal-board.png)

Run `npm test`, `npm run team:build` and `npm run verify:team`. The dedicated
browser checks in `scripts/verify-operations.mjs` use a temporary workspace
and the built-in stock list. Server tests use a simulated HTTP receiver.

## Form capture, documents and pivot reports

**Upgrade to schema 11.** Stop the team server and take a private, verified
backup before upgrading. Run `npm ci` with Node 24 and rebuild the team client.
Opening the database adds a table for binary form uploads and an owner index.
Backups contain uploaded documents and signature strokes. Keep them private.
Restore the earlier backup to roll back the schema.

### Collect a service record

1. In a draft form, add **Barkod ve QR okuyucu**, **Dosya ve PDF** or
   **El imzası** under **Saha ve belge**. Mark fields as required where needed.
   Authorize approval edits on the relevant step.
2. Scan with the camera on HTTPS or localhost, select a PNG, JPEG or WebP
   image up to 10 MiB, use a keyboard scanner or enter the code manually.
   Decoding runs locally. Only the resulting single line of text is saved.
3. Choose one PDF, PNG or JPEG per attachment field, up to 1 MiB. The form
   designer uses a temporary local preview. A real form uploads immediately,
   before submission. The server checks extension, file signature, size and
   owner, with a limit of 60 uploads per account per hour. Uploads remain in
   the database even if the form is abandoned or the file is replaced.
   Plan storage and retention accordingly. Use a malware scanning process
   before accepting untrusted uploads. File type checks alone cannot establish
   that an attachment is safe.
4. The uploader and users who can see the corresponding attachment in a
   request can preview or download it. The PDF viewer renders one page at
   a time. Use unencrypted PDFs. The handwritten mark stores bounded drawing
   coordinates. It provides a visual acknowledgment and offers no identity
   verification or qualified electronic signature.
5. In a grid, change a column to **Alt tablo** and enable **Özel alt tablo**.
   Configure up to 20 child columns using text, numbers, dates, checkboxes,
   choices and formulas. Child rows inherit the parent detail column's access.
   Each child grid supports 100 rows within 16,000 characters and the whole
   parent grid must fit in 48,000 characters. Existing fixed line items remain
   available with the option disabled.

### Design and print a document

In the draft toolbar, choose **Belge tasarla**. Drag fields, headings, text,
dividers and request information onto the page or select an item to append
it. Use the arrows to reorder blocks. Check **Yarım** on adjacent blocks to
place them side by side. Preview and save up to 60 blocks before publishing.
Remove references to deleted fields before publishing again.

Each submission keeps its layout with the workflow snapshot. Open **Belge
önizle** from the request or approval and use **Yazdır / PDF** for an A4 copy
of saved values. Save pending edits before printing. The copy shows visible
fields, signatures, detail rows and an attachment indicator. Download the
original attachment separately. A workflow without a custom layout uses
all visible fields in form order.

### Run a parameterized pivot

Under **Şirket raporları → Pano ve SQL raporları**, create a report on a saved
independent SQL list. Existing report, source and export permissions apply.
Each report accepts up to four parameters on exposed columns. Give each one
a label and comparison, then set a default or require a value at run time.
User values are bound alongside the source's profile constraints before
its row limit. Database type and collation determine comparisons. The ordinary
contains filter and aggregation apply to the returned sample. Runtime values
stay in the current card until it is reloaded. Only configured defaults persist.

Choose **Pivot tablo**, two different axes and a count, sum or average.
The table supports up to 20 distinct column values. Narrow the query if
there are more. Row, column and overall averages use the underlying numeric
values. The Excel and PDF actions re-run the authorized query with the applied
parameters, so later source changes may affect downloads.

See the [layout editor](screenshots/team/document-layout.png),
[completed service form](screenshots/team/document-preview.png) and
[stock pivot](screenshots/team/pivot-table.png) with synthetic data.
Run `CHROMIUM_PATH=/usr/bin/chromium node scripts/verify-documents.mjs`
after the team build to replay this example in a temporary workspace.

## Personal Kanban and deadline calendar

Open **İş merkezim** and choose **Liste**, **Kanban** or **Takvim** under
**Bekleyen işlerim**. The same queue, process and search filters apply across
views. The board and calendar use all matches across list pages. Access stays
scoped to the current account.

- **Kanban** groups shared, assigned, overdue and returned tasks. Drag the
  handle of a shared task to **Bana atanan** or select **Üstlen**. The server
  rechecks the active assignment, role and deadline. Parallel approvals and
  expired tasks cannot be claimed. A claim preserves the original due time
  and writes a history event. Open **İşleme al** to make a decision.
- **Takvim** counts approvals on their local due date. The number beside the
  month counts work due that month. Choose a day to open its agenda or use
  **Son tarihe git** to jump across months. Returned requests have no approval
  deadline and appear separately for their owner. Switching views, selecting
  a day and navigating months leave the workflow untouched.

Examples with a synthetic request include the [personal board](screenshots/team/work-board.png),
[monthly agenda](screenshots/team/work-calendar.png) and [mobile calendar](screenshots/team/calendar-mobile.png).

## English workflow captions

The Team designer supports optional English captions for each workflow version.
Open **Form tasarla**, select a field and expand **İngilizce metinler**. Enter
a label, help text or placeholder. Use **Formu dene** and switch **İngilizce
önizleme** on to compare the form without changing the test values. Set column
headings in the grid editor, including child columns. Button events have their
own English caption.

In an approval node expand **İngilizce karar adları**. A return translation
only appears when the original return action is enabled. Each custom action
has its own English caption. Give each decision a distinct name in both
languages. Save and publish the draft to apply it to new submissions.

Choose **English (preview)** on the sign-in screen or open the team URL with
`?lang=en`. Missing captions use the original wording. Standard approve and
reject actions use their built-in defaults. Existing workflow snapshots,
choice values, identifiers, permissions and audit records keep their original
meaning. The English preview does not translate user-entered values,
free-form messages or the entire management interface.

Compare the [designer](screenshots/team/caption-designer.png),
[English request form](screenshots/team/caption-form.png) and
[approval actions](screenshots/team/caption-approval.png) for the same sample workflow.

## Microsoft Entra sign-in

The [Microsoft login button](screenshots/team/entra.png) is optional for the single-process Team server. The public demo does not connect to a directory.

1. Keep a tested, unmapped local administrator for recovery. Create the staff accounts and assign their roles in IstraFlow. Copy each local ID from the user details panel.
2. Register a single-tenant Web application in Microsoft Entra ID. Use the exact redirect URI `https://team.example.org/api/entra/callback`, replacing the host with your own. Configure the ID token to include security group object IDs in `groups`. The server requests `openid profile`.
3. Store a file such as `/etc/istraflow/istra-entra.json` outside the repository, readable only by the service. Replace all example IDs. Use the directory tenant ID, application client ID, local IstraFlow user ID, directory user object ID and allowed group object IDs respectively.

```json
{
  "tenantId": "11111111-1111-4111-8111-111111111111",
  "clientId": "22222222-2222-4222-8222-222222222222",
  "origin": "https://team.example.org",
  "mappings": [{
    "userId": "33333333-3333-4333-8333-333333333333",
    "objectId": "44444444-4444-4444-8444-444444444444",
    "groups": ["55555555-5555-4555-8555-555555555555"]
  }]
}
```

4. Serve the app at the root of the HTTPS origin without a trailing slash. Redact callback query strings from access logs. Set `ISTRA_SECURE=1`, point `ISTRA_ENTRA_CONFIG` at the file and inject the client secret **value** as `ISTRA_ENTRA_SECRET` using the server's secret store. Never put it in the JSON, browser settings or source control. Restart the server.
5. Test a permitted user and a user outside the allowed groups. Verify the task list and admin screens match local permissions. Existing local password activation prompts still apply. Test the emergency administrator separately.

Each active account must match one unique directory user and at least one listed group. Missing or oversized group claims are denied. There is no Graph lookup, automatic provisioning or role import. Mapped users cannot sign in with local passwords. Unmapped users retain local sign-in.

Login attempts expire after five minutes. Sessions last one hour and require a new login after a server restart. Group membership is checked at sign-in. Disable the local account for immediate revocation. Signing out of IstraFlow leaves the Microsoft session intact.

Restart after changes. Removing a mapping restores local password access, so disable departing users first. To revert to local sign-in, remove both Entra variables and restart after reviewing local passwords. Keep secure cookies enabled.

## Incoming email review

Phase 11 uses one trusted mailbox relay per Team instance. The relay reads
the mailbox and calls a webhook. IstraFlow does not poll IMAP, download
attachments or interpret email as a decision. Outbound SMTP is independent.

1. Back up the stopped database before opening it with this release. Schema
   13 adds the incoming mail queue. Restore the backup to revert.
2. Publish a general process with an approval step. Keep the editable text
   field `subject` and textarea `description`. Choose a requester allowed to
   start it. Copy their ID from user details. To locate the published version
   ID, run this from the project directory on the upgraded server with the
   same `ISTRA_DB` setting as the Team service.

   ```sh
   node --input-type=module -e "import {openDatabase,readWorkspace} from './server/database.ts'; const db=openDatabase(); console.table(readWorkspace(db).state.workflows.filter(w=>!w.lifecycle||w.lifecycle==='active').map(({name,id})=>({name,id}))); db.close()"
   ```

3. Set all four service variables and restart. Omit all four to disable new
   deliveries. Review pending drafts before retiring the workflow or changing
   the assigned user. Drafts stay bound to their original user and version.

   | Variable | Value |
   | --- | --- |
   | `ISTRA_INBOX_ADDRESS` | Monitored mailbox, e.g. review@example.org |
   | `ISTRA_INBOX_USER` | IstraFlow requester UUID |
   | `ISTRA_INBOX_WORKFLOW` | Published workflow version ID |
   | `ISTRA_INBOX_TOKEN` | Unique high-entropy secret, 32–256 printable ASCII characters without spaces |

4. In a trusted relay such as Power Automate, trigger on new messages in the
   monitored inbox, convert HTML to plain text and POST the following JSON
   to `https://team.example.org/api/mail/incoming`. Set `Content-Type` to
   `application/json`, `X-Istra` to `1` and `Authorization` to `Bearer <token>`.
   Use the actual monitored mailbox for `to` and a stable Internet Message-ID
   for retries. Build a JSON object with the relay's serializer. Keep the secret
   in a secret store, mask relay logs and restrict the route to the relay at
   the HTTPS proxy. Apply rate limits and spam filtering before forwarding.

   ```json
   {
     "to": "review@example.org",
     "from": "sender@example.org",
     "messageId": "<123@example.org>",
     "subject": "Maintenance request",
     "text": "Please inspect the conveyor."
   }
   ```

The relay receives HTTP 204 for accepted and repeated deliveries. A 401 indicates
invalid authentication, 403 can indicate an inactive requester or missing header,
404 indicates disabled intake and 422 indicates invalid fields or workflow setup.
Use bare addresses, a single-line subject of 1–200 characters, a Message-ID of
1–512 printable ASCII characters without spaces and plain text up to 8,000
characters. Route unsupported mail to manual review. Do not forward extra fields.

The signed-in requester sees up to 50 oldest eligible drafts in **İş merkezim**
under [E-posta taslakları](screenshots/team/mail-review.png). The list refreshes on focus and every minute.
Choose **İletiyi incele**, verify the sender independently and edit the form.
Closing the form keeps the original message. **Talebi Oluştur** submits through
the regular workflow. **Kaldır** then **Taslağı sil** discards the draft.
Both actions clear the queue copy of sender, subject and text. The database keeps
a mailbox/message digest, routing IDs, timestamps and any linked request ID.
Submitted form values remain in the request. Apply appropriate backup retention.

Run `node --test server/incoming.test.ts` and, after building Team,
`node scripts/verify-incoming.mjs` to exercise the flow without a real mailbox.

## Process packages

Transfer one workflow definition between Team installations. Open **Akış
tasarımı** and choose **Süreç paketi** in the toolbar.
[View the mapping dialog](screenshots/team/packages.png).

1. Select a configured workflow and click **Paketi indir**. Export requires
   design and export permissions. SQL lookups require source access. SQL writes
   and HTTP operations also require write access.
2. Inspect the JSON before sharing. It includes the graph, layout, field rules,
   translations, role names, audience restrictions, printable template and
   configured statements. It excludes accounts, requests, attachments,
   execution history, lookup definitions and server connection settings.
   Remove sensitive literals from user-authored text, labels or rules before
   exporting. The file is neither encrypted nor signed.
3. On the destination, provision the needed roles, saved lists, writable
   connections, HTTP aliases and child workflows first. Import child processes
   separately and publish them before mapping parent branches.
4. Choose **Paket yükle**. Supply a unique process name and explicitly select
   each local equivalent, even when names match. Preview does not change the
   workspace. If a choice is missing, provision it and load the file again.
   The server checks mappings and permissions again when saving.
5. Choose **Taslak olarak içe aktar**. This creates an independent version 1
   draft and an audit entry. Existing versions remain unchanged. Check the
   audience, branch and department strings, form visibility, SQL, target
   aliases and child mappings. Test the routes before an authorized publisher
   selects **Yayımla**. Import alone never runs a workflow.

Version 1 accepts up to 200 KB of JSON, 200 nodes and 500 edges. Complete any
unfinished node settings and resolve workflow errors before transfer.
Run `node --test server/packages.test.ts` for cross-database checks and
`node scripts/verify-packages.mjs` after a Team build for the browser flow.
