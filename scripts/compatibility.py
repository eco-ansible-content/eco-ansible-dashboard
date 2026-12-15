"""Read declared Core requirements from repository metadata without executing CI."""
import base64
import json
import re
from urllib.parse import quote

import yaml

CORE_KEYS = {"ansible-core-version", "ansible-version", "ansible_version", "ansible_core_version"}
VERSION = re.compile(r"^(?:stable-|v)?(2\.\d+(?:\.\d+)?|devel|milestone)$")
REUSABLE = re.compile(r"^([\w.-]+/[\w.-]+)/(.github/workflows/[\w./-]+)@(.+)$")
CORE_INSTALL = re.compile(
    r"(?:https?://github\.com/ansible/ansible/archive/(?:refs/heads/)?|"
    r"(?:git\+)?https?://github\.com/ansible/ansible(?:\.git)?@|ansible-core==)"
    r"(\$\{\{[^}]+\}\}|(?:stable-)?2\.\d+(?:\.\d+)?|devel|milestone)"
)


def document(text):
    # BaseLoader preserves version strings such as unquoted 2.20 and cannot build objects.
    result = yaml.load(text, Loader=yaml.BaseLoader)
    return result if isinstance(result, dict) else {}


def versions(values):
    result = set()
    if isinstance(values, str):
        match = VERSION.fullmatch(values.strip())
        if match:
            result.add(match.group(1))
        elif values.strip().startswith("["):
            try:
                result.update(versions(json.loads(values)))
            except (ValueError, TypeError):
                pass
    elif isinstance(values, list):
        for value in values:
            result.update(versions(value))
    return result


def source_url(slug, ref, path):
    return f"https://github.com/{slug}/blob/{quote(ref, safe='')}/{quote(path, safe='/')}"


def collect_compatibility(api, repo, head_sha=None):
    """Return the requires_ansible declaration from the default branch's meta/runtime.yml."""
    slug = repo["full_name"]
    ref = head_sha or repo.get("default_branch") or "HEAD"
    result = {"supported": None, "supported_source": None, "basis": "default_branch", "notes": []}
    cache = getattr(api, "compatibility_cache", None)
    if cache is None:
        cache = api.compatibility_cache = {}
    key = (slug, "meta/runtime.yml", ref)
    if key not in cache:
        try:
            response = api.data(f"/repos/{slug}/contents/meta/runtime.yml", {"ref": ref})
            text = base64.b64decode(response["content"], validate=False).decode("utf-8") if (
                isinstance(response, dict) and response.get("type") == "file"
                and response.get("encoding") == "base64" and response.get("size", 0) <= 500_000
            ) else None
        except (RuntimeError, ValueError, UnicodeError, KeyError) as error:
            if getattr(error, "status", None) != 404:
                result["notes"].append("Could not read meta/runtime.yml")
            text = None
        cache[key] = text
    try:
        metadata = document(cache[key]) if cache[key] else {}
    except yaml.YAMLError:
        result["notes"].append("Could not parse meta/runtime.yml")
        metadata = {}
    if isinstance(metadata.get("requires_ansible"), str):
        result["supported"] = metadata["requires_ansible"]
        result["supported_source"] = source_url(slug, ref, "meta/runtime.yml")
    return result
