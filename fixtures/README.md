# Saved public fixtures

`dashboard.json` contains eight representative repositories from the public snapshot collected on 2026-12-03. It includes GitHub/Azure evidence, PowerShell exemptions, Tier 3 recommendations, failures, validated content and a compliance-excluded add-on. These saved results are for development and regression tests, not current monitoring.

`report-parity.json` was generated from the pre-migration exporter at commit `6e47a9975e6a58a82cc42adb1e7cc1b3baf1dcad`. Its Markdown, CSV and copied reports are frozen characterization outputs. Tests compare the React-era exporters byte for byte. Updating this file should be an intentional report-format change, separately explained in the PR.

The development server uses the fixture only when `site/data/status.json` is absent, and labels that fallback explicitly. Fixtures are never bundled into `dist/` or deployed as a monitoring fallback. Component tests also construct missing, malformed and older snapshot cases; browser tests intercept requests with this saved data.
