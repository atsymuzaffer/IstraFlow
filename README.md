<p align="center"><img src="docs/design/assets/istraflow-readme-banner.svg" width="580" alt="IstraFlow"></p>

[![Verify IstraFlow](https://github.com/atsymuzaffer/IstraFlow/actions/workflows/verify.yml/badge.svg?branch=main)](https://github.com/atsymuzaffer/IstraFlow/actions/workflows/verify.yml)
[![License MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[**Türkçe**](README.tr.md) · [Live demo](https://istraflow.vercel.app/) · [Team setup](#run-locally) · [Releases](https://github.com/atsymuzaffer/IstraFlow/releases)

# Visual workflows for requests and approvals

IstraFlow lets teams design a form, route a request through conditional approvals and see who made each decision. For example, a maintenance team can require a fault description only for urgent requests, collect a machine code and repair dates, then send the job to a manager for review.

![A purchase request branches by amount into manager and finance reviews](docs/screenshots/team/designer.png)

The [team pilot](docs/team.md#form-capture-documents-and-pivot-reports) supports barcode and QR capture, handwritten marks, PDF previews, nested grids, printable documents and parameterized pivot reports.

Move forms, rules and approval flows between installations using [Team process packages](docs/team.md#process-packages).

The [mailbox relay](docs/team.md#incoming-email-review) turns incoming messages into private drafts for review before submission.

Team workflows can [send approved purchase orders to an ERP](docs/team.md#erp-purchase-order-pilot) and record the returned order number.

Administrators can enable [Microsoft Entra sign-in](docs/team.md#microsoft-entra-sign-in) for selected team accounts.

## Choose a starting point

| | Browser demo | Team pilot |
|---|---|---|
| Best for | Exploring a purchase approval | Testing your own processes with colleagues |
| Identity | Switch between sample personas | Individual accounts and permissions |
| Storage | Local to this browser | Single shared SQLite workspace |
| Start | [Open the demo](https://istraflow.vercel.app/) or run `npm run dev` | [Provision accounts and start the server](#run-locally) |

The hosted demo uses sample data. To try it, open **Talepler → Yeni Talep**, submit a purchase, switch to the manager and open **Onaylar**. A purchase of ₺10,000 or more also goes to finance. Return to **Talepler** to read the decision history. [Turkish walkthrough](docs/demo-klavuzu.md)

## Build a process in the team pilot

1. **Design the form.** Arrange fields on a 12-column grid, resize a selection, group fields into tabs and sections, then preview a phone or tablet layout. Combine conditional requirements, formulas, line items and SQL-backed choices.
2. **Publish a version.** Test a route before publishing. Each submission keeps a snapshot of its workflow. Reuse a linear series of review, timer and notification steps from a published process.
3. **Review the work.** Assign parallel reviews, require a quorum or accept the first response. Reviewers can edit permitted fields, return work for correction or reject with a reason.
4. **Connect and monitor.** Configure SQL sources on the server, bind form fields to parameters, and review failed writes. Track pending work, overdue decisions and approval times. SMTP summaries are opt-in.

[Studio and operations guide](docs/team.md#studio-tools-and-team-operations) · [Route rehearsal](docs/screenshots/team/rehearsal.png) · [SQL report editor](docs/screenshots/team/report-editor.png) · [Personal dashboard](docs/screenshots/team/personal-board.png)

For a purchasing process that starts warehouse and production requests, see the [connected processes walkthrough](docs/team.md#connected-processes-in-the-team-pilot).

![Selecting two fields and setting their shared width in the form studio](docs/screenshots/team/studio-layout.png)

| Requester | Reviewer |
|---|---|
| [![Maintenance request with a date range and machine code](docs/screenshots/team/studio-request.png)](docs/screenshots/team/studio-request.png) | [![Manager reviewing the submitted values and history](docs/screenshots/team/studio-approval.png)](docs/screenshots/team/studio-approval.png) |

[Mobile layout](docs/screenshots/team/studio-mobile.png) · [Input masks](docs/screenshots/team/studio-mask.png) · [Order grid](docs/screenshots/team/order-grid.png) · [Company reports](docs/screenshots/team/performance.png)

## Run locally

**Start Team for the admin screens and user portal.** If you see “Demo personaları” in the lower left, you are running the browser demo. Stop it with `Ctrl+C`.

Install Git, Node.js 24 and npm. Clone the repository once. If you already have it, skip this step and open the existing `IstraFlow` directory.

```sh
git clone https://github.com/atsymuzaffer/IstraFlow.git
cd IstraFlow
```

### Team setup

Run these commands on first setup and after updating the code.

```sh
npm ci
npm run team:build
```

**First administrator** — Use only the block for your terminal. Choose a unique password of 12–256 characters. If your database already has an `admin` account, skip to startup.

#### Windows CMD

Paste this single line into CMD. PowerShell prompts for a hidden password.

```cmd
powershell -NoProfile -Command "$p=Read-Host 'Admin password' -AsSecureString; $OutputEncoding=[Text.UTF8Encoding]::new($false); [Net.NetworkCredential]::new('', $p).Password | node server/user.ts admin 'Local Admin' Admin"
```

#### Bash (Linux / macOS)

```bash
read -rs -p 'Admin password: ' password
printf '%s' "$password" | npm run team:user -- admin "Local Admin" Admin
unset password
```

### Start Team

Run this from the project directory each time. The database defaults to `istra.sqlite` in that directory. If you previously set `ISTRA_DB`, keep the same path for account creation and every server start.

```sh
npm run team:start
```

Keep the terminal open. **[Open the Team sign-in page](http://127.0.0.1:3100)** and sign in as `admin`. Create separate Requester, Manager and Finance Manager accounts under **Kullanıcılar**. Sign in as the requester to see the work center. See the [operations guide](docs/team.md) for Docker, backups, SQL sources and access controls.

### Browser demo

To try the demo alone, run `npm ci` followed by `npm run dev` in the project directory. Open the URL printed by Vite (usually port 5173 or 5174). Demo data stays in the browser and does not transfer automatically to Team.

**Deployment scope.** The team pilot runs in one process with a single workspace. Keep it private. Test migrations against a backup and use isolated data for integration trials. Read [Security](SECURITY.md) before connecting external systems.

## Development

React and TypeScript render the form and React Flow canvas. [Domain code](src/domain) implements validation and execution. The [team server](server) handles sessions, authorization, storage and integrations. The demo builds separately with Vite.

```sh
npm test
npm run lint
npm run build
npm run team:build
npm run verify:team
```

The browser suite needs Chrome or Chromium. See [Contributing](CONTRIBUTING.md) for the demo suite and pull request checklist. [Change history](CHANGELOG.md) · [Design system](DESIGN.md) · [Original MVP specification](docs/specs/istraflow-mvp-spec.md)

## License and authorship

[MIT](LICENSE) © 2026 Muzaffer Atasoy. See [third-party notices](THIRD_PARTY_NOTICES.md). The author designed and reviewed IstraFlow with AI-assisted implementation.
