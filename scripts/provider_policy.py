"""Provider-specific configuration verdicts; never executes pipeline code."""
import re

from packaging.specifiers import InvalidSpecifier, SpecifierSet


AZURE_KINDS = {
    "certification": {"collection_build", "collection_import", "ansible_lint", "sanity"},
    "unit_tests": {"units"}, "unit_core_versions": {"units"},
    "integration_tests": {"integration"}, "changelog": {"changelog"},
    "docs_lint": {"docs_lint"}, "sonarcloud": {"sonar_prepare", "sonar_analyze", "sonar_publish"},
}
VERSION_KEYS = ("unit_core_versions", "certification_core_versions", "sanity_core_versions")


def core_version(value):
    """A patch-level pin covers its stable Core series, never devel/milestone."""
    value = str(value).removeprefix("stable-")
    match = re.fullmatch(r"(2\.\d+)(?:\.\d+)?", value)
    return match[1] if match else value


def version_label(value):
    return "stable-" + value if value[:1].isdigit() else value


def azure_result(standard, hits, errors, policy, requires_ansible=None):
    relevant = [hit for hit in hits if hit["kind"] in AZURE_KINDS.get(standard, set())]
    result = {"status": "pass" if relevant else "unknown" if errors else "fail",
              "observed": "Azure Pipelines: " + ("; ".join(dict.fromkeys(hit["command"] for hit in relevant)) or "no accepted invocation found."),
              "basis": "azure_configuration", "evaluation_provider": "azure_pipelines",
              "required_versions": [], "detected_versions": [], "missing_versions": [], "missing_components": []}
    descriptions = {
        "certification": "Azure: configure collection build/import, Ansible lint and sanity coverage for the required Core versions.",
        "unit_tests": "Azure: invoke ansible-test units or the collection's established make units entry point.",
        "unit_core_versions": "Azure: run unit tests against every required Core series in the configured Azure policy.",
        "changelog": "Azure: configure a changelog validation invocation on the pull-request pipeline.",
        "docs_lint": "Azure: run antsibull-docs lint-collection-docs with --plugin-docs.",
        "sonarcloud": "Azure: configure SonarCloud Prepare, Analyze and Publish tasks together in a reachable job.",
    }
    result["requirement"] = descriptions.get(standard, "Azure: configure integration testing; no fixed Core-version matrix is required.")
    if standard == "sonarcloud":
        # Preparation and analysis are job-scoped; unrelated tasks in separate
        # jobs must not accidentally establish a working scanner lifecycle.
        scopes = {hit.get("scope") for hit in relevant}
        required = AZURE_KINDS[standard]
        if not any(required <= {hit["kind"] for hit in relevant if hit.get("scope") == scope} for scope in scopes):
            result["status"] = "unknown" if errors else "fail"
            result["missing_components"] = ["SonarCloud Prepare, Analyze and Publish in the same job"]
            result["observed"] += " Missing: SonarCloud Prepare, Analyze and Publish together in one job."
    if standard in {"unit_core_versions", "certification"}:
        settings = policy.get("azure_pipelines", {})
        required = settings.get("unit_core_versions" if standard == "unit_core_versions" else "certification_core_versions", [])
        if standard == "certification":
            required = [*required, *settings.get("sanity_core_versions", [])]
            present = {hit["kind"] for hit in relevant}
            result["missing_components"] = [label for kind, label in (
                ("collection_build", "collection build"), ("collection_import", "collection import validation"),
                ("ansible_lint", "Ansible lint"), ("sanity", "ansible-test sanity")) if kind not in present]
            # The central certification policy skips releases explicitly below
            # requires_ansible. Keep unit policy independent of support metadata.
            if isinstance(requires_ansible, str):
                try:
                    declared = SpecifierSet(requires_ansible)
                    lower = [spec.version for spec in declared if spec.operator in {">=", ">"} and re.fullmatch(r"2\.\d+(?:\.\d+)?", spec.version)]
                    if lower:
                        floor = max(tuple(map(int, version.split(".")[:2])) for version in lower)
                        required = [v for v in required if not core_version(v)[:1].isdigit() or tuple(map(int, core_version(v).split("."))) >= floor]
                except InvalidSpecifier:
                    pass
        required = sorted({core_version(value) for value in required}, key=lambda value: (not value[:1].isdigit(), tuple(map(int, value.split("."))) if value[:1].isdigit() else value))
        detected = sorted({core_version(version) for hit in relevant if hit["kind"] == ("units" if standard == "unit_core_versions" else "sanity") for version in hit["versions"]})
        missing = [version for version in required if version not in detected]
        result.update(required_versions=required, detected_versions=detected, missing_versions=missing)
        incomplete_versions = any(not hit["versions"] for hit in relevant if hit["kind"] in {"units", "sanity"})
        # A missing policy is uncertainty, never permission to accept any matrix.
        policy_complete = bool(settings.get("unit_core_versions")) if standard == "unit_core_versions" else all(settings.get(key) for key in ("certification_core_versions", "sanity_core_versions"))
        if not policy_complete or not required:
            result["status"] = "unknown"
            result["observed"] += " Required Azure Core-version policy is not configured."
        else:
            gaps = missing or result["missing_components"]
            result["status"] = ("unknown" if errors or incomplete_versions else "fail") if gaps else "pass"
            result["observed"] = "Azure Pipelines. Required Core: " + ", ".join(map(version_label, required))
            result["observed"] += ". Detected: " + (", ".join(map(version_label, detected)) or "none verified")
            result["observed"] += ". Missing" + (" or unverified" if result["status"] == "unknown" else "") + ": " + (", ".join(map(version_label, missing)) or "none") + "."
            if result["missing_components"]:
                result["observed"] += " Missing components: " + ", ".join(result["missing_components"]) + "."
    if result["status"] == "unknown" and errors:
        result["observed"] += " Unresolved evidence: " + "; ".join(dict.fromkeys(errors)) + "."
    return result, relevant


def select_provider(standard, slug, policy, evidence, centrally_managed, has_azure, has_github):
    override = policy.get("check_providers", {}).get(slug, {}).get(standard)
    if override:
        return override
    if standard in centrally_managed:
        return "github_actions"
    providers = {item.get("provider") for item in evidence}
    if "azure_pipelines" in providers:
        return "azure_pipelines"
    if "github_actions" in providers:
        return "github_actions"
    # No evidence means no known owner. Offer both implementations in mixed CI
    # instead of arbitrarily forcing a migration to either provider.
    if has_azure and has_github:
        return "mixed"
    return "azure_pipelines" if has_azure else "github_actions"
