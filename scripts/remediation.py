"""Repository-specific, evidence-linked guidance; never modifies monitored repos."""
import json
import re

DEFAULT_STANDARDS_REF = "main"
STANDARDS_REPO = "eco-ansible-content/collections-standards"


def build_remediation(repo, check, providers, missing_versions, policy, commit):
    if check["status"] not in {"fail", "unknown"}:
        return None
    slug, branch = repo["full_name"], repo.get("default_branch") or "main"
    kind = check["id"]
    paths = [source["label"] for provider in providers for source in provider.get("sources", [])
             if source.get("label", "").startswith(".github/workflows/")]
    roots = [source["label"] for provider in providers if provider["id"] == "azure_pipelines" for source in provider.get("sources", [])]
    ref = DEFAULT_STANDARDS_REF
    standards_url = f"https://github.com/{STANDARDS_REPO}/blob/{ref}"
    guide = {"label": "Central CI standards — collection developer guide", "url": f"{standards_url}/ci-standards-collection-developer.md"}
    plan = {"summary": "", "steps": [], "references": [], "verification": [
        f"Open a pull request in {slug} and confirm the affected workflow runs on the intended runner and test targets.",
        f"After merging into {branch}, check this requirement again when the dashboard shows a snapshot collected after the merge.",
    ]}
    if check["status"] == "unknown":
        plan["summary"] = f"Verify the existing {check['title'].lower()} evidence in {slug} before adding or replacing CI."
        plan["steps"] = [
            f"Open this requirement's evidence links at scanned commit {commit or branch}. The report could not prove this requirement; that does not establish that it is missing.",
            f"Investigate the reported evidence gap: {check['observed']}",
            "For reusable workflows, verify the target file and ref exist, declare workflow_call, and are called under jobs.<job>.uses. For Azure, follow the referenced templates/scripts and resolve the actual test command.",
            "If API access or parsing was incomplete, resolve that limitation and collect again. If the configuration is genuinely absent, apply the corresponding shared-workflow or provider-specific pattern after inspecting the existing CI.",
        ]
        plan["references"] = [guide]
        return plan

    workflow = {"certification": "certification", "unit_tests": "units", "unit_core_versions": "units", "changelog": "changelog"}.get(kind)
    if workflow:
        pattern = {"certification": r"certificat", "units": r"unit", "changelog": r"changelog"}[workflow]
        filename = next((path for path in paths if re.search(pattern, path, re.I)), f".github/workflows/{workflow}.yml")
        plan["file"] = filename
        plan["summary"] = f"In {slug}, configure {filename} to call the shared {workflow}.yml workflow."
        plan["steps"] = [
            f"Review {filename} and preserve collection-specific jobs and triggers. Add or migrate the matching job to the shared caller below; do not paste the example over unrelated jobs.",
            f"Use @{ref} so each run follows the centrally maintained workflow automatically. Put uses directly under the job, without runs-on or steps on that reusable-workflow job.",
        ]
        if kind == "unit_core_versions":
            versions = ", ".join("stable-" + value for value in missing_versions)
            plan["steps"].append(f"The collection-managed unit matrix is missing {versions}. The shared units caller delegates this version policy centrally. If retaining local tests instead, add these versions to the unit-test matrix, paired with supported Python versions; sanity/integration matrices do not satisfy this check.")
        if workflow == "units":
            plan["steps"].append('Keep the workflow name "Units" for SonarCloud consumers. Confirm galaxy.yml installs dependencies and build_ignore does not exclude tests/unit.')
        if workflow == "changelog":
            plan["steps"].append("Ensure changelogs/config.yaml exists and the skip-changelog label is available. Keep labeled/unlabeled pull-request events so label changes re-evaluate the check.")
        plan["steps"].append("Keep a github-actions Dependabot entry for dependency updates. After migration, review branch protection for the new check names. Shared callers following @main receive central workflow changes automatically.")
        trigger = (f"on:\n  pull_request:\n    types: [opened, reopened, labeled, unlabeled, synchronize]\n    branches: [{json.dumps(branch)}, 'stable-*']\n" if workflow == "changelog" else
                   f"on:\n  push:\n    branches: [{json.dumps(branch)}, 'stable-*']\n  pull_request:\n" if workflow == "units" else
                   f'on:\n  pull_request:\n    branches: [{json.dumps(branch)}]\n  schedule:\n    - cron: "0 6 * * *"\n  workflow_dispatch:\n')
        content = f"name: {'Units' if workflow == 'units' else workflow.title()}\n\n{trigger}\npermissions:\n  contents: read\n\njobs:\n  {workflow}:\n    uses: {STANDARDS_REPO}/.github/workflows/{workflow}.yml@{ref}\n"
        plan["example"] = {"language": "yaml", "content": content}
        plan["references"] = [{"label": f"Central standards — {workflow} caller instructions", "url": f"{standards_url}/examples/{workflow}.yml"}]
    elif kind == "dependabot":
        plan["file"] = ".github/dependabot.yml (or the existing .github/dependabot.yaml)"
        plan["summary"] = f"Add a github-actions ecosystem entry to {slug}'s Dependabot configuration."
        plan["steps"] = [
            "Open .github/dependabot.yml or .github/dependabot.yaml. If one exists, append the entry under updates and preserve other ecosystems; do not create a competing second configuration file.",
            'Set package-ecosystem to "github-actions", directory to "/", and a schedule such as weekly. Shared workflows following @main already receive central changes automatically; Dependabot handles the other versioned action/workflow references.',
        ]
        plan["example"] = {"language": "yaml", "content": 'version: 2\nupdates:\n  - package-ecosystem: github-actions\n    directory: /\n    schedule:\n      interval: weekly\n'}
        plan["references"] = [{"label": "Central standards — Dependabot configuration", "url": f"{standards_url}/.github/dependabot.yml"}, guide]
        plan["verification"][0] = "After merging, check GitHub's Dependency graph → Dependabot for configuration errors and confirm github-actions updates are enabled."
    elif kind == "integration_tests":
        powershell = slug.lower() in {value.lower() for value in policy.get("powershell_repositories", [])}
        location = ", ".join(roots) if roots else ".github/workflows/ansible-test.yml or the existing integration workflow"
        plan["file"] = location
        plan["summary"] = f"Wire an integration-test invocation into {slug}'s existing CI at {location}."
        plan["steps"] = [
            "Inspect this collection's integration targets, inventory, required credentials, and test dependencies before choosing a runner. Preserve its established runner labels, credentials, and environment setup.",
            ("For this PowerShell collection, configure ansible-test windows-integration with its Windows targets, or retain the collection's established make integration entry point. An ordinary integration job alone does not prove Windows module coverage." if powershell else "Invoke ansible-test integration, the collection's existing make integration target, or an accepted integration action/reusable workflow. No particular Core-version set is required for this check."),
            ("Follow the Azure job through its local templates and referenced test script. Put the invocation on a reachable path; merely adding an unreferenced script will not satisfy the check." if roots else "Add the command to the appropriate existing test job, keeping its runner, setup steps, credentials, and collection dependencies."),
            "Confirm the intended integration targets actually execute. A successful empty or skipped job does not establish coverage.",
        ]
        plan["references"] = [{"label": "Central standards — integration-test instructions", "url": guide["url"]}]
    return plan
