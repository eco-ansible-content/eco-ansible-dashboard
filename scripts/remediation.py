"""Repository-specific, evidence-linked guidance; never modifies monitored repos."""
import base64
import json
import re

import yaml

if __package__:
    from .compatibility import document
    from .core_support import DEFAULT_MINIMUM_CORE
else:
    from compatibility import document
    from core_support import DEFAULT_MINIMUM_CORE

STANDARDS_REPO = "eco-ansible-content/collections-standards"


def reusable_workflow(data):
    triggers = data.get("on", {})
    callable_trigger = "workflow_call" in triggers if isinstance(triggers, (dict, list)) else triggers == "workflow_call"
    jobs = data.get("jobs", {})
    return callable_trigger and isinstance(jobs, dict) and any(
        isinstance(job, dict) and all(str(job.get(key, "")).strip().lower() not in {"false", "${{ false }}"}
                                     for key in ("if", "condition")) for job in jobs.values())


def standards_workflow_status(api, sha, filename):
    """Inspect each suggested target at the resolved SHA once per collection run."""
    if not sha:
        return "unavailable"
    cache = getattr(api, "compatibility_cache", None)
    if cache is None:
        cache = api.compatibility_cache = {}
    key = (STANDARDS_REPO, sha, filename, "reusability")
    if key not in cache:
        cache[key] = "unavailable"
        try:
            path = f".github/workflows/{filename}"
            file_key = (STANDARDS_REPO, path, sha)
            if not isinstance(cache.get(file_key), str):
                data = api.data(f"/repos/{STANDARDS_REPO}/contents/{path}", {"ref": sha})
                if not isinstance(data, dict) or data.get("type") != "file" or data.get("encoding") != "base64" or data.get("size", 0) > 500_000:
                    return cache[key]
                cache[file_key] = base64.b64decode(data["content"]).decode("utf-8")
            cache[key] = "reusable" if reusable_workflow(document(cache[file_key])) else "not_reusable"
        except (RuntimeError, ValueError, TypeError, KeyError, UnicodeError, yaml.YAMLError):
            pass
    return cache[key]


def latest_standards_sha(api):
    """Resolve main once per collector run; never substitute a stale pin or branch."""
    cache = getattr(api, "compatibility_cache", None)
    if cache is None:
        cache = api.compatibility_cache = {}
    key = (STANDARDS_REPO, "remediation_sha")
    if key not in cache:
        cache[key] = None
        try:
            public_key = (STANDARDS_REPO, "public")
            if public_key not in cache:
                repo = api.data(f"/repos/{STANDARDS_REPO}")
                cache[public_key] = isinstance(repo, dict) and repo.get("private") is False and repo.get("visibility", "public") == "public"
            if cache[public_key]:
                commit = api.data(f"/repos/{STANDARDS_REPO}/commits/main")
                sha = commit.get("sha", "") if isinstance(commit, dict) else ""
                if isinstance(sha, str) and re.fullmatch(r"[a-fA-F0-9]{40}", sha):
                    cache[key] = sha
        except (RuntimeError, ValueError):
            pass
    return cache[key]


