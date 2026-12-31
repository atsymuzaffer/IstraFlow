# Third-Party Notices

This file summarizes third-party license metadata for the current IstraFlow source tree and lockfile. The authoritative license texts are distributed with the installed npm packages under `node_modules/`, vendored with the corresponding skill under `.devin/skills/`, or included beside vendored font assets under `docs/design/assets/fonts/`.

## Runtime dependencies

| Package | Locked version | License |
| --- | ---: | --- |
| `@fontsource/geist-sans` | 5.3.1 | OFL-1.1 |
| `@xyflow/react` | 13.1.0 | MIT |
| `@zxing/library` | 0.23.0 | Apache-2.0 |
| `decimal.js` | 10.6.0 | MIT |
| `dejavu-fonts-ttf` | 2.37.3 | Bitstream Vera and Arev (DejaVu) |
| `express` | 5.3.0 | MIT |
| `fflate` | 0.8.4 | MIT |
| `lucide-react` | 1.91.0 | ISC |
| `motion` | 15.0.2 | MIT |
| `nodemailer` | 11.4.0 | MIT-0 |
| `openid-client` | 6.9.1 | MIT |
| `pdfjs-dist` | 6.5.438 | Apache-2.0 |
| `pdfkit` | 0.21.0 | MIT |
| `react` | 19.3.1 | MIT |
| `react-dom` | 19.3.1 | MIT |
| `tedious` | 19.2.2 | MIT |
| `zod` | 4.6.7 | MIT |
| `zustand` | 5.1.0 | MIT |

The PDF renderer embeds DejaVu Sans from the unmodified `dejavu-fonts-ttf` package. Retain the font notices and conditions in its `LICENSE` and `README.md` files when distributing the font software.

The Geist Sans font is distributed under the SIL Open Font License 1.1. Four unmodified WOFF2 files are vendored for the static design preview under `docs/design/assets/fonts/`, together with the copyright notice and OFL license text in `geist-sans-OFL-1.1.txt`. Deployments that distribute generated font assets should retain the font copyright notice and OFL license text.

## Direct development dependencies

| Package | Locked version | License |
| --- | ---: | --- |
| `@eslint/js` | 10.0.1 | MIT |
| `@tailwindcss/vite` | 4.3.5 | MIT |
| `@types/express` | 5.0.6 | MIT |
| `@types/node` | 24.19.5 | MIT |
| `@types/nodemailer` | 8.0.2 | MIT |
| `@types/pdfkit` | 0.17.7 | MIT |
| `@types/react` | 19.3.4 | MIT |
| `@types/react-dom` | 19.3.0 | MIT |
| `@vitejs/plugin-react` | 6.3.1 | MIT |
| `eslint` | 10.17.0 | MIT |
| `eslint-plugin-react-hooks` | 7.1.1 | MIT |
| `eslint-plugin-react-refresh` | 0.5.8 | MIT |
| `globals` | 17.15.0 | MIT |
| `playwright-core` | 1.66.1 | Apache-2.0 |
| `tailwindcss` | 4.3.5 | MIT |
| `typescript` | 5.9.3 | Apache-2.0 |
| `typescript-eslint` | 8.76.0 | MIT |
| `vite` | 8.4.2 | MIT |
| `vitest` | 5.1.2 | MIT |

## Locked dependency tree

The lockfile contains 428 package entries including optional platform builds.

| License | Package count |
| --- | ---: |
| MIT | 349 |
| ISC | 24 |
| Apache-2.0 | 20 |
| MPL-2.0 | 12 |
| BSD-3-Clause | 8 |
| BSD-2-Clause | 5 |
| BlueOak-1.0.0 | 3 |
| 0BSD | 2 |
| OFL-1.1 | 1 |
| CC-BY-4.0 | 1 |
| Bitstream Vera and Arev (DejaVu) | 1 |
| MIT-0 | 1 |
| (Unlicense OR Apache-2.0) | 1 |

## Vendored agent skills

The repository vendors copies of third-party agent skills under `.devin/skills/` and preserves their license files beside the copies:

- Twelve skills from `mattpocock/skills` — MIT License, copyright Matt Pocock. Pinned at commit `6634aff3416b6cd9cc6ac825ab68349096ff35eb` in `skills-lock.json`.
- `frontend-design` from `anthropics/skills` — Apache License 2.0. Pinned at commit `c82f95bc9d46711013adb11f692bcd915f559ce0` in `skills-lock.json`.

`istraflow-ui` and `vikunja-workflow` are first-party project skills covered by the project's MIT License.
