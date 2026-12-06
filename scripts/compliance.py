"""Evaluate collection CI requirements from public configuration, without executing repository code."""
import base64
import itertools
import json
import re
from pathlib import PurePosixPath

import yaml

if __package__:
    from .azure_ci import AzureTrace
    from .core_support import DEFAULT_MINIMUM_CORE, core_support_result
    from .remediation import build_remediation, latest_standards_sha, reusable_workflow, standards_workflow_status
    from .compatibility import CORE_INSTALL, CORE_KEYS, REUSABLE, document, source_url, versions
    from .provider_policy import AZURE_KINDS, VERSION_KEYS, azure_result, select_provider
    from .tier_policy import repository_tier, requirement_level, compliance_state
else:
    from azure_ci import AzureTrace
    from core_support import DEFAULT_MINIMUM_CORE, core_support_result
    from remediation import build_remediation, latest_standards_sha, reusable_workflow, standards_workflow_status
    from compatibility import CORE_INSTALL, CORE_KEYS, REUSABLE, document, source_url, versions
    from provider_policy import AZURE_KINDS, VERSION_KEYS, azure_result, select_provider
    from tier_policy import repository_tier, requirement_level, compliance_state

STANDARD_TITLES = {
    "certification": "Collection certification", "unit_tests": "Unit tests", "integration_tests": "Integration tests",
    "unit_core_versions": "Unit-test Ansible Core versions", "changelog": "Changelog fragment check",
    "docs_lint": "Documentation lint", "sonarcloud": "SonarCloud workflow",
    "dependabot": "Dependabot for GitHub Actions",
    "minimum_core_version": "Minimum supported Ansible Core",
    "workflow_pins": "Shared workflow commit pins",
}
EXPRESSION = re.compile(r"\$\{\{\s*(matrix|inputs)\.([\w.-]+)\s*\}\}")
STANDARDS_REPOSITORY = "eco-ansible-content/collections-standards"
# These are accepted entry points, not a blanket approval of any file in the
# central repository. Each counterpart grants only its corresponding requirement.
CENTRAL_WORKFLOWS = {
    "certification.yml": ("certification",), "units.yml": ("unit_tests", "unit_core_versions"), "changelog.yml": ("changelog",),
    "docs-lint.yml": ("docs_lint",), "sonarcloud.yml": ("sonarcloud",),
}
CENTRAL_REQUIRED = {standard: filename for filename, standards in CENTRAL_WORKFLOWS.items() for standard in standards}
POWERSHELL_EXEMPT = {"unit_tests", "unit_core_versions", "sonarcloud"}


def validate_policy(policy):
    if not isinstance(policy, dict):
        raise ValueError("compliance must be an object")
    tiers = policy.get("repository_tiers", {})
    exclusions = policy.get("excluded_repositories", {})
    for name, mapping in (("repository_tiers", tiers), ("excluded_repositories", exclusions)):
        if not isinstance(mapping, dict) or any(not isinstance(slug, str) or not re.fullmatch(r"[\w.-]+/[\w.-]+", slug) for slug in mapping):
            raise ValueError(f"compliance.{name} must map owner/repository strings")
        if len({slug.lower() for slug in mapping}) != len(mapping):
            raise ValueError(f"compliance.{name} contains duplicate repository identities")
    if any(type(tier) is not int or tier not in {1, 2, 3} for tier in tiers.values()):
        raise ValueError("compliance.repository_tiers values must be 1, 2, or 3")
    if any(not isinstance(reason, str) or not reason.strip() for reason in exclusions.values()):
        raise ValueError("compliance.excluded_repositories requires a non-empty reason")
    if {slug.lower() for slug in tiers} & {slug.lower() for slug in exclusions}:
        raise ValueError("A repository cannot have a compliance tier and be excluded")
    minimum = policy.get("minimum_core_version", DEFAULT_MINIMUM_CORE)
    if not isinstance(minimum, str) or not re.fullmatch(r"\d+\.\d+(?:\.\d+)?", minimum):
        raise ValueError("compliance.minimum_core_version must be a numeric major.minor or major.minor.patch string")
    exemptions = policy.get("powershell_repositories", [])
    if not isinstance(exemptions, list) or any(
        not isinstance(value, str) or not re.fullmatch(r"[\w.-]+/[\w.-]+", value) for value in exemptions
    ):
        raise ValueError("compliance.powershell_repositories must contain owner/repository strings")
    azure = policy.get("azure_pipelines", {})
    if not isinstance(azure, dict):
        raise ValueError("compliance.azure_pipelines must be an object")
    for key in VERSION_KEYS:
        values = azure.get(key, [])
        if not isinstance(values, list) or any(not isinstance(v, str) or not re.fullmatch(r"(?:stable-)?2\.\d+|devel", v) for v in values):
            raise ValueError(f"compliance.azure_pipelines.{key} must contain stable Core series or devel")
    for name in ("check_providers", "azure_pipeline_paths"):
        mapping = policy.get(name, {})
        if not isinstance(mapping, dict) or any(not re.fullmatch(r"[\w.-]+/[\w.-]+", str(slug)) for slug in mapping):
            raise ValueError(f"compliance.{name} must map owner/repository strings")
        for value in mapping.values():
            if name == "check_providers":
                valid = isinstance(value, dict) and all(key in AZURE_KINDS and provider in {"github_actions", "azure_pipelines"} for key, provider in value.items())
            else:
                valid = isinstance(value, list) and all(isinstance(path, str) and not path.startswith("/") and ".." not in PurePosixPath(path).parts and re.fullmatch(r"[\w./-]+\.ya?ml", path) for path in value)
            if not valid:
                raise ValueError(f"Invalid compliance.{name} entry")


