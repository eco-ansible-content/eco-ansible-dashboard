# ECO Ansible dashboard

A public team dashboard for repository health, issue triage and collection CI compliance. A scheduled **Python collector** gathers public evidence; a **React + TypeScript** interface displays its versioned snapshot on GitHub Pages.

[Live dashboard](https://eco-ansible-content.github.io/eco-ansible-dashboard/) · [Architecture](docs/architecture.md) · [Contributing](docs/contributing.md)

## Run locally

Use Node 24:

```bash
npm ci
npm run dev
```

Open **http://127.0.0.1:8785/**. Development uses your existing local snapshot, or an explicitly labeled representative fixture. No GitHub credentials are needed for frontend work. Fixtures are saved public results, not live monitoring.

## Routine team updates

| Task | Edit | Guide |
| --- | --- | --- |
| Add/remove a collection, change its domain, tier or leader/backup | `config/collections.json` — one entry per repository | [Collection maintenance](docs/maintaining-collections.md) |
| Match an updated central standard | `config/standards.json`, with Python detection/fix tests when behavior changes | [Standards maintenance](docs/maintaining-standards.md) |
| Add or update a verified contributor | `config/people.json` | [Collection maintenance](docs/maintaining-collections.md) |
| Adjust triage labels or intended refresh interval | `config/repos.json` | [Monitoring reference](docs/monitoring.md) |
| Change a feature or reuse UI components | `frontend/src/features/` and `frontend/src/components/` | [Developer guide](docs/contributing.md) |

The registry preserves the confirmed 27 monitored repositories, 26 compliance assignments and contributor ownership. Repository facts are no longer repeated in separate group, tier and assignment maps. Azure and Google Cloud remain Tier 3; the Splunk EDA add-on remains monitored outside collection compliance.

## What it shows

- **Repositories:** default-branch GitHub Actions results, declared Core support, configured test versions, recent/total open issues, PRs, releases, activity and assigned main contributors.
- **New issues:** open issues created in the last seven days, labels and configurable triage signals. All new issues is the default filter.
- **Compliance:** tier-specific requirements, required/recommended/informational results, source evidence and provider-specific fix instructions. Copy full results with fixes for failed required checks; download all collection results as Markdown or CSV.
- Shared search/domain/contributor filtering; My Repos preference; synchronized list/tiles layouts; bounded floating/in-tile details; light/dark themes.

Configuration compliance and CI execution are separate. Missing evidence remains unverified. Public repository content is parsed, never executed. See the [monitoring reference](docs/monitoring.md) and [confirmed tiers](docs/compliance-tiers.md).

## Python collection and checks

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python scripts/validate_config.py
.venv/bin/python -m unittest discover -s tests -q
```

Collect fresh public data locally:

```bash
GH_TOKEN="$(gh auth token)" .venv/bin/python scripts/collect_status.py
npm run validate:snapshot -- site/data/status.json
```

Tokens belong only in the environment or GitHub Actions secrets, never the browser bundle. A browser's Reload data fetches the latest published snapshot; it does not dispatch a workflow.

Frontend verification:

```bash
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:browser
npm run format:check
```

## Deployment

`.github/workflows/dashboard.yml` tests PRs and deploys main. It builds `dist/`, collects a fresh snapshot directly into `dist/data/status.json`, validates it against the frontend contract and uploads one Pages artifact. Configure GitHub Pages to use **GitHub Actions**. The project base is `/eco-ansible-dashboard/`; existing query-string links are retained.

Collection is scheduled at **7 and 37 minutes past each hour UTC**, after pushes to main, or via Actions → Dashboard → Run workflow. GitHub scheduling can delay or drop runs. An open browser tab loads fresh published data only on reload; stale/error messages explain the age and retained data.

Production builds never include the development fixture fallback. See [Contributing](docs/contributing.md) for previewing a production build locally.
