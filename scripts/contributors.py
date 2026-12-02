"""Curated team assignments with GitHub identities verified from public commits."""
import re
from urllib.parse import urlparse

LOGIN = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?")
SLUG = re.compile(r"[\w.-]+/[\w.-]+")
ROLES = ("leader", "backup")


def validate_contributors(config):
    if not isinstance(config, dict) or not isinstance(config.get("people", {}), dict) or not isinstance(config.get("assignments", {}), dict):
        raise ValueError("contributors must contain people and assignments objects")
    people = config.get("people", {})
    for login, person in people.items():
        if not LOGIN.fullmatch(login) or not isinstance(person, dict) or not isinstance(person.get("name"), str) or not person["name"].strip():
            raise ValueError("Contributor identities require a valid GitHub login and display name")
        if not isinstance(person.get("evidence_url"), str):
            raise ValueError("Contributor identity evidence must be a GitHub commit URL")
        evidence = urlparse(person["evidence_url"])
        if evidence.scheme != "https" or evidence.netloc != "github.com" or not re.fullmatch(r"/[\w.-]+/[\w.-]+/commit/[a-fA-F0-9]{40}", evidence.path):
            raise ValueError("Contributor identity evidence must link to a public GitHub commit")
    for slug, assignment in config.get("assignments", {}).items():
        if not SLUG.fullmatch(slug) or not isinstance(assignment, dict) or set(assignment) != set(ROLES):
            raise ValueError("Contributor assignments require owner/repository and leader/backup fields")
        members = [assignment[role] for role in ROLES if assignment[role] is not None]
        if any(not isinstance(member, str) or member not in people for member in members):
            raise ValueError("Assigned contributors must reference a verified identity, or null for unassigned")
        if len(set(members)) != len(members):
            raise ValueError("Leader and backup must be different people")


def collection_contributors(slug, config):
    assignments = config.get("contributors", {})
    roles = assignments.get("assignments", {}).get(slug)
    if roles is None:
        return {"people": [], "status": "unavailable", "unassigned_roles": [], "basis": "team_assignments"}
    people = assignments.get("people", {})
    return {"people": [
        {"login": roles[role], "name": people[roles[role]]["name"], "role": role,
         "url": "https://github.com/" + roles[role], "identity_evidence": people[roles[role]]["evidence_url"]}
        for role in ROLES if roles[role] is not None
    ], "status": "assigned" if any(roles.values()) else "unassigned",
        "unassigned_roles": [role for role in ROLES if roles[role] is None], "basis": "team_assignments"}