def enabled(node):
    return isinstance(node, dict) and all(
        str(node.get(key, "")).strip().lower() not in {"false", "${{ false }}"}
        for key in ("if", "condition")
    )


def resolve(value, matrix, inputs):
    if not isinstance(value, str):
        return value
    def replace(match):
        current = matrix if match[1] == "matrix" else inputs
        for part in match[2].split("."):
            current = current.get(part, match[0]) if isinstance(current, dict) else match[0]
        return str(current) if not isinstance(current, (dict, list)) else match[0]
    return EXPRESSION.sub(replace, value)


def matrix_rows(job):
    strategy = job.get("strategy", {})
    matrix = strategy.get("matrix", {}) if isinstance(strategy, dict) else {}
    if not isinstance(matrix, dict):
        return [{}], True
    axes = {key: value for key, value in matrix.items() if key not in {"include", "exclude"}}
    if any(not isinstance(value, list) for value in axes.values()):
        return [{}], True
    size = 1
    for value in axes.values():
        size *= len(value)
    if size > 256:
        return [{}], True
    rows = [dict(zip(axes, values)) for values in itertools.product(*axes.values())] if axes else [{}]
    original = [dict(row) for row in rows]
    for extra in matrix.get("include", []) if isinstance(matrix.get("include", []), list) else []:
        if not isinstance(extra, dict):
            continue
        matched = False
        for row, base in zip(rows[:len(original)], original):
            if all(key not in base or base[key] == value for key, value in extra.items()):
                row.update(extra)
                matched = True
        if not matched:
            rows.append(dict(extra))
    excludes = matrix.get("exclude", [])
    excludes = excludes if isinstance(excludes, list) else []
    rows = [row for row in rows if not any(
        isinstance(item, dict) and all(row.get(key) == value for key, value in item.items())
        for item in excludes
    )]
    return rows, False


def commands(node):
    """Return executable command fields, never comments, labels, or arbitrary prose."""
    result = []
    for key in ("run", "script", "bash", "pwsh", "powershell"):
        if isinstance(node.get(key), str):
            result.extend(line for line in node[key].splitlines() if not line.lstrip().startswith("#"))
    inputs = node.get("inputs", {})
    if isinstance(inputs, dict) and isinstance(inputs.get("script"), str):
        result.extend(line for line in inputs["script"].splitlines() if not line.lstrip().startswith("#"))
    return "\n".join(result)


def command_test(text, kind):
    command = rf"(?:ansible-test\s+{kind}\b|make\s+(?:-[\w-]+(?:\s+[^\s;&|]+)?\s+)*{kind}\b)"
    return bool(re.search(rf"(?:^|[;&|\n])\s*{command}", text))


