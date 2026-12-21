# First deliverable is a frontend-only demo slice

IstraFlow's first buildable slice is a React SPA with a simulated, in-memory execution engine: no backend, authentication, or database. The demo's value is the visual Workflow designer plus a working submit → condition-route → approve/reject → tracking loop, all of which run client-side inside the short bootcamp delivery window. Persistence is localStorage only. The execution engine sits behind an API-shaped service layer so the real backend can replace it without rewriting the UI. Role-based inbox filtering is simulated with a persona switcher (see GLOSSARY.md) until real authentication exists.

## Considered Options

- **Full stack in one pass** (React + ASP.NET Core + EF Core + PostgreSQL + Identity): rejected — cannot be built and stabilized inside the delivery window; auth, migrations, and API surface alone would consume it.
- **Backend-only API demo**: rejected — the product's differentiator is the visual canvas; a headless API demos poorly.
- **No persistence at all**: rejected — a page refresh during a live demo would lose the scenario state; localStorage is nearly free insurance.
