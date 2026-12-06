# Work on the dashboard

Use Node 24 and Python 3.13 or a compatible Python release. Install frontend dependencies with the committed npm lockfile:

```bash
npm ci
npm run dev
```

Open http://127.0.0.1:8785/. No token is needed: development uses an existing `site/data/status.json` or an explicitly labeled representative fixture. Hot reload updates the page when components change. Saved fixture timestamps and results are historical, not live monitoring.

For Python work:

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python scripts/validate_config.py
.venv/bin/python -m unittest discover -s tests -q
```

## Common tasks

- [Add/remove a collection or change assignments](maintaining-collections.md)
- [Update standards and fixes](maintaining-standards.md)
- [Understand ownership boundaries](architecture.md)

## Add or change an interface feature

1. Find the corresponding feature under `frontend/src/features/`. Add feature-specific code there. Keep `App.tsx` focused on composing views and shared state.
2. Reuse shared primitives from `components/`. `Button` wraps PatternFly; `GitHubLink` validates destinations; `Dialog` provides consistent modal behavior. Share the existing domain grouping and filter selectors rather than duplicating filtering in a new view.
3. Use inferred types from `data/snapshot.ts`; do not use `any` to bypass the contract. Missing data must remain visibly unknown.
4. Keep the Red Hat tokens, local fonts, theme behavior and mobile layout. Do not add feature-specific hardcoded colors or a second button system.
5. Test the behavior through React Testing Library, then add a browser flow only where real layout, focus, download or navigation behavior matters.

```bash
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:browser
npm run format
npm run format:check
```

The browser tests use fixtures intercepted at the network boundary. They do not query monitored repositories or execute their CI. `fixtures/report-parity.json` records the previous exporter outputs: change it only for an intentional report-format change and explain the difference in the PR.

For a production-path preview:

```bash
npm run build
mkdir -p dist/data
cp site/data/status.json dist/data/status.json
npm run preview
```

Open the `/eco-ansible-dashboard/` URL printed by Vite. The copy is an explicit local preview step; CI collects fresh data directly into the production artifact. Never use fixtures as a production fallback.

## Pull requests

Keep semantic compliance changes separate from interface refactors when possible. Include the problem, changed behavior, screenshots for visible changes, test results and any limits. CI validates Python, TypeScript, component tests, schema freshness, production build and desktop/mobile browser flows. Only main deploys to Pages.
