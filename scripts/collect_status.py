#!/usr/bin/env python3
"""Build a public snapshot of repository health, issue triage, and Core compatibility."""

import argparse
import json
import os
import re
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import unquote, urlencode, urlparse
from urllib.request import Request, urlopen

if __package__:
    from .compatibility import collect_compatibility
    from .compliance import collect_compliance, validate_policy
    from .contributors import collection_contributors, validate_contributors
else:
    from compatibility import collect_compatibility
    from compliance import collect_compliance, validate_policy
    from contributors import collection_contributors, validate_contributors

API = "https://api.github.com"
SLUG = re.compile(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")
OWNER = re.compile(r"^[A-Za-z0-9-]+$")
NEEDS_TRIAGE = {"needs_triage", "needs-triage", "needs triage", "untriaged", "triage-needed"}
TRIAGE_WINDOW_DAYS = 30
SOURCE_PATH = re.compile(r"^https://github\.com/[^/\s]+/[^/\s]+/blob/[^/\s]+/(.+)$")


class APIError(RuntimeError):
    def __init__(self, status, message):
        self.status = status
        super().__init__(message)


class GitHub:
    def __init__(self, token=None):
        self.token = token

    def get(self, path, params=None):
        url = path if path.startswith("https://") else API + path
        parsed = urlparse(url)
        if parsed.scheme != "https" or parsed.netloc != "api.github.com":
            raise ValueError("Only the public GitHub API is supported")
        if params:
            url += ("&" if "?" in url else "?") + urlencode(params)
        headers = {
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2026-03-10",
            "User-Agent": "eco-ansible-dashboard",
        }
        if self.token:
            headers["Authorization"] = "Bearer " + self.token
        for attempt in range(3):
            try:
                with urlopen(Request(url, headers=headers), timeout=30) as response:
                    body = json.load(response)
                    link = response.headers.get("Link", "")
                match = re.search(r'<([^>]+)>; rel="next"', link)
                return body, match.group(1) if match else None
            except HTTPError as error:
                if error.code in {429, 500, 502, 503, 504} and attempt < 2:
                    time.sleep(min(int(error.headers.get("Retry-After", "2")), 15))
                    continue
                # Do not echo request headers, credentials, or raw API responses.
                message = {
                    401: "GitHub authentication failed",
                    403: "GitHub access denied or API rate limit reached",
                    404: "GitHub resource was not found",
                    409: "Repository has no commits",
                    429: "GitHub API rate limit reached",
                }.get(error.code, "GitHub API request failed")
                raise APIError(error.code, message) from None
            except (URLError, TimeoutError) as error:
                if attempt < 2:
                    time.sleep(2 ** attempt)
                    continue
                raise APIError(0, "GitHub API connection failed") from error

    def data(self, path, params=None):
        return self.get(path, params)[0]

    def pages(self, path, params=None, key=None):
        params = {**(params or {}), "per_page": 100}
        result = []
        while path:
            body, path = self.get(path, params)
            items = body[key] if key else body
            if not isinstance(items, list):
                raise ValueError("Unexpected GitHub list response")
            result.extend(items)
            params = None
        return result


def configured_repositories(config):
    return config.get("repositories", []) + [
        slug for slugs in config.get("groups", {}).values() for slug in slugs
    ]


def repository_group(config, slug):
    for group, slugs in config.get("groups", {}).items():
        if slug.lower() in {item.lower() for item in slugs}:
            return group
    return "Ungrouped"


def load_config(path):
    config = json.loads(Path(path).read_text())
    if not isinstance(config, dict):
        raise ValueError("Configuration must be a JSON object")
    for field in ("organizations", "repositories", "exclude"):
        if not isinstance(config.get(field, []), list):
            raise ValueError(f"{field} must be a list")
    groups = config.get("groups", {})
    if not isinstance(groups, dict):
        raise ValueError("groups must map domain names to repository lists")
    assigned = set()
    for group, slugs in groups.items():
        if not isinstance(group, str) or not group.strip() or not isinstance(slugs, list):
            raise ValueError("groups must map non-empty domain names to repository lists")
        for slug in slugs:
            if not isinstance(slug, str) or not SLUG.fullmatch(slug):
                raise ValueError("Grouped repositories must use owner/repository format")
            if slug.lower() in assigned:
                raise ValueError(f"Repository appears in multiple group entries: {slug}")
            assigned.add(slug.lower())
    for org in config.get("organizations", []):
        if not isinstance(org, str) or not OWNER.fullmatch(org):
            raise ValueError("Organizations must be GitHub organization names")
    for slug in configured_repositories(config) + config.get("exclude", []):
        if not isinstance(slug, str) or not SLUG.fullmatch(slug):
            raise ValueError("Repositories must use owner/repository format")
    display_names = config.get("display_names", {})
    if not isinstance(display_names, dict) or any(
        not SLUG.fullmatch(slug) or not isinstance(name, str) or not name.strip()
        for slug, name in display_names.items()
    ):
        raise ValueError("display_names must map owner/repository to non-empty labels")
    if not isinstance(config.get("refresh_minutes", 30), int) or config.get("refresh_minutes", 30) < 5:
        raise ValueError("refresh_minutes must be an integer of at least 5")
    triage = config.get("triage", {})
    if not isinstance(triage, dict):
        raise ValueError("triage must be an object")
    labels = triage.get("needs_triage_labels", [])
    if not isinstance(labels, list) or not all(isinstance(label, str) for label in labels):
        raise ValueError("triage.needs_triage_labels must be a list of label names")
    validate_policy(config.get("compliance", {}))
    if "contributors_file" in config:
        if (not isinstance(config["contributors_file"], str) or not config["contributors_file"]
                or Path(config["contributors_file"]).is_absolute() or ".." in Path(config["contributors_file"]).parts):
            raise ValueError("contributors_file must be a path relative to the repository configuration")
        config["contributors"] = json.loads((Path(path).parent / config["contributors_file"]).read_text())
    validate_contributors(config.get("contributors", {}))
    return config


def is_public(repo):
    return repo.get("private") is False and repo.get("visibility", "public") == "public"


def discover(api, config):
    repositories = {}
    for org in config.get("organizations", []):
        for repo in api.pages(f"/orgs/{org}/repos", {"type": "public"}):
            if is_public(repo):
                repositories[repo["full_name"].lower()] = repo
    for slug in dict.fromkeys(configured_repositories(config)):
        repo = api.data(f"/repos/{slug}")
        if not is_public(repo):
            raise ValueError(f"Refusing to publish private repository data: {slug}")
        repo["_dashboard_group"] = repository_group(config, slug)
        repositories[repo["full_name"].lower()] = repo
    excluded = {slug.lower() for slug in config.get("exclude", [])}
    return sorted([
        repo for slug, repo in repositories.items()
        if slug not in excluded
        and (config.get("include_archived", False) or not repo.get("archived"))
        and (config.get("include_forks", True) or not repo.get("fork"))
    ], key=lambda repo: repo["full_name"].lower())


def summarize_issues(issues, config, now=None):
    """Flag open issues under 30 days old with no assignee and no labels or a needs-triage label."""
    now = now or datetime.now(timezone.utc)
    cutoff = now - timedelta(days=TRIAGE_WINDOW_DAYS)
    pending_labels = {value.casefold() for value in config.get("triage", {}).get("needs_triage_labels", NEEDS_TRIAGE)}
    flagged = []
    for issue in issues:
        if "pull_request" in issue or issue.get("state", "open") != "open" or issue.get("assignees") or issue.get("assignee"):
            continue
        try:
            created = datetime.fromisoformat(issue["created_at"].replace("Z", "+00:00"))
        except (KeyError, ValueError):
            continue
        if created.tzinfo is None or not cutoff < created <= now:
            continue
        labels = [item["name"] if isinstance(item, dict) else str(item) for item in issue.get("labels", [])]
        if not labels:
            reason = "No labels"
        elif {label.casefold() for label in labels} & pending_labels:
            reason = "Needs-triage label"
        else:
            continue
        flagged.append({"number": issue["number"], "title": issue["title"], "url": issue["html_url"],
                        "created_at": issue["created_at"], "labels": labels, "reason": reason,
                        "comments": issue.get("comments", 0)})
    flagged.sort(key=lambda issue: issue["created_at"], reverse=True)
    return {"needs_triage": flagged, "needs_triage_count": len(flagged), "days": TRIAGE_WINDOW_DAYS}


def integration_run_date(run):
    return str(run.get("run_started_at") or run.get("created_at") or run.get("updated_at") or "")


def collect_integration(api, repo, workflows, report, on_error=None):
    """Summarize when integration tests last ran on the default branch.

    Execution history is only visible for GitHub Actions workflows; repositories
    whose integration tests run in Azure Pipelines are reported as unknown.
    """
    slug = repo["full_name"]
    result = {"configured": None, "modes": [], "provider": None, "workflows": [], "last_run": None}
    if not isinstance(report, dict):
        return result
    result["modes"] = list(report.get("integration_modes") or [])
    check = next((item for item in report.get("checks", [])
                  if isinstance(item, dict) and item.get("id") == "integration_tests"), None)
    if check is None:
        return result
    status = check.get("status")
    result["configured"] = True if status == "pass" else False if status == "fail" else None
    sources = [source for source in check.get("sources", []) if isinstance(source, dict)]
    azure = any(source.get("provider") == "azure_pipelines" for source in sources)
    known = {str(workflow.get("path")): workflow for workflow in (workflows or [])
             if workflow.get("id") is not None and workflow.get("path")}
    candidates = set()
    for source in sources:
        if source.get("provider") != "github_actions":
            continue
        urls = [source.get("url")] + [part.get("url") for part in source.get("chain") or []
                                      if isinstance(part, dict)]
        for url in urls:
            match = SOURCE_PATH.fullmatch(str(url or ""))
            if match:
                path = unquote(match.group(1))
                if path in known:
                    candidates.add(path)
    if not candidates and status == "pass":
        # Evidence can point at nested files such as a local composite action;
        # fall back to workflows whose file or display name mentions integration.
        candidates = {path for path, workflow in known.items()
                      if "integration" in path.lower() or "integration" in str(workflow.get("name", "")).lower()}
    github = [known[path] for path in sorted(candidates)]
    result["workflows"] = [workflow["path"] for workflow in github]
    if github and azure:
        result["provider"] = "mixed"
    elif github:
        result["provider"] = "github_actions"
    elif azure:
        result["provider"] = "azure_pipelines"
    if not github:
        return result
    params = {"exclude_pull_requests": "true", "per_page": 30}
    if repo.get("default_branch"):
        params["branch"] = repo["default_branch"]
    runs, fetched = [], False
    for workflow in github:
        try:
            page = api.data(f"/repos/{slug}/actions/workflows/{workflow['id']}/runs", params)
        except APIError as error:
            # Disabled or missing workflows expose no history; other failures stay visible.
            if error.status not in (403, 404) and on_error:
                on_error(f"Integration runs: {error}")
            continue
        fetched = True
        if isinstance(page, dict) and isinstance(page.get("workflow_runs"), list):
            runs.extend(page["workflow_runs"])
    completed = [run for run in runs if isinstance(run, dict) and run.get("status") == "completed"]
    if completed:
        newest = max(completed, key=lambda run: (integration_run_date(run), run.get("id") or 0))
        result["last_run"] = {
            "date": integration_run_date(newest) or None,
            "conclusion": newest.get("conclusion"),
            "workflow": next((item["name"] for item in github if item["id"] == newest.get("workflow_id")),
                             newest.get("name")),
            "url": newest.get("html_url"),
        }
    elif fetched:
        result["no_runs"] = True
    return result


def collect_repo(api, repo, config):
    if not is_public(repo):
        raise ValueError("Refusing to collect private repository data")
    slug = repo["full_name"]
    base = f"/repos/{slug}"
    row = {
        "name": repo["name"], "full_name": slug, "url": repo["html_url"],
        "group": repo.get("_dashboard_group", repository_group(config, slug)),
        "display_name": config.get("display_names", {}).get(slug, repo["name"]),
        "description": repo.get("description") or "",
        "default_branch": repo.get("default_branch"), "fork": repo.get("fork", False),
        "archived": repo.get("archived", False), "language": repo.get("language"),
        "topics": repo.get("topics", []), "stars": repo.get("stargazers_count", 0),
        "open_prs": None, "open_issues": None, "commit": None, "release": None,
        "errors": [], "issue_activity": None, "compatibility": None, "integration": None,
        "main_contributors": collection_contributors(slug, config),
    }

    def fetch(label, call, allowed=()):
        try:
            return call()
        except APIError as error:
            if error.status not in allowed:
                row["errors"].append(f"{label}: {error}")
            return None

    commits = fetch("Commit", lambda: api.data(base + "/commits", {
        "sha": repo["default_branch"], "per_page": 1,
    }), allowed=(409,))
    if commits:
        commit = commits[0]
        row["commit"] = {
            "sha": commit["sha"], "url": commit["html_url"],
            "message": commit["commit"]["message"].splitlines()[0],
            "date": commit["commit"]["committer"]["date"],
        }
    pulls = fetch("Pull requests", lambda: api.pages(base + "/pulls", {"state": "open"}))
    if pulls is not None:
        row["open_prs"] = len(pulls)
    # Count issues from their own API response, excluding PRs and avoiding a metadata race.
    issues = fetch("Issues", lambda: api.pages(base + "/issues", {"state": "open"}))
    if issues is not None:
        row["open_issues"] = sum("pull_request" not in item for item in issues)
        row["issue_activity"] = summarize_issues(issues, config)
    release = fetch("Release", lambda: api.data(base + "/releases/latest"), allowed=(404,))
    if release:
        row["release"] = {
            "tag": release["tag_name"], "url": release["html_url"],
            "published_at": release.get("published_at"),
        }
    workflows = fetch("Workflows", lambda: api.pages(base + "/actions/workflows", key="workflows"))
    head_sha = row["commit"]["sha"] if row["commit"] else None
    row["compatibility"] = collect_compatibility(api, repo, head_sha)
    row["compliance"] = collect_compliance(api, repo, workflows, head_sha, config.get("compliance"))
    row["integration"] = collect_integration(
        api, repo, workflows, row["compliance"],
        on_error=lambda message: row["errors"].append(message))
    return row


def build_snapshot(api, config):
    repos = discover(api, config)
    rows = []
    for repo in repos:
        print(f"Collecting {repo['full_name']}", flush=True)
        rows.append(collect_repo(api, repo, config))
    return {
        "schema_version": 1,
        "title": config.get("title", "Repository dashboard"),
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "refresh_minutes": config.get("refresh_minutes", 30),
        "organizations": config.get("organizations", []),
        "groups": list(config.get("groups", {})),
        "repositories": rows,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", default="config/repos.json")
    parser.add_argument("--output", default="site/data/status.json")
    args = parser.parse_args()
    try:
        config = load_config(args.config)
        snapshot = build_snapshot(GitHub(os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN")), config)
        output = Path(args.output)
        output.parent.mkdir(parents=True, exist_ok=True)
        temporary = output.with_suffix(".tmp")
        temporary.write_text(json.dumps(snapshot, indent=2) + "\n")
        temporary.replace(output)
        errors = sum(bool(repo["errors"]) for repo in snapshot["repositories"])
        print(f"Collected {len(snapshot['repositories'])} public repositories; {errors} with collection errors")
        for repo in snapshot["repositories"]:
            for error in repo["errors"]:
                print(f"{repo['full_name']}: {error}", file=sys.stderr)
        return 0
    except (APIError, ValueError, KeyError, OSError) as error:
        print(f"Collection failed: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
