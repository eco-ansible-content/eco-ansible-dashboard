"""Confirmed ownership tiers, separate from the CI provider used by each check."""

if __package__:
    from .standard_definitions import CHECKS
else:
    from standard_definitions import CHECKS

TIER_TWO_EXEMPT = {key for key, check in CHECKS.items() if check['tiers']['2'] == 'not_applicable'}


def repository_tier(slug, policy):
    return next((tier for name, tier in policy.get("repository_tiers", {}).items()
                 if name.lower() == slug.lower()), None)


def requirement_level(standard, tier, powershell=False):
    if tier is None:
        return "not_applicable" if powershell and standard in TIER_TWO_EXEMPT else "required"
    return CHECKS[standard]['tiers'][str(tier)]


def compliance_state(checks):
    statuses = {check["status"] for check in checks if check.get("level", "required") == "required"}
    return "non_compliant" if "fail" in statuses else "unknown" if "unknown" in statuses else "compliant"
