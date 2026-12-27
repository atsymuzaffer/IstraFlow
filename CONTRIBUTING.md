# Contributing to IstraFlow

Start with a small reproducible issue or a focused pull request. Describe the workflow, user role and expected outcome. Discuss changes to persistence, authorization or execution semantics before implementing them. Send sensitive findings through the [security process](SECURITY.md).

## Local feedback loop

Use Node 24, npm and Chrome or Chromium. Run `npm ci` in the repository root. Use `npm run dev` for the standalone demo or follow the [team setup](docs/team.md) for server features. Set `CHROMIUM_PATH` if browser detection fails.

| Change | Where to start | What to verify |
|---|---|---|
| Form or routing rule | src/domain | Unit tests, invalid inputs, existing workflow snapshots |
| Team API | server | HTTP tests with disposable data, permissions and rejected writes |
| Interface | src/components and [DESIGN.md](DESIGN.md) | Desktop and narrow layouts, keyboard use and Turkish labels |

Run the following before opening a pull request.

```sh
npm test
npm run lint
npm run build
npm run team:build
npm run verify:team
```

To exercise the standalone demo, start `npm run preview -- --host 127.0.0.1 --port 4173 --strictPort` and run `npm run verify:e2e -- http://127.0.0.1:4173` in another terminal. The [CI workflow](.github/workflows/verify.yml) also checks concurrent decisions, load and Docker startup.

## Pull request checklist

- Branch from main. Use English conventional commits and describe the behavior change.
- Include regression tests, commands run and any checks skipped. Document migration or rollback steps for stored data changes.
- Use synthetic examples for screenshots. Exclude local databases, secrets and customer records.
- Link the issue if one exists. Contributions are distributed under the [MIT license](LICENSE).
