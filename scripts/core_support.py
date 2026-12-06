"""Check the declared stable Ansible Core support floor without running collection code."""
from packaging.specifiers import InvalidSpecifier, SpecifierSet
from packaging.version import InvalidVersion, Version

if __package__:
    from .standard_definitions import DEFINITIONS
else:
    from standard_definitions import DEFINITIONS

DEFAULT_MINIMUM_CORE = DEFINITIONS['minimum_core_version']


def core_support_result(requirement, minimum=DEFAULT_MINIMUM_CORE):
    if requirement is None or isinstance(requirement, str) and not requirement.strip():
        return "fail", "requires_ansible is not declared in meta/runtime.yml."
    if not isinstance(requirement, str):
        return "unknown", "requires_ansible must be a version-range string."
    try:
        # Compare stable-release admission explicitly, including wildcard exclusions.
        declared = SpecifierSet("" if requirement.strip() == "*" else requirement, prereleases=False)
        for specifier in declared:
            value = Version(specifier.version.removesuffix(".*"))
            if value.is_prerelease or value.is_devrelease:
                return "unknown", f"requires_ansible: {requirement}. A prerelease/development range needs manual verification against the stable Core floor {minimum}."
        if declared.is_unsatisfiable():
            return "fail", f"requires_ansible: {requirement}. This range admits no supported stable version."
        if declared.is_subset(SpecifierSet(f">={minimum}", prereleases=False)):
            return "pass", f"requires_ansible: {requirement}. All admitted stable versions meet the minimum Core floor {minimum}."
        return "fail", f"requires_ansible: {requirement}. This range permits stable Core versions below the required floor {minimum}."
    except (InvalidSpecifier, InvalidVersion, ValueError):
        return "unknown", f"Could not verify requires_ansible: {requirement} against the minimum Core floor {minimum}."