def collect_compliance(api, repo, workflows, head_sha, policy=None):
    policy = policy or {}
    slug, ref = repo["full_name"], head_sha or repo.get("default_branch") or "HEAD"
    exclusion = next((reason for name, reason in policy.get("excluded_repositories", {}).items() if name.lower() == slug.lower()), None)
    if exclusion is not None:
        return {"state": "excluded", "profile": "excluded", "exclusion_reason": exclusion,
                "checks": [], "providers": [], "commit_sha": head_sha, "basis": "policy_exclusion"}
    powershell = slug.lower() in {value.lower() for value in policy.get("powershell_repositories", [])}
    tier = repository_tier(slug, policy)
    evidence = {key: [] for key in STANDARD_TITLES}
    tested, inferred = set(), set()
    dynamic, workflow_errors, test_uncertainty = False, [], []
    cache = getattr(api, "compatibility_cache", None)
    if cache is None:
        cache = api.compatibility_cache = {}
    visited = set()
    action_visited = set()
    providers, integration_modes = [], set()
    check_notes = {key: [] for key in STANDARD_TITLES}
    standards_workflows, github_chains, centrally_managed = [], {}, set()
    direct_central = set()

    def read(owner, path, revision, errors):
        path = str(PurePosixPath(path))
        if path.startswith("/") or ".." in PurePosixPath(path).parts:
            errors.append(f"Unsupported source path: {path}")
            return None
        key = (owner, path, revision)
        if cache.get((*key, "missing")):
            return None
        try:
            if key not in cache or cache[key] is None:
                data = api.data(f"/repos/{owner}/contents/{path}", {"ref": revision})
                if not isinstance(data, dict) or data.get("type") != "file" or data.get("encoding") != "base64" or data.get("size", 0) > 500_000:
                    errors.append(f"Could not inspect {path}")
                    return None
                cache[key] = base64.b64decode(data["content"]).decode("utf-8")
            return cache[key]
        except (RuntimeError, ValueError, UnicodeError, KeyError) as error:
            if getattr(error, "status", None) == 404:
                cache[(*key, "missing")] = True
            else:
                errors.append(f"Could not read {path}")
            return None

    def parse(owner, path, revision, errors):
        text = read(owner, path, revision, errors)
        if text is None:
            return {}
        try:
            return document(text)
        except yaml.YAMLError:
            errors.append(f"Could not parse {path}")
            return {}

    def record(standard, owner, path, revision, label, provider="github_actions", chain=None):
        item = {"url": source_url(owner, revision, path), "label": label}
        item["provider"] = provider
        if chain is None and provider == "github_actions":
            chain = github_chains.get((owner, path, revision))
        if chain:
            item["chain"] = [part if isinstance(part, dict) else {"url": source_url(owner, revision, part), "label": part} for part in chain]
            if provider == "github_actions":
                item["chain_label"] = "Reusable workflow chain"
        if item not in evidence[standard]:
            evidence[standard].append(item)

    def inspect_job(job, owner, path, revision, inherited=None, depth=0):
        nonlocal dynamic
        if not enabled(job):
            return
        inherited = inherited or {}
        rows, unresolved = matrix_rows(job)
        steps = [step for step in job.get("steps", []) if enabled(step)] if isinstance(job.get("steps", []), list) else []
        used = str(job.get("uses", ""))
        # This is the standards repository's own CI, not a collection-facing
        # reusable workflow. It grants no requirement and is outside pin checks.
        if used.split("@", 1)[0].lower() == STANDARDS_REPOSITORY + "/.github/workflows/gh-workflow-lint.yml":
            return
        central_prefix = STANDARDS_REPOSITORY + "/.github/workflows/"
        if used.lower().startswith(central_prefix):
            pointer = re.fullmatch(r"[\w.-]+/[\w.-]+/\.github/workflows/[\w.-]+\.ya?ml@(\S+)", used)
            invalid = any(key in job for key in ("steps", "runs-on")) or not pointer or "${{" in used or (
                pointer and pointer[1].startswith(("refs/heads/", "refs/tags/")))
            if invalid:
                workflow_errors.append("Invalid centralized workflow call: use jobs.<job>.uses with a workflow file and literal ref, without steps or runs-on.")
                return
        if re.fullmatch(r"ansible-collections/partner-certification-checker/\.github/workflows/certification-reusable\.ya?ml@.+", used):
            record("certification", owner, path, revision, "Partner certification checker")
        if re.fullmatch(r"(?:ansible-network/github_actions|ansible/ansible-content-actions)/\.github/workflows/changelog\.ya?ml@.+", used):
            record("changelog", owner, path, revision, "Changelog reusable workflow")
        units_job = bool(re.fullmatch(r"ansible/ansible-content-actions/\.github/workflows/unit\.ya?ml@.+", used))
        integration_job = bool(re.fullmatch(r"ansible/ansible-content-actions/\.github/workflows/integration\.ya?ml@.+", used))
        if units_job:
            record("unit_tests", owner, path, revision, "Content-actions unit workflow")
            dynamic = True
        if integration_job:
            record("integration_tests", owner, path, revision, "Content-actions integration workflow")
            integration_modes.add("integration")
        for row in rows:
            raw_inputs = job.get("with", {})
            inputs = {key: resolve(value, row, inherited) for key, value in raw_inputs.items()} if isinstance(raw_inputs, dict) else {}
            unit_steps = []
            for step in steps:
                step_inputs = step.get("with", {}) if isinstance(step.get("with", {}), dict) else {}
                action = str(step.get("uses", "")).split("@", 1)[0]
                kind = resolve(step_inputs.get("testing-type", ""), row, inherited)
                text = resolve(commands(step), row, inherited)
                if action.startswith("./") and depth < 2:
                    action_path = str(PurePosixPath(action[2:]))
                    nested_inputs = {key: resolve(value, row, inherited) for key, value in step_inputs.items()}
                    action_key = (owner, action_path, revision, json.dumps(nested_inputs, sort_keys=True))
                    if action_key not in action_visited:
                        action_visited.add(action_key)
                        action_data = {}
                        for suffix in ("action.yml", "action.yaml"):
                            candidate = parse(owner, action_path + "/" + suffix, revision, workflow_errors)
                            if candidate:
                                action_data = candidate
                                action_path += "/" + suffix
                                break
                        runs = action_data.get("runs", {})
                        if isinstance(runs, dict) and runs.get("using") == "composite":
                            defaults = action_data.get("inputs", {})
                            defaults = {key: value.get("default", "") for key, value in defaults.items() if isinstance(value, dict)} if isinstance(defaults, dict) else {}
                            nested_inputs = {**defaults, **nested_inputs}
                            inspect_job({"steps": runs.get("steps", [])}, owner, action_path, revision, nested_inputs, depth + 1)
                        else:
                            test_uncertainty.append(f"Local action could not be inspected statically: {action_path}")
                for mode, standard in (("units", "unit_tests"), ("integration", "integration_tests"), ("windows-integration", "integration_tests"), ("network-integration", "integration_tests")):
                    if (action == "ansible-community/ansible-test-gh-action" and kind == mode and mode in {"units", "integration"}) or command_test(text, mode):
                        record(standard, owner, path, revision, f"Configured {mode} test job")
                        if standard == "integration_tests":
                            integration_modes.add(mode)
                        if mode == "units":
                            unit_steps.append(step)
                action_name = action.rsplit("/", 1)[-1].lower()
                if "changelog" in action_name and re.search(r"(?:^|[-_])(?:check(?:er)?|validate|lint)(?:[-_]|$)", action_name):
                    record("changelog", owner, path, revision, "Changelog action")
                if re.search(r"(?:^|[;&|\n])\s*(?:antsibull-changelog\s+lint\b|make\s+changelog[-_]?(?:check|lint)\b|(?:python[\d.]*\s+)?[^\s;|]*(?:check[-_]changelog|changelog[-_]check)[^\s;|]*)", text, re.I):
                    record("changelog", owner, path, revision, "Changelog validation command")
            if units_job or unit_steps:
                dynamic = dynamic or unresolved
                # Only bindings from jobs that actually run units contribute to unit-test Core coverage.
                nodes = [job.get("env", {})]
                if units_job:
                    nodes.append(job.get("with", {}))
                for step in unit_steps:
                    nodes.extend([step.get("env", {}), step.get("with", {})])
                for node in nodes:
                    for key, value in node.items() if isinstance(node, dict) else []:
                        if str(key).casefold() in CORE_KEYS | {"ansible", "ansible_version"}:
                            value = resolve(value, row, inherited)
                            tested.update(versions(value))
                            dynamic = dynamic or (isinstance(value, str) and "${{" in value)
                for step in unit_steps:
                    text = resolve(commands(step), row, inherited)
                    tested.update(version for value in CORE_INSTALL.findall(text) for version in versions(value))
                # Make-driven workflows conventionally set matrix.ansible or matrix.versions.ansible.
                if unit_steps:
                    for key, value in row.items():
                        if key in {"ansible", "ansible_version", "ansible-core-version"}:
                            tested.update(versions(value))
                        elif isinstance(value, dict):
                            tested.update(versions(value.get("ansible")))
                if units_job:
                    inferred.update(re.findall(r"\bunit-py[\d.]+-(2\.\d+)(?![\d.])", str(inputs.get("extra_matrix_entries", ""))))
                record("unit_core_versions", owner, path, revision, "Unit-test Core configuration")
            match = REUSABLE.fullmatch(used)
            central = bool(match and match[1].lower() == STANDARDS_REPOSITORY
                           and match[2].removeprefix(".github/workflows/") in CENTRAL_WORKFLOWS)
            if (depth == 0 or central and depth < 3) and (match or used.startswith("./.github/workflows/")):
                if match:
                    called_owner, called_path, called_ref = match.groups()
                else:
                    called_owner, called_path, called_ref = owner, used[2:], revision
                if called_owner != owner:
                    public_key = (called_owner, "public")
                    try:
                        if public_key not in cache:
                            public = api.data(f"/repos/{called_owner}")
                            cache[public_key] = isinstance(public, dict) and public.get("private") is False and public.get("visibility", "public") == "public"
                    except RuntimeError:
                        cache[public_key] = False
                    if not cache[public_key]:
                        workflow_errors.append("A reusable workflow could not be inspected as public")
                        continue
                caller_source = {"url": source_url(owner, revision, path), "label": f"{owner}: {path}"}
                target_source = {"url": source_url(called_owner, called_ref, called_path), "label": f"{called_owner}: {called_path}@{called_ref}"}
                chain = [*github_chains.get((owner, path, revision), [caller_source]), target_source]
                github_chains[(called_owner, called_path, called_ref)] = chain
                if central:
                    # Verify the exact counterpart/ref. The central workflow
                    # owns its implementation, including the unit-test matrix.
                    called = parse(called_owner, called_path, called_ref, workflow_errors)
                    filename = called_path.removeprefix(".github/workflows/")
                    valid = reusable_workflow(called)
                    invocation = {"workflow": filename, "ref": called_ref,
                                  "direct": owner.lower() == slug.lower() and depth == 0,
                                  "status": "verified" if valid else "not_verified",
                                  "sha_pinned": bool(re.fullmatch(r"[a-fA-F0-9]{40}", called_ref)),
                                  "caller_url": caller_source["url"], "url": target_source["url"]}
                    if invocation not in standards_workflows:
                        standards_workflows.append(invocation)
                    if not valid:
                        workflow_errors.append(f"Centralized workflow unavailable or not reusable: {filename}@{called_ref}")
                        continue
                    for standard in CENTRAL_WORKFLOWS[filename]:
                        record(standard, owner, path, revision, f"Centralized standards: {filename}@{called_ref}", chain=chain)
                        centrally_managed.add(standard)
                        if invocation["direct"]:
                            direct_central.add(standard)
                scan(called_owner, called_path, called_ref, inputs, depth + 1)

    def scan(owner, path, revision, inputs=None, depth=0):
        key = (owner, path, revision, json.dumps(inputs or {}, sort_keys=True))
        if key in visited:
            return
        visited.add(key)
        before = len(workflow_errors)
        data = parse(owner, path, revision, workflow_errors)
        if not data and len(workflow_errors) == before and depth:
            workflow_errors.append(f"Referenced workflow unavailable: {path}")
        call = data.get("on", {}).get("workflow_call", {}) if isinstance(data.get("on"), dict) else {}
        defaults = call.get("inputs", {}) if isinstance(call, dict) else {}
        resolved = {name: value.get("default", "") for name, value in defaults.items() if isinstance(value, dict)} if isinstance(defaults, dict) else {}
        resolved.update(inputs or {})
        # The external-team tier explicitly accepts named workflow evidence.
        # This establishes configuration, never successful execution or coverage.
        jobs = data.get("jobs", {})
        if tier == 3 and owner.lower() == slug.lower() and depth == 0 and isinstance(jobs, dict) and any(enabled(job) for job in jobs.values()):
            name = str(data.get("name") or PurePosixPath(path).stem)
            if re.search(r"(?:^|[^a-z])unit(?:s|[-_ ]?tests?)?(?:$|[^a-z])", name, re.I):
                record("unit_tests", owner, path, revision, f"Unit workflow declared: {name} (configuration only)")
            if re.search(r"(?:^|[^a-z])certification(?:$|[^a-z])", name + " " + PurePosixPath(path).stem, re.I):
                record("certification", owner, path, revision, f"Certification workflow declared: {name} (configuration only)")
        for job in data.get("jobs", {}).values() if isinstance(data.get("jobs"), dict) else []:
            inspect_job(job, owner, path, revision, resolved, depth)

    # Configuration discovery is independent of the Actions execution inventory:
    # disabled/unregistered workflow files still describe configured standards.
    paths, tree_complete = set(), False
    try:
        tree_key = (slug, ref, "ci_tree")
        if tree_key not in cache:
            tree = api.data(f"/repos/{slug}/git/trees/{ref}", {"recursive": "1"})
            if not isinstance(tree, dict) or not isinstance(tree.get("tree"), list) or tree.get("truncated"):
                raise ValueError("Incomplete repository tree")
            cache[tree_key] = [item["path"] for item in tree["tree"] if item.get("type") == "blob"]
        paths.update(cache[tree_key])
        tree_complete = True
    except (RuntimeError, ValueError, KeyError):
        workflow_errors.append("Repository CI file discovery unavailable or incomplete")
    github_paths = {path for path in paths if re.fullmatch(r"\.github/workflows/[^/]+\.ya?ml", path)}
    github_paths.update(workflow["path"] for workflow in workflows or []
                        if re.fullmatch(r"\.github/workflows/[^/]+\.ya?ml", str(workflow.get("path", ""))))
    if github_paths:
        disabled = [workflow for workflow in workflows or [] if workflow.get("path") in github_paths
                    and workflow.get("state") not in {None, "active"}]
        notes = [f"{workflow['path']}: {workflow['state']} (configuration retained; workflow is not enabled)." for workflow in disabled]
        if workflows is None:
            notes.append("GitHub workflow enablement could not be retrieved.")
        providers.append({"id": "github_actions", "name": "GitHub Actions", "notes": notes,
                          "sources": [{"url": source_url(slug, ref, path), "label": path} for path in sorted(github_paths)]})
    for path in sorted(github_paths):
        scan(slug, path, ref)
    if standards_workflows:
        github = next(provider for provider in providers if provider["id"] == "github_actions")
        github["notes"].extend(f"Centralized standards: {item['workflow']}@{item['ref']} ({item['status'].replace('_', ' ')}; {'SHA pinned' if item['sha_pinned'] else 'tag or branch ref'})." for item in standards_workflows)
        github["sources"].extend({"url": item["url"], "label": f"collections-standards/{item['workflow']}@{item['ref']}"} for item in standards_workflows)

    # Only recognized pipeline roots are entry points; arbitrary scripts and
    # unreferenced templates never count as configured CI jobs.
    azure_paths = {path for path in paths if re.fullmatch(r"(?:.*/)?azure-pipelines(?:[._-][\w.-]+)?\.ya?ml", path)
                   and "templates" not in PurePosixPath(path).parts}
    declared_azure_paths = policy.get("azure_pipeline_paths", {}).get(slug, [])
    azure_paths.update(declared_azure_paths)
    if not tree_complete:
        azure_paths.update((".azure-pipelines/azure-pipelines.yml", ".azure-pipelines/azure-pipelines.yaml", "azure-pipelines.yml", "azure-pipelines.yaml"))
    github_test_uncertainty = list(test_uncertainty)
    azure_errors = []
    trace = AzureTrace(lambda path: read(slug, path, ref, azure_errors))
    roots = []
    for path in sorted(azure_paths):
        if read(slug, path, ref, azure_errors) is not None:
            roots.append(path)
            trace.pipeline(path)
        elif path in declared_azure_paths:
            azure_errors.append(f"Configured Azure pipeline root unavailable: {path}")
    if roots or declared_azure_paths:
        providers.append({"id": "azure_pipelines", "name": "Azure Pipelines", "notes": trace.notes + azure_errors,
                          "sources": [{"url": source_url(slug, ref, path), "label": path} for path in sorted(set(roots) | set(declared_azure_paths))]})
    test_uncertainty.extend(trace.notes + azure_errors)
    for hit in trace.hits:
        for standard, kinds in AZURE_KINDS.items():
            if hit["kind"] in kinds:
                record(standard, slug, hit["path"], ref, f"Azure invocation resolved: {hit['command']}", "azure_pipelines", hit["chain"])
        standard = {"units": "unit_tests", "integration": "integration_tests"}.get(hit["kind"])
        if standard == "integration_tests":
            integration_modes.add(hit["mode"])
    if evidence["integration_tests"]:
        check_notes["integration_tests"].append("Integration configuration detected; execution and target selection remain unverified.")
        if powershell and "windows-integration" not in integration_modes:
            check_notes["integration_tests"].append("Windows module coverage requires verification: detected integration mode does not establish windows-integration coverage.")
    if roots and trace.notes:
        for standard in ("unit_tests", "integration_tests", "unit_core_versions"):
            check_notes[standard].append("Some Azure invocation paths remain unresolved; see CI provider notes. Positive evidence from either provider is retained.")

    dependabot_errors, dependabot = [], {}
    dependabot_path = ".github/dependabot.yml"
    for path in (".github/dependabot.yml", ".github/dependabot.yaml"):
        current = parse(slug, path, ref, dependabot_errors)
        if current:
            dependabot, dependabot_path = current, path
            break
    updates = dependabot.get("updates", [])
    if any(isinstance(item, dict) and item.get("package-ecosystem") == "github-actions"
           for item in (updates if isinstance(updates, list) else [])):
        record("dependabot", slug, dependabot_path, ref, "Dependabot github-actions entry")

    minimum_core = policy.get("minimum_core_version", DEFAULT_MINIMUM_CORE)
    runtime_errors = []
    runtime = parse(slug, "meta/runtime.yml", ref, runtime_errors)
    support_status, support_observed = core_support_result(runtime.get("requires_ansible"), minimum_core)
    if runtime_errors:
        support_status, support_observed = "unknown", "; ".join(runtime_errors) + ". The declared minimum Core version could not be verified."
    if runtime:
        record("minimum_core_version", slug, "meta/runtime.yml", ref, "Declared requires_ansible range")

    remediation = {
        "certification": "Call collections-standards/.github/workflows/certification.yml.",
        "unit_tests": "Call collections-standards/.github/workflows/units.yml.",
        "integration_tests": "Add an integration-test job using an accepted action, reusable workflow, make integration, or ansible-test integration.",
        "unit_core_versions": "Delegate Core-version coverage to collections-standards/.github/workflows/units.yml.",
        "changelog": "Call collections-standards/.github/workflows/changelog.yml.",
        "docs_lint": "Call collections-standards/.github/workflows/docs-lint.yml.",
        "sonarcloud": "Call collections-standards/.github/workflows/sonarcloud.yml.",
        "dependabot": "Add a github-actions update entry to .github/dependabot.yml.",
        "minimum_core_version": f"Declare an accurately supported requires_ansible range at or above {minimum_core} in meta/runtime.yml.",
        "workflow_pins": "Pin every collections-standards workflow call to a full 40-character commit SHA.",
    }
    checks = []
    covered = tested | inferred
    standards_sha = latest_standards_sha(api)
    availability = {filename: standards_workflow_status(api, standards_sha, filename) for filename in CENTRAL_WORKFLOWS}
    for standard, title in STANDARD_TITLES.items():
        level = requirement_level(standard, tier, powershell)
        flexible = tier == 3 and standard in {"certification", "unit_tests"}
        adopted = direct_central if tier is not None else centrally_managed
        github_evidence = [item for item in evidence[standard] if item.get("provider") == "github_actions"]
        provider = select_provider(standard, slug, policy, evidence[standard], centrally_managed, bool(roots or declared_azure_paths), bool(github_paths)) if standard in AZURE_KINDS else None
        if flexible and github_evidence and not policy.get("check_providers", {}).get(slug, {}).get(standard):
            provider = "github_actions"
        errors = dependabot_errors if standard == "dependabot" else workflow_errors + (test_uncertainty if standard in {"unit_tests", "integration_tests", "unit_core_versions"} else [])
        status = "pass" if evidence[standard] else "unknown" if errors else "fail"
        observed = "; ".join(dict.fromkeys(item["label"] for item in evidence[standard])) or "No accepted configuration found."
        confidence = "explicit"
        if standard == "minimum_core_version":
            status, observed, errors = support_status, support_observed, []
        if standard == "workflow_pins":
            unpinned = [item for item in standards_workflows if not item["sha_pinned"]]
            status = "fail" if unpinned else "unknown" if workflow_errors or not standards_workflows else "pass"
            observed = ("Central workflow calls without full commit-SHA pins: " + "; ".join(f"{item['workflow']}@{item['ref']}" for item in unpinned) + "." if unpinned else
                        "No central workflow calls could be verified for commit pinning." if not standards_workflows else
                        "Some workflow sources could not be resolved; complete commit pinning could not be verified." if workflow_errors else
                        f"All {len(standards_workflows)} inspected central workflow calls use full commit-SHA pins.")
            errors = []
            evidence[standard] = [{"url": item["caller_url"], "label": f"{item['workflow']}@{item['ref']}", "provider": "github_actions"} for item in standards_workflows]
            if (roots or tier == 3) and not standards_workflows and not workflow_errors:
                status, observed = "not_applicable", "No collection-facing central GitHub workflow callers are configured; shared-workflow pins do not apply to Azure jobs."
                if tier == 3:
                    observed = "No central workflow callers are configured; optional central adoption is not a prerequisite for Tier 3."
        if standard in CENTRAL_REQUIRED and not flexible:
            # Local commands, action wrappers, and matrices remain evidence,
            # but only the verified central counterpart grants a pass.
            errors = workflow_errors
            status = "pass" if standard in adopted else "unknown" if errors else "fail"
            if standard not in adopted:
                designation = "Recommended" if level == "recommended" else "Required"
                if errors:
                    observed = f"{designation} shared workflow {CENTRAL_REQUIRED[standard]} not verified."
                elif level == "recommended":
                    observed = f"Recommended shared workflow not configured: {CENTRAL_REQUIRED[standard]}."
                else:
                    observed = f"Missing required shared workflow: {CENTRAL_REQUIRED[standard]}."
                if evidence[standard]:
                    observed += (" Local configuration was detected; direct shared adoption remains recommended." if level == "recommended" else
                                 " Collection-managed configuration was detected; it does not satisfy the centralized workflow requirement.")
                if tier is not None and standard in centrally_managed:
                    observed += " Only an indirect central call was verified; direct jobs.<job>.uses is needed to satisfy shared-workflow adoption."
                if availability[CENTRAL_REQUIRED[standard]] == "not_reusable":
                    status = "unknown"
                    observed = f"{'Optional central target unavailable' if level == 'recommended' else 'Central blocker'}: {CENTRAL_REQUIRED[standard]} does not expose workflow_call with an enabled job at the latest inspected commit. A valid reusable caller cannot be configured until collections-standards exposes this workflow."
                    record(standard, STANDARDS_REPOSITORY, f".github/workflows/{CENTRAL_REQUIRED[standard]}", standards_sha, "Central workflow is not reusable")
        if flexible:
            status = "pass" if github_evidence else "unknown" if errors else "fail"
            observed = "; ".join(dict.fromkeys(item["label"] for item in github_evidence)) or "No accepted configuration found."
            evidence[standard] = github_evidence
        if standard == "unit_core_versions":
            if standard in adopted:
                confidence = "delegated"
                observed = "Core-version coverage is managed by the shared units workflow."
            if covered:
                observed += " Detected unit-test versions (informational): " + ", ".join("stable-" + value if value[0].isdigit() else value for value in sorted(covered)) + "."
            if dynamic:
                observed += " Some coverage is generated at run time."
            if inferred:
                observed += " Includes versions inferred from extra_matrix_entries."
        if status == "unknown" and errors:
            observed += " " + "; ".join(dict.fromkeys(errors)) + "."
        if standard == "sonarcloud":
            check_notes[standard].append("Scanner configuration is checked; secret existence, coverage artifacts, and the SonarCloud quality gate are not verified.")
        extra = {"evaluation_provider": provider} if provider else {}
        if provider in {"azure_pipelines", "mixed"}:
            github_status, github_observed = status, observed
            extra, relevant = azure_result(standard, trace.hits, trace.notes + azure_errors + ([] if tree_complete else ["Repository CI discovery incomplete"]), policy, runtime.get("requires_ansible"))
            status, observed = extra.pop("status"), extra.pop("observed")
            if tier == 3 and standard == "certification":
                certified = [hit for hit in trace.hits if hit["kind"] == "collection_import"]
                status = "pass" if certified else "unknown" if trace.notes or azure_errors or not tree_complete else "fail"
                observed = "Azure Pipelines: " + ("; ".join(hit["command"] for hit in certified) or "No certification/import-validation invocation verified.")
                extra.update(requirement="Configure an Azure certification or collection import-validation workflow; central GitHub adoption is optional for Tier 3.",
                             required_versions=[], missing_versions=[], missing_components=[] if certified else ["certification/import validation"])
            confidence = "explicit"
            evidence[standard] = [item for item in evidence[standard] if item.get("provider") == "azure_pipelines"]
            if not evidence[standard]:
                evidence[standard] = [{**source, "provider": "azure_pipelines"} for source in next((p["sources"] for p in providers if p["id"] == "azure_pipelines"), [])]
            if provider == "mixed":
                status = "fail" if status == github_status == "fail" else "unknown"
                observed = "No verified owner for this check in mixed CI. GitHub Actions: " + github_observed + " " + observed
                github_requirement = ("configure a certification workflow or a unit-test implementation; central adoption is optional for Tier 3" if flexible else
                                      f"directly call collections-standards/.github/workflows/{CENTRAL_REQUIRED[standard]}" if standard in CENTRAL_REQUIRED else "configure integration testing")
                extra.update(evaluation_provider="mixed", basis="mixed_configuration",
                             requirement=f"GitHub Actions: {github_requirement}; or {extra['requirement']}")
        elif standard in CENTRAL_REQUIRED:
            observed = "GitHub Actions: " + observed
        elif standard == "integration_tests" and provider == "github_actions":
            evidence[standard] = [item for item in evidence[standard] if item.get("provider") == "github_actions"]
            status = "pass" if evidence[standard] else "unknown" if workflow_errors or github_test_uncertainty else "fail"
            observed = "GitHub Actions: " + ("; ".join(dict.fromkeys(item["label"] for item in evidence[standard])) or "No accepted integration invocation found.")
        if standard == "dependabot" and not github_paths and tree_complete:
            status, observed = "not_applicable", "No GitHub Actions workflow files found; github-actions dependency updates do not apply."
        if tier is None and powershell and standard in POWERSHELL_EXEMPT:
            status, observed = "not_applicable", "Exempt: configured as a PowerShell module collection."
            check_notes[standard] = []
        if tier is not None:
            if provider == "github_actions" and standard in CENTRAL_REQUIRED:
                extra["requirement"] = ("Configure a certification workflow; the central certification caller is optional for Tier 3." if flexible and standard == "certification" else
                                        "Configure make units, ansible-test units, or a unit/units-named workflow; central adoption is optional for Tier 3." if flexible else
                                        f"{'Recommended: directly call' if level == 'recommended' else 'Directly call'} collections-standards/.github/workflows/{CENTRAL_REQUIRED[standard]}.")
            if level == "not_applicable":
                status, observed = "not_applicable", "Exempt: Tier 2 PowerShell and validated-content collections do not require unit tests, shared unit-version coverage, or SonarCloud."
                extra.update(requirement="Not required for this collection tier.", required_versions=[], missing_versions=[], missing_components=[])
                check_notes[standard] = []
            elif level == "informational":
                status = "not_applicable"
                observed = "Tier 3 has no mandatory shared unit-test Core matrix."
                if covered:
                    observed += " Configured unit versions (informational): " + ", ".join(sorted(covered)) + "."
                extra.update(requirement="Configured unit-test Core versions are informational for Tier 3.", required_versions=[], missing_versions=[], missing_components=[])
            if level == "recommended":
                check_notes[standard].append("Recommended for Tier 3; this result does not affect the compliance verdict.")
        checks.append({"id": standard, "title": title, "status": status, "observed": observed,
                       "level": level,
                       "remediation": remediation[standard] if status in {"fail", "unknown"} else "",
                       "confidence": confidence, "basis": "centralized_workflow" if standard in adopted else "configuration",
                       "sources": evidence[standard], "notes": check_notes[standard], **extra})
    for check in checks:
        filename = CENTRAL_REQUIRED.get(check["id"])
        plan = build_remediation(repo, check, providers, policy, head_sha, standards_sha, availability.get(filename, "reusable"))
        if plan:
            check["remediation"] = plan["summary"]
            check["remediation_plan"] = plan
    state = compliance_state(checks)
    profile = "externally_owned" if tier == 3 else "powershell" if powershell else "validated_content" if tier == 2 else "python" if tier == 1 else "standard"
    return {"state": state, "tier": tier, "profile": profile,
            "required_core_versions": next((check.get("required_versions", []) for check in checks if check["id"] == "unit_core_versions" and check["status"] != "not_applicable"), []), "minimum_core_version": minimum_core, "checks": checks, "basis": "default_branch_configuration",
            "commit_sha": head_sha, "missing_versions": next((check.get("missing_versions", []) for check in checks if check["id"] == "unit_core_versions" and check["status"] != "not_applicable"), []), "remediation_standards_sha": standards_sha,
            "providers": providers, "discovery_complete": tree_complete, "integration_modes": sorted(integration_modes),
            "standards_workflows": standards_workflows}