def build_remediation(repo, check, providers, policy, commit, standards_sha=None, workflow_status="reusable"):
    if check["status"] not in {"fail", "unknown"}:
        return None
    slug, branch = repo["full_name"], repo.get("default_branch") or "main"
    kind = check["id"]
    paths = [source["label"] for provider in providers for source in provider.get("sources", [])
             if source.get("label", "").startswith(".github/workflows/")]
    roots = [source["label"] for provider in providers if provider["id"] == "azure_pipelines" for source in provider.get("sources", [])]
    ref = standards_sha if isinstance(standards_sha, str) and re.fullmatch(r"[a-fA-F0-9]{40}", standards_sha) else None
    standards_url = f"https://github.com/{STANDARDS_REPO}/blob/{ref}" if ref else f"https://github.com/{STANDARDS_REPO}"
    guide = {"label": "Central CI standards — collection developer guide", "url": f"{standards_url}/ci-standards-collection-developer.md" if ref else standards_url}
    plan = {"summary": "", "steps": [], "references": [], "verification": [
        f"Open a pull request in {slug} and confirm the affected workflow runs on the intended runner and test targets.",
        f"After merging into {branch}, check this requirement again when the dashboard shows a snapshot collected after the merge.",
    ]}
    workflow = {"certification": "certification", "unit_tests": "units", "unit_core_versions": "units", "changelog": "changelog",
                "docs_lint": "docs-lint", "sonarcloud": "sonarcloud", "workflow_lint": "gh-workflow-lint"}.get(kind)
    if workflow and workflow_status == "not_reusable":
        plan["summary"] = f"Make central {workflow}.yml reusable before adding collection callers."
        plan["steps"] = [
            f"The required central .github/workflows/{workflow}.yml file does not declare workflow_call with an enabled job at the latest inspected commit. GitHub cannot execute it as a reusable workflow.",
            "Request a change in collections-standards to expose this check through a reusable workflow while preserving its existing CI behavior. Do not add a caller that GitHub will reject.",
            f"After that central change is merged, refresh this dashboard snapshot and use the resulting full-SHA caller for {slug}.",
        ]
        plan["references"] = [{"label": "Central workflow requiring workflow_call", "url": f"{standards_url}/.github/workflows/{workflow}.yml" if ref else standards_url}]
        return plan
    if check["status"] == "unknown":
        plan["summary"] = f"Verify the existing {check['title'].lower()} evidence in {slug} before adding or replacing CI."
        plan["steps"] = [
            f"Open this requirement's evidence links at scanned commit {commit or branch}. The report could not prove this requirement; that does not establish that it is missing.",
            f"Investigate the reported evidence gap: {check['observed']}",
            "For reusable workflows, verify the target file and ref exist, declare workflow_call, and are called under jobs.<job>.uses. For Azure, follow the referenced templates/scripts and resolve the actual test command.",
            "If API access or parsing was incomplete, resolve that limitation and collect again. If the configuration is genuinely absent, apply the corresponding shared-workflow or provider-specific pattern after inspecting the existing CI.",
        ]
        if kind == "minimum_core_version":
            plan["summary"] = f"Verify requires_ansible in {slug}'s meta/runtime.yml before changing declared support."
            plan["steps"] = [
                f"Open meta/runtime.yml at scanned commit {commit or branch} and inspect requires_ansible.",
                f"Resolve this evidence gap: {check['observed']}",
                "Fix YAML/read-access problems or replace an unresolvable version expression with an accurately supported stable version range, then collect again. Do not infer support from the CI matrix.",
            ]
        if kind == "workflow_pins":
            plan["summary"] = f"Verify every central workflow caller in {slug} before updating commit pins."
            plan["steps"] = [
                f"Resolve this workflow-discovery gap first: {check['observed']}",
                "Inspect the central callers in .github/workflows and verify that each required target is reusable at its exact ref. Then collect again to validate all full-SHA pins.",
            ]
        plan["references"] = [guide]
        return plan

    if workflow:
        pattern = {"certification": r"certificat", "units": r"unit", "changelog": r"changelog",
                   "docs-lint": r"doc.*lint|extra-doc|docsite", "sonarcloud": r"sonar",
                   "gh-workflow-lint": r"workflow[-_]lint|actionlint|zizmor"}[workflow]
        filename = next((path for path in paths if re.search(pattern, path, re.I)), f".github/workflows/{workflow}.yml")
        plan["file"] = filename
        plan["summary"] = f"In {slug}, configure {filename} to call the shared {workflow}.yml workflow."
        plan["steps"] = [
            f"Review {filename} and preserve collection-specific jobs and triggers. Add or migrate the matching job to the shared caller below; do not paste the example over unrelated jobs.",
            "Put uses directly under the job, without runs-on or steps on that reusable-workflow job.",
        ]
        if not ref or workflow_status != "reusable":
            plan["steps"].append("The latest collections-standards commit SHA or reusable target could not be resolved when this snapshot was collected. Refresh the collection after GitHub access is restored, or verify the target at the latest main commit's full 40-character SHA before creating the caller. No unverified pin or branch fallback is supplied.")
            plan["references"] = [guide]
            return plan
        plan["steps"].append(f"Pin the caller to @{ref}, the latest collections-standards main commit resolved when this snapshot was collected. Merge Dependabot update PRs to advance this pin when central updates are available.")
        if kind == "unit_core_versions":
            plan["steps"].append("The shared units caller delegates Core-version coverage to collections-standards. Adding versions to a collection-managed matrix does not satisfy this requirement.")
        if workflow == "units":
            plan["steps"].append('Keep the workflow name "Units" for SonarCloud consumers. Confirm galaxy.yml installs dependencies and build_ignore does not exclude tests/unit.')
        if workflow == "changelog":
            plan["steps"].append("Ensure changelogs/config.yaml exists and the skip-changelog label is available. Keep labeled/unlabeled pull-request events so label changes re-evaluate the check.")
        if workflow == "sonarcloud":
            plan["steps"].append('Keep the units caller named "Units" and trigger SonarCloud on workflow_run completion of Units. Add sonar-project.properties on the default branch and forward SONAR_TOKEN from the repository or organization secret. Secret existence and SonarCloud execution cannot be verified by this public configuration check.')
        plan["steps"].append("Keep a github-actions Dependabot entry for shared-workflow and action updates. After migration, review branch protection for the new check names.")
        trigger = (f"on:\n  pull_request:\n    types: [opened, reopened, labeled, unlabeled, synchronize]\n    branches: [{json.dumps(branch)}, 'stable-*']\n" if workflow == "changelog" else
                   f"on:\n  push:\n    branches: [{json.dumps(branch)}, 'stable-*']\n  pull_request:\n" if workflow == "units" else
                   f'on:\n  pull_request:\n    branches: [{json.dumps(branch)}]\n  schedule:\n    - cron: "0 6 * * *"\n  workflow_dispatch:\n')
        if workflow == "docs-lint":
            trigger = f'on:\n  push:\n    branches: [{json.dumps(branch)}, "stable-*"]\n  pull_request:\n  schedule:\n    - cron: "0 6 * * *"\n'
        if workflow == "sonarcloud":
            trigger = 'on:\n  workflow_run:\n    workflows: [Units]\n    types: [completed]\n'
        if workflow == "gh-workflow-lint":
            trigger = f'on:\n  push:\n    branches: [{json.dumps(branch)}]\n  pull_request:\n'
        title = {"units": "Units", "sonarcloud": "SonarCloud", "docs-lint": "Docs lint", "gh-workflow-lint": "GitHub workflow lint"}.get(workflow, workflow.title())
        permissions = "  contents: read\n" + ("  actions: read\n  pull-requests: read\n" if workflow == "sonarcloud" else "")
        content = f"name: {title}\n\n{trigger}\npermissions:\n{permissions}\njobs:\n  {workflow}:\n    uses: {STANDARDS_REPO}/.github/workflows/{workflow}.yml@{ref}\n"
        if workflow == "sonarcloud":
            content += "    secrets:\n      SONAR_TOKEN: ${{ secrets.ANSIBLE_COLLECTIONS_ORG_SONAR_TOKEN_CICD_BOT }}\n"
        plan["example"] = {"language": "yaml", "content": content}
        target = f".github/workflows/{workflow}.yml" if workflow == "gh-workflow-lint" else f"examples/{workflow}.yml"
        plan["references"] = [{"label": f"Central standards — {workflow} caller instructions", "url": f"{standards_url}/{target}"}]
    elif kind == "workflow_pins":
        plan["file"] = ".github/workflows/*.yml or *.yaml — central workflow callers"
        plan["summary"] = f"Replace branch or tag refs on {slug}'s central workflow callers with full commit-SHA pins."
        plan["steps"] = [
            f"Update the calls identified by this result: {check['observed']}",
            "For each listed jobs.<job>.uses call, preserve its workflow path, triggers, permissions, inputs, and secret forwarding. Change only its @ref after verifying the counterpart is reusable at the chosen SHA; resolve any central workflow_call blocker first.",
            (f"Use @{ref}, the latest collections-standards main commit resolved for this snapshot, for reusable targets. Review and merge Dependabot update PRs to keep these pins current." if ref else
             "The latest central SHA could not be resolved. Refresh the snapshot after GitHub access is restored before selecting a pin; no branch or stale-SHA fallback is supplied."),
        ]
        plan["references"] = [guide]
    elif kind == "minimum_core_version":
        minimum = policy.get("minimum_core_version", DEFAULT_MINIMUM_CORE)
        version = ".".join((minimum.split(".") + ["0"] * 3)[:3])
        plan["file"] = "meta/runtime.yml"
        plan["summary"] = f"Declare the collection's minimum supported Core version at or above {minimum} in meta/runtime.yml."
        plan["steps"] = [
            f"Verify the collection's actual lowest supported stable Ansible Core release and choose a minimum at or above {minimum}.",
            "Open meta/runtime.yml and preserve its other settings. Add or update requires_ansible to the accurately supported range; keep any applicable upper bounds and exclusions.",
            "Align the declared support range with the collection documentation and compatibility testing. This requirement describes supported Core versions; the shared units workflow separately owns the test matrix.",
        ]
        plan["example"] = {"language": "yaml", "content": f'requires_ansible: ">={version}"\n'}
        plan["references"] = [guide]
    elif kind == "dependabot":
        plan["file"] = ".github/dependabot.yml (or the existing .github/dependabot.yaml)"
        plan["summary"] = f"Add a github-actions ecosystem entry to {slug}'s Dependabot configuration."
        plan["steps"] = [
            "Open .github/dependabot.yml or .github/dependabot.yaml. If one exists, append the entry under updates and preserve other ecosystems; do not create a competing second configuration file.",
            'Set package-ecosystem to "github-actions", directory to "/", and a schedule such as weekly. Review and merge update PRs to keep SHA-pinned shared workflows and actions current.',
        ]
        plan["example"] = {"language": "yaml", "content": 'version: 2\nupdates:\n  - package-ecosystem: github-actions\n    directory: /\n    schedule:\n      interval: weekly\n'}
        plan["references"] = [{"label": "Central standards — Dependabot configuration", "url": f"{standards_url}/.github/dependabot.yml" if ref else standards_url}, guide]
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
