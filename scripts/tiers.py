"""S1 compliance tiers: which shared workflows a repository must call, by owner and collection kind."""
import re

# Each dashboard check belongs to one team standard. S1 is tiered; S5 applies
# only to team-owned repositories (tiers 1 and 2).
STANDARD_IDS = {
    "certification": "S1", "unit_tests": "S1", "unit_core_versions": "S1", "changelog": "S1",
    "docs_lint": "S1", "sonarcloud": "S1", "workflow_pins": "S1",
    "integration_tests": "S2", "dependabot": "S3", "minimum_core_version": "S4", "codeowners": "S5",
}
KIND_LISTS = {
    "powershell": "powershell_repositories",
    "validated_content": "validated_content_repositories",
    "other_team": "other_team_repositories",
}
KIND_LABELS = {
    "python": "Python collection", "powershell": "PowerShell collection",
    "validated_content": "Validated content", "other_team": "Owned by another team",
}
# Requirement levels that differ from "required". Shared workflow commit pins
# stay required in every tier for any shared caller that is present.
TIER_LEVELS = {
    1: {},
    2: {"unit_tests": "not_applicable", "unit_core_versions": "not_applicable", "sonarcloud": "not_applicable"},
    3: {"unit_core_versions": "not_applicable", "changelog": "recommended", "docs_lint": "recommended", "sonarcloud": "recommended",
        "codeowners": "not_applicable"},
}
# In tier 3 these requirements accept any recognized implementation, not only the shared caller.
TIER3_FLEXIBLE = {"certification", "unit_tests"}


def validate_tier_lists(policy):
    seen = {}
    for kind, key in KIND_LISTS.items():
        values = policy.get(key, [])
        if not isinstance(values, list) or any(
            not isinstance(value, str) or not re.fullmatch(r"[\w.-]+/[\w.-]+", value) for value in values
        ):
            raise ValueError(f"compliance.{key} must contain owner/repository strings")
        for value in values:
            other = seen.setdefault(value.lower(), key)
            if other != key:
                raise ValueError(f"{value} is listed in both compliance.{other} and compliance.{key}; a repository has exactly one tier")


def repository_profile(slug, policy):
    policy = policy or {}
    kind = next((kind for kind, key in KIND_LISTS.items()
                 if slug.lower() in {value.lower() for value in policy.get(key, [])}), "python")
    tier = 3 if kind == "other_team" else 2 if kind in {"powershell", "validated_content"} else 1
    return {"tier": tier, "collection_kind": kind, "owned": kind != "other_team",
            "tier_label": f"Tier {tier} · {KIND_LABELS[kind]}"}


def requirement_level(standard, tier):
    return TIER_LEVELS.get(tier, {}).get(standard, "required")
