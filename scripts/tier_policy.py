"""Confirmed ownership tiers, separate from the CI provider used by each check."""

TIER_TWO_EXEMPT = {"unit_tests", "unit_core_versions", "sonarcloud"}
TIER_THREE_RECOMMENDED = {"changelog", "docs_lint", "sonarcloud", "dependabot"}


def repository_tier(slug, policy):
    return next((tier for name, tier in policy.get("repository_tiers", {}).items()
                 if name.lower() == slug.lower()), None)


def requirement_level(standard, tier, powershell=False):
    if (tier == 2 or tier is None and powershell) and standard in TIER_TWO_EXEMPT:
        return "not_applicable"
    if tier == 3:
        if standard == "unit_core_versions":
            return "informational"
        if standard in TIER_THREE_RECOMMENDED:
            return "recommended"
    return "required"


def compliance_state(checks):
    statuses = {check["status"] for check in checks if check.get("level", "required") == "required"}
    return "non_compliant" if "fail" in statuses else "unknown" if "unknown" in statuses else "compliant"
