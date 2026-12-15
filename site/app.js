"use strict";

const collectionWorkflowURL = "https://github.com/eco-ansible-content/eco-ansible-dashboard/actions/workflows/dashboard.yml";
const INTEGRATION_STALE_DAYS = 90;
const integrationVerdicts = {
  success: "Passed", failure: "Failed", timed_out: "Timed out", cancelled: "Cancelled",
  startup_failure: "Failed to start", action_required: "Needs action", neutral: "Neutral", stale: "Stale", skipped: "Skipped",
};
const integrationProviders = {github_actions: "GitHub Actions", azure_pipelines: "Azure Pipelines", mixed: "GitHub Actions + Azure Pipelines"};
const view = {snapshot: null, mode: "health", loading: false, lastFetchFailed: false};
view.layout = "list";
try { if (localStorage.getItem("eco-layout") === "tiles") view.layout = "tiles"; } catch {}
view.me = "";
try {
  const saved = localStorage.getItem("eco-person");
  if (typeof saved === "string" && /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i.test(saved)) view.me = saved.toLowerCase();
} catch {}
const byId = id => document.getElementById(id);
const escape = value => String(value ?? "").replace(/[&<>"']/g, char => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[char]));

function safeURL(value) {
  try { const url = new URL(value); return url.protocol === "https:" && url.hostname === "github.com" ? url.href : "#"; }
  catch { return "#"; }
}
function link(url, text, className = "", title = "") {
  return `<a href="${escape(safeURL(url))}" class="${className}" title="${escape(title)}" target="_blank" rel="noopener noreferrer">${escape(text)}</a>`;
}
function relative(value) {
  if (!value || !Number.isFinite(Date.parse(value))) return "Unknown";
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(value)) / 60000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`;
  if (minutes < 43200) return `${Math.floor(minutes / 1440)}d ago`;
  return new Date(value).toLocaleDateString(undefined, {month: "short", day: "numeric", year: "numeric"});
}
const statusIcons = {
  passing: '<circle cx="8" cy="8" r="6.2"/><path d="m4.8 8 2.1 2.2 4.4-4.5"/>',
  failing: '<circle cx="8" cy="8" r="6.2"/><path d="m5.8 5.8 4.4 4.4m0-4.4-4.4 4.4"/>',
  unknown: '<path d="m8 1.5 7 12H1zM8 6v3.2m0 2v.2"/>',
  no_ci: '<circle cx="8" cy="8" r="6.2"/><path d="M4.5 8h7"/>',
  recommended: '<circle cx="8" cy="8" r="6.2"/><path d="M8 7.2v4M8 4.6v.2"/>'
};
function empty(title, copy) { return `<div class="empty-state"><h2>${escape(title)}</h2><p>${escape(copy)}</p></div>`; }
function triageIssues(repo) {
  return Array.isArray(repo.issue_activity?.needs_triage) ? repo.issue_activity.needs_triage : [];
}
function triageCount(repo) {
  const count = repo.issue_activity?.needs_triage_count;
  return typeof count === "number" ? count : undefined;
}
function knownTotal(repos, getValue) {
  const values = repos.map(getValue), known = values.filter(value => typeof value === "number");
  return known.length ? known.reduce((total, value) => total + value, 0) + (known.length < values.length ? "+" : "") : repos.length ? "—" : "0";
}
function minCoreCell(repo) {
  const core = repo.compatibility || {};
  const value = core.supported || "Not declared";
  return core.supported_source ? link(core.supported_source, value, "min-core-link") : `<span class="no-value">${escape(value)}</span>`;
}
function integrationState(repo) {
  const data = repo.integration;
  if (!data) return {key: "unavailable", data};
  if (data.configured === false) return {key: "not_configured", data};
  if (data.configured == null) return {key: "unknown", data};
  if (data.provider === "azure_pipelines") return {key: "azure", data};
  const run = data.last_run;
  if (!run) return {key: data.no_runs ? "never" : "unknown", data};
  const ran = Date.parse(run.date);
  if (!Number.isFinite(ran)) return {key: "unknown", data};
  if (run.conclusion !== "success") return {key: "failed", data, run};
  if (Date.now() - ran > INTEGRATION_STALE_DAYS * 86400000) return {key: "stale", data, run};
  return {key: "passed", data, run};
}
function integrationVerdict(run) { return integrationVerdicts[run.conclusion] || "Failed"; }
function integrationCell(repo) {
  const state = integrationState(repo);
  if (!state.run) {
    const copy = {unavailable: "—", unknown: "Unknown", azure: "Unknown · Azure Pipelines",
      never: "Never run", not_configured: "Not configured"}[state.key] || "Unknown";
    return `<span class="no-value">${escape(copy)}</span>`;
  }
  const text = `${integrationVerdict(state.run)} ${relative(state.run.date)}`;
  const detail = [state.run.workflow || "", state.run.date || ""].filter(Boolean).join(" · ");
  return link(state.run.url, text, `integration-${state.key}`, detail);
}
function integrationAttention(repo) {
  return ["failed", "never", "stale"].includes(integrationState(repo).key);
}
function integrationSignal(repo) {
  const state = integrationState(repo);
  if (state.key === "never") return '<span class="health-signal health-integration integration-never">Integration tests never ran on the default branch</span>';
  const run = state.run;
  const text = state.key === "stale"
    ? `Integration tests stale · last passed ${relative(run.date)}`
    : `Integration tests ${integrationVerdict(run).toLowerCase()} ${relative(run.date)}`;
  return run.url ? link(run.url, text, `health-signal health-integration integration-${state.key}`, `Workflow: ${run.workflow || ""} · ${run.date || ""}`)
    : `<span class="health-signal health-integration integration-${state.key}">${escape(text)}</span>`;
}
function integrationDetails(repo) {
  const state = integrationState(repo), data = state.data;
  if (!data) return '<p>Integration run history is unavailable in this snapshot.</p>';
  const lines = [];
  if (data.configured === false) lines.push("Integration tests are not configured.");
  else if (data.configured == null) lines.push("Integration configuration could not be verified.");
  else {
    lines.push(`Modes: ${escape((data.modes || []).join(", ") || "Not detected")}`);
    lines.push(`Runs in: ${escape(integrationProviders[data.provider] || "Unknown provider")}`);
    if (data.workflows?.length) lines.push(`Workflows: ${escape(data.workflows.join(", "))}`);
    if (state.run) lines.push(`Last run: ${escape(integrationVerdict(state.run))} ${escape(relative(state.run.date))}${state.run.workflow ? ` · ${escape(state.run.workflow)}` : ""}${state.run.url ? ` · ${link(state.run.url, "Open run on GitHub")}` : ""}`);
    else if (state.key === "azure") lines.push("Last run: unknown — integration tests run in Azure Pipelines, whose run history is not visible to this collector.");
    else if (state.key === "never") lines.push("Last run: no completed run on the default branch.");
    else lines.push("Last run: unknown.");
    if (state.key === "stale") lines.push(`The newest successful run is older than ${INTEGRATION_STALE_DAYS} days.`);
  }
  return lines.map(line => `<p>${line}</p>`).join("");
}
function healthSignals(repo) {
  const signals = [];
  const triage = triageCount(repo);
  if (typeof triage === "number" && triage > 0) signals.push({key: "triage", count: triage});
  if (complianceState(repo) === "non_compliant") signals.push({key: "compliance"});
  if (integrationAttention(repo)) signals.push({key: "integration"});
  if ((repo.errors || []).length) signals.push({key: "errors", count: repo.errors.length});
  return signals;
}
function contributorPeople(repo) {
  return Array.isArray(repo.main_contributors?.people) ? repo.main_contributors.people : [];
}
function contributorSearchText(repo) {
  return contributorPeople(repo).map(person => `${person.name} ${person.login}`).join(" ");
}
function availableContributors() {
  return new Map((view.snapshot?.repositories || []).flatMap(contributorPeople).map(person => [person.login.toLowerCase(), person.name]));
}
function updateForMe() {
  const people = availableContributors(), known = people.has(view.me), button = byId("for-me");
  const active = known && byId("contributor").value === view.me;
  button.disabled = people.size === 0;
  button.textContent = active ? "My Repos" : "All Repos";
  button.setAttribute("title", known ? `${people.get(view.me)} — ${active ? "show all repositories" : "show my repositories"}` : "Choose your name to show your repositories");
  button.setAttribute("aria-pressed", String(active));
  button.setAttribute("aria-expanded", String(!byId("for-me-picker").hidden));
  byId("change-my-name").hidden = view.mode === "issues" || !known || !byId("for-me-picker").hidden;
  byId("for-me-controls").hidden = view.mode === "issues";
  if (view.mode === "issues") { closeNamePicker(false); byId("for-me-feedback").hidden = true; }
}
function closeNamePicker(restoreFocus = true) {
  byId("for-me-picker").hidden = true;
  byId("for-me").setAttribute("aria-expanded", "false");
  byId("change-my-name").hidden = view.mode === "issues" || !availableContributors().has(view.me);
  if (restoreFocus) byId("for-me").focus();
}
function openNamePicker() {
  if (!availableContributors().size) return;
  byId("remembered-name").value = availableContributors().has(view.me) ? view.me : "";
  byId("for-me-picker").hidden = false;
  byId("change-my-name").hidden = true;
  byId("for-me").setAttribute("aria-expanded", "true");
  byId("for-me-feedback").hidden = true;
  byId("remembered-name").focus();
}
function toggleForMe() {
  if (!byId("for-me-picker").hidden) { closeNamePicker(); return; }
  if (!availableContributors().has(view.me)) { openNamePicker(); return; }
  byId("contributor").value = byId("contributor").value === view.me ? "" : view.me;
  closeNamePicker(false);
  byId("for-me-feedback").hidden = true;
  render();
}
function rememberMyName(event) {
  event.preventDefault();
  const chosen = byId("remembered-name").value;
  if (!availableContributors().has(chosen)) return;
  view.me = chosen;
  let saved = true;
  try { localStorage.setItem("eco-person", chosen); } catch { saved = false; }
  byId("contributor").value = chosen;
  closeNamePicker();
  render();
  byId("for-me-feedback").textContent = saved ? "Name remembered in this browser." : "Your name is remembered for this visit only; browser storage is unavailable.";
  byId("for-me-feedback").hidden = false;
}
function matchesContributor(repo) {
  const selected = byId("contributor").value;
  if (!selected) return true;
  if (selected === "__unassigned__") return repo.main_contributors?.status === "unassigned";
  return contributorPeople(repo).some(person => person.login.toLowerCase() === selected);
}
function mainContributors(repo) {
  const report = repo.main_contributors;
  if (!report || report.status === "unavailable") return '<div class="main-contributors"><h3>Main Contributors</h3><p class="cell-note">Contributor assignments are not available in this snapshot.</p></div>';
  const rows = ["leader", "backup"].map(role => {
    const person = contributorPeople(repo).find(person => person.role === role);
    return `<div><dt>${role === "leader" ? "Leader" : "Backup"}</dt><dd>${person ? `${link(person.url, person.name)}<span class="cell-note">@${escape(person.login)}</span>` : '<span class="no-value">Not assigned</span>'}</dd></div>`;
  }).join("");
  return `<div class="main-contributors"><h3>Main Contributors</h3><dl>${rows}</dl></div>`;
}
function ownerPerson(repo, role) {
  return contributorPeople(repo).find(person => person.role === role);
}
function ownerCell(repo, role) {
  if (!repo.main_contributors || repo.main_contributors.status === "unavailable") return '<span class="no-value">Unavailable</span>';
  const person = ownerPerson(repo, role);
  return person ? `<div>${link(person.url, person.name, "owner-name")}</div><span class="cell-note">@${escape(person.login)}</span>` : '<span class="no-value">Not assigned</span>';
}
function ownerCoverage(repo) {
  const report = repo.main_contributors;
  if (!report || report.status === "unavailable") return '<span class="no-value">Not in this snapshot</span>';
  const missing = ["leader", "backup"].filter(role => !ownerPerson(repo, role));
  if (!missing.length) return '<span class="owner-covered">Leader and backup assigned</span>';
  if (missing.length === 2) return '<span class="no-value">No owner assigned</span>';
  return `<span class="no-value">No ${missing[0]} assigned</span>`;
}
function ownerRow(repo) {
  return `<article class="owner-row"><div class="owner-identity"><h3 class="repo-title">${link(repo.url, repo.display_name || repo.name, "repo-name")}</h3><div class="repo-owner">${escape(repo.full_name.split("/")[0])}</div></div><div class="owner-person"><span class="owners-mobile-label">Leader</span>${ownerCell(repo, "leader")}</div><div class="owner-person"><span class="owners-mobile-label">Backup</span>${ownerCell(repo, "backup")}</div><div class="owner-coverage"><span class="owners-mobile-label">Coverage</span>${ownerCoverage(repo)}</div></article>`;
}
function ownerLoad(repos) {
  const people = new Map();
  for (const repo of repos) for (const person of contributorPeople(repo)) {
    const entry = people.get(person.login.toLowerCase()) || {login: person.login, name: person.name, url: person.url, leader: 0, backup: 0};
    entry[person.role === "leader" ? "leader" : "backup"] += 1;
    people.set(person.login.toLowerCase(), entry);
  }
  return [...people.values()].sort((a, b) => b.leader - a.leader || b.backup - a.backup || a.name.localeCompare(b.name));
}
function ownerPeopleSection(repos) {
  const people = ownerLoad(repos);
  if (!people.length) return "";
  const selected = byId("contributor").value;
  const cards = people.map(person => {
    const load = [person.leader ? `Leads ${person.leader}` : "", person.backup ? `Backs up ${person.backup}` : ""].filter(Boolean).join(" · ");
    return `<button type="button" class="owner-person-card" data-owner-login="${escape(person.login.toLowerCase())}" aria-pressed="${selected === person.login.toLowerCase()}" title="Show repositories where ${escape(person.name)} is leader or backup"><strong>${escape(person.name)}</strong><span class="cell-note">@${escape(person.login)}</span><span class="owner-person-load">${load || "No assignments"}</span></button>`;
  }).join("");
  return `<section class="owner-people" aria-label="Owners across the team"><div class="domain-heading"><h2>By owner</h2><span>${people.length} ${people.length === 1 ? "person" : "people"}</span></div><div class="owner-people-grid">${cards}</div></section>`;
}
function renderOwners(all, query, domain) {
  const rows = all.filter(repo => (!domain || repo.group === domain)
    && matchesContributor(repo)
    && `${repo.full_name} ${repo.display_name || ""} ${repo.group} ${repo.description || ""} ${contributorSearchText(repo)}`.toLowerCase().includes(query));
  rows.sort((a, b) => a.full_name.localeCompare(b.full_name));
  const headings = '<div class="owners-columns" aria-hidden="true"><span>Repository</span><span>Leader</span><span>Backup</span><span>Coverage</span></div>';
  const groups = [...new Set([...(view.snapshot.groups || []), ...rows.map(repo => repo.group || "Ungrouped")])];
  const grouped = groups.map(group => {
    const members = rows.filter(repo => (repo.group || "Ungrouped") === group);
    return members.length ? `<section class="domain-group" aria-label="${escape(group)} ownership"><div class="domain-heading"><h2>${escape(group)}</h2><span>${members.length} ${members.length === 1 ? "repository" : "repositories"}</span></div><div class="repo-grid owners-grid">${members.map(ownerRow).join("")}</div></section>` : "";
  }).join("");
  const loaded = all.some(repo => repo.main_contributors && repo.main_contributors.status !== "unavailable");
  byId("owners-list").innerHTML = !all.length ? empty("No repositories available", "Add repositories to the dashboard configuration and collect a new snapshot.")
    : !loaded ? empty("Owner assignments are not available yet", "Reload data after the next successful collection. Assignments are maintained in the dashboard configuration.")
    : ownerPeopleSection(all) + (rows.length ? headings + grouped : empty("No matching repositories", "Try another search, domain, or contributor filter."));
  byId("shown-count").textContent = `Showing ${rows.length} of ${all.length} repositories`;
}
function healthRow(repo, signals) {
  const people = contributorPeople(repo);
  const owners = people.length ? people.map(person => person.name).join(", ") : "";
  const meta = [repo.full_name, repo.group || "", owners].filter(Boolean).map(escape).join(" · ");
  const badges = signals.map(signal => {
    if (signal.key === "triage") {
      return `<a class="health-signal health-triage" href="#needs-triage" data-repo="${escape(repo.full_name)}" aria-label="Show ${signal.count} ${signal.count === 1 ? "issue" : "issues"} needing triage for ${escape(repo.name)}">${signal.count} ${signal.count === 1 ? "issue needs" : "issues need"} triage</a>`;
    }
    if (signal.key === "compliance") {
      return `<a class="health-signal health-compliance" href="#compliance" data-compliance-repo="${escape(repo.full_name)}" aria-label="Show the compliance report for ${escape(repo.name)}">Non-compliant</a>`;
    }
    if (signal.key === "integration") return integrationSignal(repo);
    return `<span class="health-signal health-errors" title="${escape((repo.errors || []).join(" · "))}">${signal.count} collection ${signal.count === 1 ? "error" : "errors"}</span>`;
  }).join("");
  return `<article class="health-row"><div class="health-identity"><h3 class="repo-title">${link(repo.url, repo.display_name || repo.name, "repo-name")}</h3><div class="repo-owner">${meta}</div></div><div class="health-signals">${badges}</div></article>`;
}
function renderHealth(all, query, domain) {
  const flagged = all.map(repo => ({repo, signals: healthSignals(repo)})).filter(entry => entry.signals.length);
  const rows = flagged.filter(entry => (!domain || entry.repo.group === domain)
    && matchesContributor(entry.repo)
    && `${entry.repo.full_name} ${entry.repo.display_name || ""} ${entry.repo.group} ${entry.repo.description || ""} ${contributorSearchText(entry.repo)}`.toLowerCase().includes(query));
  rows.sort((a, b) => b.signals.length - a.signals.length || a.repo.full_name.localeCompare(b.repo.full_name));
  const integrationData = all.some(repo => repo.integration);
  const loaded = all.some(repo => repo.integration || repo.compliance || repo.issue_activity?.needs_triage_count != null);
  const filtered = query || domain || byId("contributor").value;
  byId("health-list").innerHTML = !all.length ? empty("No repositories available", "Add repositories to the dashboard configuration and collect a new snapshot.")
    : rows.length ? rows.map(entry => healthRow(entry.repo, entry.signals)).join("")
    : !loaded ? empty("Health signals are not available yet", "Reload data after the next successful collection to see repositories that need attention.")
    : filtered ? empty("No matching repositories need attention", "Try another search, domain, or contributor filter.")
    : empty("All repositories look healthy", "No repository has issues needing triage, compliance gaps, failing or stale integration tests, or collection errors.");
  byId("shown-count").textContent = `${rows.length} of ${all.length} ${all.length === 1 ? "repository needs" : "repositories need"} attention${integrationData ? "" : " · integration history is unavailable in this snapshot"}`;
}
function repoRow(repo) {
  const core = repo.compatibility || {};
  const sha = repo.commit?.sha?.slice(0, 7) || "";
  const notes = [...(repo.errors || []), ...(core.notes || [])];
  const triage = triageCount(repo);
  return `<article class="repo-row"><div class="repo-summary">
    <div class="repo-identity"><h3 class="repo-title">${link(repo.url, repo.display_name || repo.name, "repo-name")}</h3><div class="repo-owner">${escape(repo.display_name && repo.display_name !== repo.name ? repo.full_name : repo.full_name.split("/")[0])}</div></div>
    <div class="metrics-cell">${triage == null ? '<span class="no-value">—</span>' : `<a class="number-link issue-count-link" href="#needs-triage" data-repo="${escape(repo.full_name)}" aria-label="Show ${triage} ${triage === 1 ? "issue" : "issues"} needing triage for ${escape(repo.name)}">${triage}</a>`}<span class="mobile-label">need triage</span></div>
    <div class="metrics-cell open-issues-cell">${repo.open_issues == null ? '<span class="no-value">—</span>' : `<a class="number-link" href="${escape(safeURL(repo.url + "/issues?q=is%3Aissue%20is%3Aopen"))}" target="_blank" rel="noopener noreferrer" aria-label="Show ${repo.open_issues} total open ${repo.open_issues === 1 ? "issue" : "issues"} for ${escape(repo.name)}">${repo.open_issues}</a>`}<span class="mobile-label">total open issues</span></div>
    <div class="metrics-cell">${repo.open_prs == null ? '<span class="no-value">—</span>' : link(repo.url + "/pulls", repo.open_prs, "number-link")}<span class="mobile-label">open PRs</span></div>
    <div class="release-cell"><span class="mobile-label">Release</span>${repo.release ? link(repo.release.url, repo.release.tag, "release-link") : `<span class="no-value">No release</span>`}</div>
    <div class="release-date-cell"><span class="mobile-label">Last release</span>${repo.release?.published_at ? `<span title="${escape(new Date(repo.release.published_at).toLocaleString())}">${escape(relative(repo.release.published_at))}</span>` : '<span class="no-value">—</span>'}</div>
    <div class="min-core-cell"><span class="tile-label">Min Core</span>${minCoreCell(repo)}</div>
    <div class="integration-cell"><span class="tile-label">Integration tests</span>${integrationCell(repo)}</div>
    </div><details class="details"><summary>Repository details</summary><div class="detail-body">
      <section><h3>Core and tests</h3><p>Minimum supported ansible-core: ${escape(core.supported || "Not declared")}</p><div class="sources">${core.supported_source ? link(core.supported_source, "Declared in meta/runtime.yml") : ""}</div>${integrationDetails(repo)}</section>
      <section><h3>Recent activity</h3><p>${escape(repo.description || "No description provided.")}</p><p>${repo.commit ? link(repo.commit.url, sha) + " · " + escape(relative(repo.commit.date)) + " · " + escape(repo.commit.message) : "No commit available."}</p><p>${repo.open_issues == null ? "Open issue count unavailable" : link(repo.url + "/issues", `${repo.open_issues} open issues`)}${repo.release ? " · Released " + escape(relative(repo.release.published_at)) : ""}</p>${mainContributors(repo)}</section>
      ${notes.length ? `<ul class="detail-errors">${notes.map(note => `<li>${escape(note)}</li>`).join("")}</ul>` : ""}
    </div></details></article>`;
}
function issueRow(issue) {
  const labels = issue.labels || [], comments = issue.comments || 0;
  const labelList = labels.length ? `<div class="issue-labels">${labels.map(label => `<span>${escape(label)}</span>`).join("")}</div>` : "";
  return `<article class="issue-row"><div>${link(issue.url, `#${issue.number} ${issue.title}`, "issue-title")}<div class="issue-meta"><span>Opened ${escape(relative(issue.created_at))}</span><span>${comments} ${comments === 1 ? "comment" : "comments"}</span><span>Unassigned</span></div>${labelList}</div><div class="issue-triage"><strong>Needs triage</strong><p>${escape(issue.reason || "Matches triage rule")}</p></div></article>`;
}
function issueRepoGroup(repo, issues) {
  const name = repo.display_name || repo.name, people = contributorPeople(repo);
  const owners = people.length ? ["leader", "backup"].map(role => people.find(person => person.role === role)).filter(Boolean).map(person => `${person.role === "leader" ? "Leader" : "Backup"}: ${escape(person.name)}`).join(" · ")
    : repo.main_contributors?.status === "unassigned" ? "No assigned contributors" : "";
  return `<section class="issue-repo-group" aria-label="${escape(name)} issues needing triage"><div class="issue-repo-heading"><div><h2>${link(repo.url, name)}</h2><div class="issue-repo-meta"><span>${escape(repo.full_name)}</span><span>${escape(repo.group || "Ungrouped")}</span>${owners ? `<span>${owners}</span>` : ""}</div></div><div class="issue-repo-count"><strong>${issues.length}</strong> ${issues.length === 1 ? "needs" : "need"} triage${link(repo.url + "/issues?q=is%3Aissue%20is%3Aopen%20no%3Aassignee", "Open unassigned on GitHub")}</div></div>${issues.map(issueRow).join("")}</section>`;
}
function snapshotIsStale(snapshot) {
  const timestamp = Date.parse(snapshot.generated_at), interval = Number(snapshot.refresh_minutes) || 30;
  return !Number.isFinite(timestamp) || Date.now() - timestamp > Math.max(interval * 3, 90) * 60000;
}
function complianceState(repo) { return repo.compliance?.state || "unknown"; }
function complianceRepositories(snapshot) { return (snapshot?.repositories || []).filter(repo => complianceState(repo) !== "excluded"); }
function complianceTierLabel(report) {
  return report?.tier_label || (report?.profile === "powershell" ? "PowerShell collection" : report ? "Standard profile" : "");
}
function complianceBadge(state, check = false) {
  const meanings = check ? {pass: ["passing", "Yes"], fail: ["failing", "No"], not_applicable: ["no_ci", "Not applicable"], recommended: ["recommended", "Recommended"], unknown: ["unknown", "Not verified"]}
    : {compliant: ["passing", "Compliant"], non_compliant: ["failing", "Non-compliant"], unknown: ["unknown", "Not verified"]};
  const [style, name] = meanings[state] || meanings.unknown;
  return `<span class="badge ${style}"><svg class="status-icon" viewBox="0 0 16 16" aria-hidden="true">${statusIcons[style]}</svg>${name}</span>`;
}
function complianceRow(repo) {
  const report = repo.compliance, checks = report?.checks || [];
  // Recommended checks, met or not, never count towards the required standards.
  const applicable = checks.filter(check => check.status !== "not_applicable" && check.status !== "recommended" && check.level !== "recommended");
  const passed = applicable.filter(check => check.status === "pass").length;
  const exempt = checks.filter(check => check.status === "not_applicable").length, recommended = checks.filter(check => check.status === "recommended").length;
  const gaps = checks.filter(check => check.status === "fail"), unknown = checks.filter(check => check.status === "unknown");
  const missing = gaps.length || unknown.length ? [...gaps.map(check => check.title), ...unknown.map(check => `${check.title} (not verified)`)].join(" · ")
    : report ? `All ${report.tier ? "required" : "applicable"} standards met` : "Collect a new snapshot to evaluate this repository";
  const notes = [exempt ? `${exempt} exempt` : "", recommended ? `${recommended} recommended` : ""].filter(Boolean).map(note => `<span class="cell-note">${note}</span>`).join("");
  return `<article class="compliance-row"><div class="compliance-identity"><h3 class="repo-title">${link(repo.url, repo.display_name || repo.name, "repo-name")}</h3><div class="repo-owner">${escape(repo.full_name.split("/")[0])}</div>${report?.tier_label ? `<div class="repo-owner">${escape(report.tier_label)}</div>` : ""}${report?.providers?.length ? `<div class="repo-owner">${escape(report.providers.map(provider => provider.name).join(" · "))}</div>` : ""}</div>
    <div class="compliance-result">${complianceBadge(complianceState(repo))}</div>
    <div class="compliance-progress"><span class="compliance-mobile-label">Standards met</span>${report ? `${passed} of ${applicable.length}` : "—"}${notes}</div>
    <div class="compliance-gaps"><span class="compliance-mobile-label">Missing or unverified</span>${escape(missing)}</div>
    <button type="button" data-compliance-report="${escape(repo.full_name)}" aria-label="View compliance report for ${escape(repo.name)}">View report</button></article>`;
}
function renderCompliance(all, query, domain) {
  const status = byId("compliance-status").value, tier = byId("tier").value;
  const rows = all.filter(repo => (!domain || repo.group === domain)
    && matchesContributor(repo)
    && (status === "all" || complianceState(repo) === status)
    && (!tier || String(repo.compliance?.tier) === tier)
    && `${repo.full_name} ${repo.display_name || ""} ${repo.group} ${repo.description || ""} ${contributorSearchText(repo)} ${repo.compliance?.tier_label || ""} ${(repo.compliance?.checks || []).filter(check => check.status !== "pass").map(check => check.title).join(" ")}`.toLowerCase().includes(query));
  rows.sort((a,b) => {
    const sort = byId("sort").value;
    const order = {non_compliant: 0, unknown: 1, compliant: 2};
    const delta = sort === "attention" ? order[complianceState(a)] - order[complianceState(b)]
      : sort === "updated" ? (Date.parse(b.commit?.date) || 0) - (Date.parse(a.commit?.date) || 0)
      : sort === "prs" ? (b.open_prs || 0) - (a.open_prs || 0) : 0;
    return delta || a.full_name.localeCompare(b.full_name);
  });
  const groups = [...new Set([...(view.snapshot.groups || []), ...rows.map(repo => repo.group || "Ungrouped")])];
  const headings = '<div class="compliance-columns" aria-hidden="true"><span>Repository</span><span>Compliance</span><span>Standards met</span><span>Missing or unverified</span><span>Report</span></div>';
  byId("compliance-list").innerHTML = rows.length ? headings + groups.map(group => {
    const members = rows.filter(repo => (repo.group || "Ungrouped") === group);
    return members.length ? `<section class="domain-group" aria-label="${escape(group)} compliance"><div class="domain-heading"><h2>${escape(group)}</h2><span>${members.length} ${members.length === 1 ? "repository" : "repositories"}</span></div><div class="repo-grid compliance-grid">${members.map(complianceRow).join("")}</div></section>` : "";
  }).join("") : empty("No matching repositories", "Try another search, domain, tier, or compliance status filter.");
  byId("shown-count").textContent = `Showing ${rows.length} of ${all.length} repositories`;
}
let complianceReturnTarget = null, complianceReportContext = null;
function closeComplianceReport() { byId("compliance-dialog").close(); }
function complianceRequirement(check, report) {
  if (check.status === "not_applicable") return "This requirement does not apply to this collection or CI configuration.";
  if (check.requirement) return check.requirement;
  if (check.basis === "centralized_workflow" && check.title === "Unit-test Ansible Core versions") return "Core-version coverage is maintained by the shared units workflow.";
  const requirements = {
    "Collection certification": "Call collections-standards/.github/workflows/certification.yml.",
    "Unit tests": "Call collections-standards/.github/workflows/units.yml.",
    "Integration tests": "Configure integration testing; no specific Core version set is required.",
    "Unit-test Ansible Core versions": "Delegate Core-version coverage to collections-standards/.github/workflows/units.yml. Local version matrices do not satisfy this requirement.",
    "Changelog fragment check": "Call collections-standards/.github/workflows/changelog.yml.",
    "Documentation lint": "Call collections-standards/.github/workflows/docs-lint.yml.",
    "SonarCloud workflow": "Call collections-standards/.github/workflows/sonarcloud.yml. Tier 2 repositories are exempt.",
    "Dependabot for GitHub Actions": "Configure Dependabot updates for github-actions.",
    "Minimum supported Ansible Core": `Declare requires_ansible in meta/runtime.yml with no stable versions below Core ${report?.minimum_core_version || "2.16"}.`,
    "Shared workflow commit pins": "Pin every collections-standards jobs.<job>.uses call to a full 40-character commit SHA.",
    "Team in CODEOWNERS": "Name @ansible-collections/eco-ansible-content in the default * rule of CODEOWNERS. Applies to team-owned repositories.",
  };
  return requirements[check.title] || "";
}
function complianceEvidence(check) {
  return `<div class="sources">${(check.sources || []).map((source,index) => link(source.url, `${source.provider === "azure_pipelines" ? "Azure" : "GitHub"} source ${index + 1}`, "", source.label)).join("")}</div>`
    + (check.sources || []).filter(source => source.chain?.length).map(source => `<details class="compliance-evidence"><summary>${escape(source.chain_label || "Azure invocation chain")}</summary><ol>${source.chain.map(part => `<li>${link(part.url, part.label)}</li>`).join("")}</ol></details>`).join("");
}
function complianceProviders(report) {
  if (!report?.providers) return "";
  const providers = report.providers;
  return `<section class="compliance-providers" aria-label="CI configuration"><p><strong>CI configuration:</strong> ${escape(providers.map(provider => provider.name).join(" + ") || (report.discovery_complete ? "No supported provider found" : "Not verified"))}</p>${providers.length ? `<details class="compliance-evidence"><summary>CI provider sources and notes</summary>${providers.map(provider => `<h3>${escape(provider.name)}</h3><div class="sources">${(provider.sources || []).map(source => link(source.url, source.label)).join("")}</div>${provider.notes?.length ? `<ul>${provider.notes.map(note => `<li>${escape(note)}</li>`).join("")}</ul>` : '<p class="cell-note">Configuration inspected. Execution is evaluated separately.</p>'}`).join("")}</details>` : ""}</section>`;
}
function complianceFixInstructions(check) {
  const plan = check.remediation_plan;
  if (!plan) return "";
  const steps = items => `<ol>${(items || []).map(step => `<li>${escape(step)}</li>`).join("")}</ol>`;
  return `<details class="compliance-fix-instructions"><summary>Fix instructions</summary>${plan.file ? `<p><strong>File:</strong> <code>${escape(plan.file)}</code></p>` : ""}${steps(plan.steps)}${plan.example ? `<pre><code>${escape(plan.example.content)}</code></pre>` : ""}${plan.verification?.length ? `<h4>Verify the change</h4>${steps(plan.verification)}` : ""}<div class="sources">${(plan.references || []).map(source => link(source.url, source.label)).join("")}</div></details>`;
}
function reportContent(rows, format, headerLines = []) {
  if (format === "csv") {
    const cell = value => {
      let text = String(value ?? "");
      if (/^[\s\uFEFF]*[=+@-]/.test(text)) text = "'" + text;
      return '"' + text.replace(/"/g, '""') + '"';
    };
    return "\uFEFF" + rows.map(row => row.map(cell).join(",")).join("\r\n") + "\r\n";
  }
  const cell = value => String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/\r\n?|\n/g, "<br>");
  const table = row => "| " + row.map(cell).join(" | ") + " |";
  return [...headerLines, table(rows[0]), table(rows[0].map(() => "---")), ...rows.slice(1).map(table), ""].join("\n");
}
function teamComplianceReport(snapshot, format) {
  if (!["md", "csv"].includes(format)) throw Error("Choose Markdown or CSV.");
  const repositories = complianceRepositories(snapshot);
  if (!repositories?.length) throw Error("Load repository data before downloading a report.");
  const names = {pass: "Pass", fail: "Fail", not_applicable: "Not applicable", recommended: "Recommended", compliant: "Compliant", non_compliant: "Non-compliant"};
  const label = status => names[status] || "Not verified";
  const requirements = [...new Set(repositories.flatMap(repo => (repo.compliance?.checks || []).map(check => check.title)))];
  const rows = [["Repository", "Domain", "Tier", "Compliance", ...requirements], ...repositories.map(repo => [
    repo.full_name || repo.name, repo.group, repo.compliance?.tier ? `Tier ${repo.compliance.tier}` : "Not available", label(complianceState(repo)),
    ...requirements.map(title => label(repo.compliance?.checks?.find(check => check.title === title)?.status)),
  ])];
  const collected = new Date(snapshot.generated_at);
  const date = Number.isNaN(collected.getTime()) ? null : collected.toISOString();
  const content = reportContent(rows, format, [`# Compliance results`, "", `${repositories.length} repositories · Snapshot: ${date || "Not available"}`, ""]);
  return {content, filename: `eco-ansible-compliance-${(date || new Date().toISOString()).slice(0, 10)}.${format}`, type: format === "csv" ? "text/csv;charset=utf-8" : "text/markdown;charset=utf-8"};
}
function downloadComplianceReport(format) {
  const feedback = byId("report-download-feedback");
  let url, anchor;
  try {
    const report = teamComplianceReport(view.snapshot, format);
    url = URL.createObjectURL(new Blob([report.content], {type: report.type}));
    anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = report.filename;
    anchor.hidden = true;
    document.body.append(anchor);
    anchor.click();
    const count = complianceRepositories(view.snapshot).length;
    feedback.textContent = `Download started · ${count} ${count === 1 ? "repository" : "repositories"} · ${format === "csv" ? "CSV" : "Markdown"}`;
  } catch (error) {
    feedback.textContent = "Could not download the report. " + error.message;
  } finally {
    anchor?.remove();
    if (url) setTimeout(() => URL.revokeObjectURL(url), 1000);
    feedback.hidden = false;
    byId("report-download").open = false;
    byId("report-download-toggle").focus();
  }
}
byId("download-markdown").addEventListener("click", () => downloadComplianceReport("md"));
byId("download-csv").addEventListener("click", () => downloadComplianceReport("csv"));
byId("report-download").addEventListener("keydown", event => {
  if (event.key === "Escape") {
    event.preventDefault();
    byId("report-download").open = false;
    byId("report-download-toggle").focus();
  }
});
document.addEventListener("click", event => {
  if (!byId("report-download").contains(event.target)) byId("report-download").open = false;
});

function ownerReportName(repo, role) {
  const report = repo.main_contributors;
  if (!report || report.status === "unavailable") return "Unavailable";
  const person = ownerPerson(repo, role);
  return person ? `${person.name} (@${person.login})` : "Not assigned";
}
function teamOwnersReport(snapshot, format) {
  if (!["md", "csv"].includes(format)) throw Error("Choose Markdown or CSV.");
  const repositories = snapshot?.repositories || [];
  if (!repositories.length) throw Error("Load repository data before downloading a report.");
  const rows = [["Repository", "Domain", "Leader", "Backup"], ...repositories.map(repo => [
    repo.full_name || repo.name, repo.group || "Ungrouped", ownerReportName(repo, "leader"), ownerReportName(repo, "backup"),
  ])];
  const collected = new Date(snapshot.generated_at);
  const date = Number.isNaN(collected.getTime()) ? null : collected.toISOString();
  const content = reportContent(rows, format, [`# Ownership assignments`, "", `${repositories.length} repositories · Snapshot: ${date || "Not available"}`, ""]);
  return {content, filename: `eco-ansible-owners-${(date || new Date().toISOString()).slice(0, 10)}.${format}`, type: format === "csv" ? "text/csv;charset=utf-8" : "text/markdown;charset=utf-8"};
}
function downloadOwnersReport(format) {
  const feedback = byId("owners-download-feedback");
  let url, anchor;
  try {
    const report = teamOwnersReport(view.snapshot, format);
    url = URL.createObjectURL(new Blob([report.content], {type: report.type}));
    anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = report.filename;
    anchor.hidden = true;
    document.body.append(anchor);
    anchor.click();
    const count = (view.snapshot?.repositories || []).length;
    feedback.textContent = `Download started · ${count} ${count === 1 ? "repository" : "repositories"} · ${format === "csv" ? "CSV" : "Markdown"}`;
  } catch (error) {
    feedback.textContent = "Could not download the owners report. " + error.message;
  } finally {
    anchor?.remove();
    if (url) setTimeout(() => URL.revokeObjectURL(url), 1000);
    feedback.hidden = false;
    byId("owners-download").open = false;
    byId("owners-download-toggle").focus();
  }
}
byId("download-owners-markdown").addEventListener("click", () => downloadOwnersReport("md"));
byId("download-owners-csv").addEventListener("click", () => downloadOwnersReport("csv"));
byId("owners-download").addEventListener("keydown", event => {
  if (event.key === "Escape") {
    event.preventDefault();
    byId("owners-download").open = false;
    byId("owners-download-toggle").focus();
  }
});
document.addEventListener("click", event => {
  if (!byId("owners-download").contains(event.target)) byId("owners-download").open = false;
});

function complianceReportMarkdown(repo) {
  const report = repo.compliance, checks = report?.checks || [];
  const text = value => String(value ?? "").replace(/\r\n?/g, "\n");
  const cell = value => text(value).replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/\n/g, "<br>");
  const resultName = status => ({pass: "Pass", fail: "Fail", unknown: "Not verified", not_applicable: "Not applicable", recommended: "Recommended", compliant: "Compliant", non_compliant: "Non-compliant"}[status] || "Not verified");
  const lines = [`# Compliance results: ${text(repo.full_name)}`, ""];
  if (!report) return lines.concat("No compliance results are available in this snapshot.", "").join("\n");
  if (report.tier_label) lines.push(text(report.tier_label), "");
  lines.push("## Requirements and results", "", "| Requirement | Current status | Result |", "| --- | --- | --- |");
  for (const check of checks) lines.push(`| ${cell(check.title)} | ${cell(check.observed)} | ${resultName(check.status)} |`);
  const failed = checks.filter(check => check.status === "fail"), recommended = checks.filter(check => check.status === "recommended");
  const sections = [["How to fix failed checks", failed], ["Recommended improvements", recommended]];
  for (const [heading, group] of sections) {
    if (group.length) lines.push("", `## ${heading}`);
    for (const check of group) appendCopiedFix(lines, check, text);
  }
  return lines.join("\n").trimEnd() + "\n";
}
function appendCopiedFix(lines, check, text) {
  lines.push("", `### ${text(check.title)}`, "");
  const plan = check.remediation_plan;
  if (!plan) { lines.push(text(check.remediation || "Review the missing configuration for this requirement.")); return; }
  if (plan.file) lines.push(`File: ${text(plan.file)}`, "");
  lines.push(...(plan.steps || []).map((step, index) => `${index + 1}. ${text(step)}`));
  if (plan.example) {
    const code = text(plan.example.content), fence = "`".repeat(Math.max(3, ...[...code.matchAll(/`+/g)].map(match => match[0].length + 1)));
    lines.push("", fence + (plan.example.language || ""), code.trimEnd(), fence);
  }
  if (plan.references?.length) lines.push("", ...plan.references.map(source => `- Standards guidance: ${text(source.label)} — ${text(source.url)}`));
}
async function copyComplianceReport(button) {
  const context = complianceReportContext;
  if (!context || button.disabled) return;
  const dialog = byId("compliance-dialog"), feedback = dialog.querySelector("[data-copy-feedback]");
  const markdown = complianceReportMarkdown(context.repo);
  button.disabled = true;
  button.setAttribute("aria-busy", "true");
  feedback.textContent = "Copying results and fixes…";
  try {
    await navigator.clipboard.writeText(markdown);
    if (complianceReportContext !== context) return;
    feedback.textContent = "Results and fixes copied as Markdown.";
    dialog.querySelector("[data-copy-fallback]").hidden = true;
  } catch {
    if (complianceReportContext !== context) return;
    feedback.textContent = "Automatic copy is unavailable. Copy the selected results and fixes below.";
    const fallback = dialog.querySelector("[data-copy-fallback]"), field = dialog.querySelector("[data-copy-text]");
    fallback.hidden = false;
    field.value = markdown;
    field.focus();
    field.select();
  } finally {
    button.disabled = false;
    button.removeAttribute("aria-busy");
  }
}
function openComplianceReport(repo, button) {
  const dialog = byId("compliance-dialog"), report = repo.compliance;
  complianceReturnTarget = button;
  complianceReportContext = {repo};
  const rows = (report?.checks || []).map(check => `<tr><th scope="row">${escape(check.title)}${check.standard ? ` <span class="compliance-standard" title="Team standard ${escape(check.standard)}">${escape(check.standard)}</span>` : ""}<p>${escape(complianceRequirement(check, report))}</p></th><td data-label="Current status"><p>${escape(check.observed)}</p>${(check.notes || []).map(note => `<p class="cell-note">${escape(note)}</p>`).join("")}${check.confidence === "inferred" ? '<p class="cell-note">Evidence: inferred</p>' : ""}${check.remediation ? `<p class="compliance-remediation"><strong>To resolve:</strong> ${escape(check.remediation)}</p>` : ""}${complianceFixInstructions(check)}${complianceEvidence(check)}</td><td data-label="Meets standard">${complianceBadge(check.status, true)}</td></tr>`).join("");
  dialog.innerHTML = `<div class="details-sheet compliance-sheet"><header class="details-sheet-heading"><div><h2 id="compliance-report-title">${escape(repo.display_name || repo.name)}</h2><p>Compliance report${report ? ` · ${escape(complianceTierLabel(report))}` : ""}</p></div><button class="details-close" type="button" data-close-compliance aria-label="Close compliance report"><svg class="layout-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8m0-8-8 8"/></svg></button></header>
    <div class="details-sheet-body compliance-report-body" tabindex="0" aria-label="Scrollable compliance report"><section class="compliance-copy-fallback" data-copy-fallback hidden><label for="compliance-copy-text">Results and fixes (Markdown)</label><textarea id="compliance-copy-text" data-copy-text readonly tabindex="0" spellcheck="false"></textarea></section><div class="compliance-report-intro">${complianceBadge(complianceState(repo))}<p>Checks inspect CI configuration on the default branch, including disabled workflows. GitHub Actions run results are shown in Repositories. Azure execution and test-target coverage are not verified.</p></div>${complianceProviders(report)}${report ? `<table class="compliance-report-table"><caption>Required standards and evidence${report.commit_sha ? ` · commit ${escape(report.commit_sha.slice(0,7))}` : ""}</caption><thead><tr><th scope="col">Requirement</th><th scope="col">Current status</th><th scope="col">Meets standard</th></tr></thead><tbody>${rows}</tbody></table>` : '<p>No compliance results in this snapshot. Run a collection with the updated collector to evaluate the requirements.</p>'}</div>
    <footer class="details-sheet-footer compliance-footer">${link(repo.url,"View repository on GitHub")}<div class="compliance-footer-actions"><button type="button" data-copy-compliance title="Copy the results table and fixes for failed and recommended checks as Markdown">Copy results &amp; fixes</button><button type="button" data-close-compliance>Close report</button></div><p class="compliance-copy-feedback" data-copy-feedback role="status" aria-live="polite"></p></footer></div>`;
  dialog.showModal();
  dialog.querySelector("[data-close-compliance]").focus();
}
byId("compliance-list").addEventListener("click", event => {
  const button = event.target.closest("[data-compliance-report]");
  if (!button) return;
  const repo = view.snapshot?.repositories.find(repo => repo.full_name === button.dataset.complianceReport);
  if (repo) openComplianceReport(repo, button);
});
byId("compliance-dialog").addEventListener("click", event => {
  const copy = event.target.closest("[data-copy-compliance]");
  if (copy) { copyComplianceReport(copy); return; }
  if (event.target.closest("[data-close-compliance]")) closeComplianceReport();
  const dialog = byId("compliance-dialog"), box = dialog.getBoundingClientRect();
  if (event.target === dialog && (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom)) closeComplianceReport();
});
byId("compliance-dialog").addEventListener("keydown", handleDetailsKey);
byId("compliance-dialog").addEventListener("close", () => { if (complianceReturnTarget?.isConnected) complianceReturnTarget.focus(); complianceReturnTarget = null; complianceReportContext = null; });

function updateFreshness() {
  if (!view.snapshot) return;
  const snapshot = view.snapshot, timestamp = snapshot.generated_at, interval = Number(snapshot.refresh_minutes) || 30;
  byId("snapshot-time").textContent = timestamp ? `Updated ${relative(timestamp)}` : "No snapshot yet";
  byId("snapshot-time").title = timestamp ? new Date(timestamp).toLocaleString() : "";
  byId("refresh-description").textContent = `Collection scheduled every ${interval} minutes`;
  const incomplete = snapshot.repositories.filter(repo => repo.errors?.length).length;
  const messages = [];
  if (view.lastFetchFailed) messages.push("Reload failed. Showing the last snapshot loaded in this browser.");
  if (snapshotIsStale(snapshot)) messages.push("Collection is overdue. Reload data only fetches the published snapshot; it cannot start a collection.");
  if (incomplete) messages.push(`${incomplete} ${incomplete === 1 ? "repository has" : "repositories have"} incomplete data. Open repository details for the collection errors.`);
  byId("notice").hidden = messages.length === 0;
  byId("notice").innerHTML = messages.map(escape).join(" ") + (snapshotIsStale(snapshot) ? ` ${link(collectionWorkflowURL, "Open the collection workflow on GitHub")} and run it on main to request fresh data.` : "");
}
function render() {
  updateForMe();
  updateLayout();
  const isIssues = view.mode === "issues", isCompliance = view.mode === "compliance",
        isOwners = view.mode === "owners", isHealth = view.mode === "health",
        isRepositories = view.mode === "repositories";
  byId("repo-list").hidden = !isRepositories;
  byId("health-list").hidden = !isHealth;
  byId("compliance-list").hidden = !isCompliance;
  byId("owners-list").hidden = !isOwners;
  byId("issue-list").hidden = !isIssues;
  byId("team-overview").hidden = !isRepositories;
  byId("health-overview").hidden = !isHealth;
  byId("issues-overview").hidden = !isIssues;
  byId("compliance-overview").hidden = !isCompliance;
  byId("owners-overview").hidden = !isOwners;
  if (!isCompliance) {
    byId("report-download").open = false;
    byId("report-download-feedback").hidden = true;
  }
  if (!isOwners) {
    byId("owners-download").open = false;
    byId("owners-download-feedback").hidden = true;
  }
  for (const id of ["download-markdown", "download-csv"]) byId(id).disabled = !complianceRepositories(view.snapshot).length;
  for (const id of ["download-owners-markdown", "download-owners-csv"]) byId(id).disabled = !(view.snapshot?.repositories || []).length;
  byId("compliance-status-control").hidden = !isCompliance;
  byId("tier-control").hidden = !isCompliance;
  byId("sort-control").hidden = isIssues || isOwners || isHealth;
  document.querySelectorAll("[data-view]").forEach(button => { const selected = button.dataset.view === view.mode; button.classList.toggle("active", selected); button.setAttribute("aria-pressed", String(selected)); });
  byId("page-title").textContent = isCompliance ? "Compliance" : isIssues ? "Issue triage" : isOwners ? "Owners" : isRepositories ? "Repository overview" : "Health";
  const minimumCore = view.snapshot?.repositories.find(repo => repo.compliance?.minimum_core_version)?.compliance.minimum_core_version || "2.16";
  byId("minimum-core-floor").textContent = minimumCore;
  byId("view-description").textContent = isCompliance ? `Team standards S1–S5, checked in each CI provider, with declared Core support >= ${minimumCore}. S1 shared-workflow requirements depend on each repository's tier; S5 CODEOWNERS applies to team-owned repositories.` : isIssues ? "Open issues under 30 days old with no assignee, and either no labels or a needs-triage label. Contributor filters apply to each issue’s collection." : isOwners ? "Leader and backup assignments maintained in the dashboard configuration. Owner cards select the Contributor filter." : isRepositories ? "Releases, issue queues, and integration-test history for every collection. Minimum Core is each repository’s declared requires_ansible." : "Repositories that need attention: issues to triage, compliance gaps, and integration tests that failed, never ran, or went stale.";
  byId("page-intro").textContent = isCompliance ? "Required CI standards and the changes each collection needs." : isIssues ? "Open issue and pull request totals, and the issues each collection still needs to triage." : isOwners ? "Leader and backup assignments for the team’s repositories." : isRepositories ? "Releases, issue queues, and integration-test history across the team’s content." : "Repositories that need attention across the team’s content.";
  if (!view.snapshot) return;
  const all = view.snapshot.repositories, query = byId("search").value.trim().toLowerCase(), domain = byId("domain").value;
  byId("stat-total").textContent = all.length;
  byId("stat-integration").textContent = all.filter(integrationAttention).length;
  byId("stat-triage").textContent = knownTotal(all, triageCount);
  byId("stat-prs").textContent = knownTotal(all, repo => repo.open_prs);
  byId("stat-open-issues").textContent = knownTotal(all, repo => repo.open_issues);
  byId("stat-open-prs").textContent = knownTotal(all, repo => repo.open_prs);
  byId("stat-issues-triage").textContent = knownTotal(all, triageCount);
  byId("stat-alert-repos").textContent = all.filter(repo => triageCount(repo) > 0).length;
  const flagged = all.filter(repo => healthSignals(repo).length);
  byId("health-attention").textContent = flagged.length;
  byId("health-triage").textContent = knownTotal(all, triageCount);
  byId("health-noncompliant").textContent = all.filter(repo => complianceState(repo) === "non_compliant").length;
  byId("health-integration").textContent = all.filter(integrationAttention).length;
  byId("health-count").textContent = flagged.length;
  byId("repo-count").textContent = all.length;
  byId("issue-count").textContent = knownTotal(all, triageCount);
  const collections = complianceRepositories(view.snapshot);
  byId("compliance-count").textContent = collections.length;
  byId("compliance-total").textContent = collections.length;
  byId("compliance-passed").textContent = collections.filter(repo => complianceState(repo) === "compliant").length;
  byId("compliance-failed").textContent = collections.filter(repo => complianceState(repo) === "non_compliant").length;
  byId("compliance-unknown").textContent = collections.filter(repo => complianceState(repo) === "unknown").length;
  const people = availableContributors();
  const ownershipAvailable = all.some(repo => repo.main_contributors && repo.main_contributors.status !== "unavailable");
  const incompleteOwnership = all.some(repo => !repo.main_contributors || repo.main_contributors.status === "unavailable");
  byId("owners-count").textContent = ownershipAvailable ? `${people.size}${incompleteOwnership ? "+" : ""}` : "—";
  byId("owners-total").textContent = all.length;
  byId("owners-people").textContent = ownershipAvailable ? `${people.size}${incompleteOwnership ? "+" : ""}` : "—";
  const covered = all.filter(repo => repo.main_contributors?.status === "assigned" && ownerPerson(repo, "leader") && ownerPerson(repo, "backup")).length;
  byId("owners-covered").textContent = ownershipAvailable ? `${covered}${incompleteOwnership ? "+" : ""}` : "—";
  if (isCompliance) {
    renderCompliance(collections, query, domain);
  } else if (isOwners) {
    renderOwners(all, query, domain);
  } else if (isHealth) {
    renderHealth(all, query, domain);
  } else if (isIssues) {
    const groups = all.filter(repo => (!domain || repo.group === domain) && matchesContributor(repo))
      .map(repo => {
        const repoText = `${repo.full_name} ${repo.display_name || ""} ${repo.group} ${contributorSearchText(repo)}`;
        const issues = triageIssues(repo).filter(issue => `${repoText} ${issue.title} ${(issue.labels || []).join(" ")}`.toLowerCase().includes(query));
        issues.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
        return {repo, issues};
      })
      .filter(group => group.issues.length)
      .sort((a, b) => (a.repo.display_name || a.repo.name).localeCompare(b.repo.display_name || b.repo.name));
    const count = groups.reduce((total, group) => total + group.issues.length, 0);
    const loaded = all.some(repo => triageCount(repo) != null), filtered = query || domain || byId("contributor").value;
    byId("issue-list").innerHTML = groups.length ? groups.map(group => issueRepoGroup(group.repo, group.issues)).join("")
      : !loaded ? empty("Issue triage data is not available yet", "Reload after the next successful collection to see issues needing triage.")
      : filtered ? empty("No matching issues need triage", "Try another domain, contributor, or search. This view lists open issues under 30 days old with no assignee, and no labels or a needs-triage label.")
      : empty("No issues need triage", "Every open issue under 30 days old is assigned or labeled.");
    byId("shown-count").textContent = `${count} ${count === 1 ? "issue needs" : "issues need"} triage across ${groups.length} ${groups.length === 1 ? "repository" : "repositories"} · opened in the past 30 days`;
  } else {
    const rows = all.filter(repo => (!domain || repo.group === domain)
      && matchesContributor(repo)
      && `${repo.full_name} ${repo.display_name || ""} ${repo.group} ${repo.description} ${contributorSearchText(repo)} ${(repo.topics || []).join(" ")}`.toLowerCase().includes(query));
    rows.sort((a, b) => {
      const mode = byId("sort").value;
      const delta = mode === "updated" ? (Date.parse(b.commit?.date) || 0) - (Date.parse(a.commit?.date) || 0) : mode === "prs" ? (b.open_prs ?? -1) - (a.open_prs ?? -1) : 0;
      return delta || a.full_name.localeCompare(b.full_name);
    });
    const groups = [...new Set([...(view.snapshot.groups || []), ...rows.map(repo => repo.group || "Ungrouped")])];
    const headings = '<div class="column-labels" aria-hidden="true"><span>Repository</span><span>Needs<br>triage</span><span>Total open<br>issues</span><span>PRs</span><span>Release</span><span>Last<br>release</span><span>Min<br>Core</span><span>Integration<br>tests</span></div>';
    const grouped = groups.map(group => {
      const members = rows.filter(repo => (repo.group || "Ungrouped") === group);
      return members.length ? `<section class="domain-group" aria-label="${escape(group)} repositories"><div class="domain-heading"><h2>${escape(group)}</h2><span>${members.length} ${members.length === 1 ? "repository" : "repositories"}</span></div><div class="repo-grid">${members.map(repoRow).join("")}</div></section>` : "";
    }).join("");
    byId("repo-list").innerHTML = rows.length ? headings + grouped : all.length ? empty("No matching repositories", "Try another search or domain filter.") : empty("Your repositories will appear here", "Add your selected public repositories to config/repos.json, then run the dashboard workflow.");
    byId("shown-count").textContent = `Showing ${rows.length} of ${all.length} repositories`;
  }
  byId("repo-list").setAttribute("aria-busy", "false");
  byId("health-list").setAttribute("aria-busy", "false");
  updateFreshness();
}
function setView(mode) {
  if (!["health", "repositories", "issues", "compliance", "owners"].includes(mode)) return;
  view.mode = mode; render();
}
function populateFilters(snapshot) {
  const currentDomain = byId("domain").value;
  const groups = [...new Set([...(snapshot.groups || []), ...snapshot.repositories.map(repo => repo.group || "Ungrouped")])];
  byId("domain").innerHTML = '<option value="">All domains</option>' + groups.map(group => `<option value="${escape(group)}">${escape(group)}</option>`).join("");
  byId("domain").value = groups.includes(currentDomain) ? currentDomain : "";
  const selectedContributor = byId("contributor").value;
  const people = new Map(snapshot.repositories.flatMap(contributorPeople).map(person => [person.login.toLowerCase(), person.name]));
  const hasUnassigned = snapshot.repositories.some(repo => repo.main_contributors?.status === "unassigned");
  byId("contributor").innerHTML = '<option value="">All contributors</option>' + [...people].sort((a,b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0])).map(([login,name]) => `<option value="${escape(login)}">${escape(name)}</option>`).join("") + (hasUnassigned ? '<option value="__unassigned__">Unassigned</option>' : "");
  byId("contributor").value = people.has(selectedContributor) || selectedContributor === "__unassigned__" && hasUnassigned ? selectedContributor : "";
  const draftPerson = byId("remembered-name").value;
  byId("remembered-name").innerHTML = '<option value="">Choose your name</option>' + [...people].sort((a,b) => a[1].localeCompare(b[1])).map(([login,name]) => `<option value="${escape(login)}">${escape(name)}</option>`).join("");
  byId("remembered-name").value = people.has(draftPerson) ? draftPerson : "";
  if (!people.size) closeNamePicker(false);
}
async function loadSnapshot(showFeedback = false) {
  if (view.loading) return;
  const previousTimestamp = view.snapshot?.generated_at;
  view.loading = true;
  byId("reload").disabled = true;
  byId("reload").textContent = "Reloading…";
  byId("reload-feedback").hidden = !showFeedback;
  if (showFeedback) byId("reload-feedback").textContent = "Checking for a newer published snapshot…";
  try {
    const response = await fetch(`data/status.json?t=${Date.now()}`, {cache: "no-store"});
    if (!response.ok) throw new Error("Snapshot unavailable");
    const snapshot = await response.json();
    if (snapshot.schema_version !== 1 || !Array.isArray(snapshot.repositories)) throw new Error("Unsupported snapshot");
    view.snapshot = snapshot;
    view.lastFetchFailed = false;
    byId("brand-name").textContent = snapshot.title || "ECO Ansible";
    document.title = `${snapshot.title || "ECO Ansible"} · Team dashboard`;
    populateFilters(snapshot);
    render();
    if (showFeedback) {
      byId("reload-feedback").textContent = snapshot.generated_at === previousTimestamp
        ? `No newer snapshot is published. Showing data collected ${relative(snapshot.generated_at)}.`
        : `Loaded the published snapshot collected ${relative(snapshot.generated_at)}.`;
    }
  } catch {
    view.lastFetchFailed = true;
    if (showFeedback) byId("reload-feedback").textContent = view.snapshot
      ? "Reload failed. Keeping the previously loaded snapshot. Try again."
      : "Reload failed. No snapshot could be loaded. Try again.";
    if (view.snapshot) updateFreshness();
    else {
      render();
      const message = empty("Repository data is unavailable", "Use Reload data after the next successful dashboard deployment. For a local preview, run the collector before starting the web server.");
      byId("health-list").innerHTML = message;
      byId("repo-list").innerHTML = message;
      byId("issue-list").innerHTML = message;
      byId("compliance-list").innerHTML = message;
      byId("owners-list").innerHTML = message;
      byId("repo-list").setAttribute("aria-busy", "false");
      byId("health-list").setAttribute("aria-busy", "false");
      byId("shown-count").textContent = "No snapshot available";
    }
  } finally { view.loading = false; byId("reload").disabled = false; byId("reload").textContent = "Reload data"; }
}
view.detailsDisplay = "floating";
try {
  const requested = new URL(location.href).searchParams.get("details");
  if (["floating", "inline"].includes(requested)) { view.detailsDisplay = requested; view.layout = "tiles"; }
} catch {}
let detailsTrigger = null, dialogReturnTarget = null, restoreDialogFocus = true, detailsSequence = 0;

function detailsSheet(summary, display) {
  const article = summary.closest(".repo-row"), source = article.querySelector(".detail-body");
  const name = article.querySelector(".repo-name"), owner = article.querySelector(".repo-owner").textContent;
  const sections = [...source.children], id = `repository-detail-${++detailsSequence}`;
  const keys = ["core", "activity"], names = ["Core & tests", "Activity"];
  const panels = keys.map((key, index) => `<div id="${id}-${key}-panel" role="tabpanel" aria-labelledby="${id}-${key}-tab" data-detail-panel="${key}"${index ? " hidden" : ""}>${sections[index]?.outerHTML || ""}${index === 1 ? sections.slice(2).map(section => section.outerHTML).join("") : ""}</div>`).join("");
  const titleTag = display === "floating" ? "h2" : "h3";
  return `<div class="details-sheet${display === "inline" ? " inline-details-sheet" : ""}">
    <header class="details-sheet-heading"><div><${titleTag} id="${id}-title">${escape(name.textContent)}</${titleTag}><p>${escape(owner)}</p></div><button class="details-close" type="button" data-close-details aria-label="Close repository details"><svg class="layout-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8m0-8-8 8"/></svg></button></header>
    <div class="details-tabs" role="tablist" aria-label="Repository detail sections">${keys.map((key,index) => `<button type="button" role="tab" id="${id}-${key}-tab" aria-controls="${id}-${key}-panel" aria-selected="${!index}" tabindex="${index ? -1 : 0}" data-detail-tab="${key}">${names[index]}</button>`).join("")}</div>
    <div class="details-sheet-body" tabindex="0" aria-label="Scrollable repository details">${panels}</div>
    <footer class="details-sheet-footer">${link(name.getAttribute("href"), "View on GitHub")}<button type="button" data-details-display="${display === "floating" ? "inline" : "floating"}">${display === "floating" ? "Show in tile" : "Open window"}</button></footer>
  </div>`;
}

function updateDetailsDisplay() {
  const visible = view.layout === "tiles" && view.mode === "repositories";
  byId("details-display").hidden = !visible;
  document.documentElement.dataset.detailsDisplay = view.detailsDisplay;
  byId("details-display").querySelectorAll("[data-details-display]").forEach(button => {
    button.setAttribute("aria-pressed", String(button.dataset.detailsDisplay === view.detailsDisplay));
  });
}

function closeRepositoryDetails(restoreFocus = true, keepNativeOpen = false) {
  const trigger = detailsTrigger, dialog = byId("repository-dialog");
  if (dialog.open) { restoreDialogFocus = restoreFocus; dialog.close(); }
  document.querySelectorAll(".inline-details-sheet").forEach(sheet => {
    sheet.closest("details").open = keepNativeOpen;
    sheet.remove();
  });
  detailsTrigger = null;
  if (restoreFocus && trigger?.isConnected) trigger.focus();
}

function openRepositoryDetails(summary) {
  closeRepositoryDetails(false);
  detailsTrigger = summary;
  const dialog = byId("repository-dialog");
  if (view.detailsDisplay === "floating" && typeof dialog.showModal === "function") {
    dialog.innerHTML = detailsSheet(summary, "floating");
    dialog.setAttribute("aria-labelledby", dialog.querySelector(".details-sheet-heading h2").id);
    dialogReturnTarget = summary;
    restoreDialogFocus = true;
    dialog.showModal();
    dialog.querySelector("[data-close-details]").focus();
  } else {
    const details = summary.closest("details");
    details.insertAdjacentHTML("beforeend", detailsSheet(summary, "inline"));
    details.open = true;
    const sheet = details.querySelector(".inline-details-sheet");
    sheet.scrollIntoView({block: "nearest"});
    sheet.querySelector("[data-close-details]").focus({preventScroll: true});
  }
}

function setDetailsDisplay(display) {
  if (!["floating", "inline"].includes(display)) return;
  const previous = detailsTrigger;
  closeRepositoryDetails(false);
  view.detailsDisplay = display;
  updateDetailsDisplay();
  try {
    const url = new URL(location.href);
    url.searchParams.set("details", display);
    history.replaceState(null, "", url);
  } catch {}
  if (previous?.isConnected && view.layout === "tiles" && view.mode === "repositories") openRepositoryDetails(previous);
}

function selectDetailTab(sheet, key, focus = false) {
  sheet.querySelectorAll("[data-detail-tab]").forEach(button => {
    const selected = button.dataset.detailTab === key;
    button.setAttribute("aria-selected", String(selected));
    button.tabIndex = selected ? 0 : -1;
    if (selected && focus) button.focus();
  });
  sheet.querySelectorAll("[data-detail-panel]").forEach(panel => { panel.hidden = panel.dataset.detailPanel !== key; });
  sheet.querySelector(".details-sheet-body").scrollTop = 0;
}

function handleDetailsClick(event) {
  const close = event.target.closest("[data-close-details]");
  if (close) { closeRepositoryDetails(); return; }
  const mode = event.target.closest("button[data-details-display]");
  if (mode) { setDetailsDisplay(mode.dataset.detailsDisplay); return; }
  const tab = event.target.closest("[data-detail-tab]");
  if (tab) { selectDetailTab(tab.closest(".details-sheet"), tab.dataset.detailTab); return; }
  const summary = event.target.closest(".details > summary");
  if (summary && view.layout === "tiles" && view.mode === "repositories") {
    event.preventDefault();
    openRepositoryDetails(summary);
  }
}

function handleDetailsKey(event) {
  const sheet = event.target.closest(".details-sheet");
  if (!sheet) return;
  if (event.key === "Tab" && sheet.closest("dialog")?.open) {
    const items = [...sheet.querySelectorAll('button:not([disabled]), a[href], [tabindex="0"]')]
      .filter(element => element.tabIndex >= 0 && element.getClientRects().length);
    const first = items[0], last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); return; }
    if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); return; }
  }
  if (event.key === "Escape" && sheet.classList.contains("inline-details-sheet")) {
    event.preventDefault(); closeRepositoryDetails(); return;
  }
  const tab = event.target.closest("[data-detail-tab]");
  if (!tab || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
  event.preventDefault();
  const tabs = [...sheet.querySelectorAll("[data-detail-tab]")], current = tabs.indexOf(tab);
  const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : (current + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
  selectDetailTab(sheet, tabs[next].dataset.detailTab, true);
}

for (const id of ["details-display", "repository-dialog", "repo-list"]) {
  byId(id).addEventListener("click", handleDetailsClick);
  byId(id).addEventListener("keydown", handleDetailsKey);
}
byId("repository-dialog").addEventListener("close", () => {
  if (restoreDialogFocus) {
    if (dialogReturnTarget?.isConnected) dialogReturnTarget.focus();
    detailsTrigger = null;
  }
  dialogReturnTarget = null;
});
byId("repository-dialog").addEventListener("click", event => {
  const dialog = byId("repository-dialog"), box = dialog.getBoundingClientRect();
  if (event.target === dialog && (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom)) closeRepositoryDetails();
});

function updateLayout() {
  const tiles = view.layout === "tiles", isRepositories = view.mode === "repositories";
  const listOnly = ["health", "issues", "owners"].includes(view.mode);
  if ((!tiles || !isRepositories) && detailsTrigger) closeRepositoryDetails(false, !tiles && isRepositories);
  updateDetailsDisplay();
  document.documentElement.dataset.layout = listOnly ? "list" : view.layout;
  const button = byId("layout-toggle");
  button.hidden = listOnly;
  button.setAttribute("aria-pressed", String(tiles));
  button.setAttribute("aria-label", tiles ? "Switch to list layout" : "Switch to tile layout");
  const icon = tiles
    ? '<path d="M6 4h8M6 8h8M6 12h8M2 4h.1M2 8h.1M2 12h.1"/>'
    : '<rect x="1.5" y="1.5" width="5" height="5"/><rect x="9.5" y="1.5" width="5" height="5"/><rect x="1.5" y="9.5" width="5" height="5"/><rect x="9.5" y="9.5" width="5" height="5"/>';
  button.innerHTML = `<svg class="layout-icon" viewBox="0 0 16 16" aria-hidden="true">${icon}</svg><span>${tiles ? "List" : "Tiles"}</span>`;
  if (tiles && isRepositories && !detailsTrigger) {
    const nativeOpen = [...document.querySelectorAll(".repo-row > .details[open]")].filter(details => !details.querySelector(".inline-details-sheet"));
    const summary = nativeOpen[0]?.querySelector("summary");
    nativeOpen.forEach(details => { details.open = false; });
    if (summary) openRepositoryDetails(summary);
  }
}
byId("layout-toggle").addEventListener("click", () => {
  view.layout = view.layout === "tiles" ? "list" : "tiles";
  try { localStorage.setItem("eco-layout", view.layout); } catch {}
  updateLayout();
});
function updateThemeButton() {
  const dark = document.documentElement.dataset.theme === "dark";
  byId("theme-toggle").textContent = dark ? "Light mode" : "Dark mode";
  byId("theme-toggle").setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
  byId("theme-toggle").setAttribute("aria-pressed", String(dark));
}
byId("theme-toggle").addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem("eco-theme", next); } catch {}
  updateThemeButton();
});
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", event => {
  try { if (localStorage.getItem("eco-theme")) return; } catch {}
  document.documentElement.dataset.theme = event.matches ? "dark" : "light";
  updateThemeButton();
});
for (const id of ["search", "domain", "contributor", "sort", "compliance-status", "tier"]) byId(id).addEventListener(id === "search" ? "input" : "change", render);
byId("for-me").addEventListener("click", toggleForMe);
byId("change-my-name").addEventListener("click", openNamePicker);
byId("for-me-picker").addEventListener("submit", rememberMyName);
byId("cancel-my-name").addEventListener("click", () => closeNamePicker());
for (const id of ["for-me-controls", "for-me-picker"]) byId(id).addEventListener("keydown", event => {
  if (event.key === "Escape" && !byId("for-me-picker").hidden) { event.preventDefault(); closeNamePicker(); }
});
byId("reload").addEventListener("click", () => loadSnapshot(true));
document.querySelectorAll("[data-view]").forEach(button => button.addEventListener("click", () => setView(button.dataset.view)));
byId("triage-summary").addEventListener("click", () => {
  byId("search").value = ""; byId("domain").value = ""; setView("issues");
});
byId("health-triage-summary").addEventListener("click", () => {
  byId("search").value = ""; byId("domain").value = ""; setView("issues");
});
byId("health-compliance-summary").addEventListener("click", () => {
  byId("search").value = ""; byId("domain").value = "";
  byId("compliance-status").value = "non_compliant"; setView("compliance");
});
byId("repo-list").addEventListener("click", event => {
  const anchor = event.target.closest("[data-repo]");
  if (!anchor) return;
  event.preventDefault();
  byId("search").value = anchor.dataset.repo; setView("issues");
});
byId("health-list").addEventListener("click", event => {
  const triage = event.target.closest("[data-repo]");
  if (triage) {
    event.preventDefault();
    byId("search").value = triage.dataset.repo; setView("issues");
    return;
  }
  const compliance = event.target.closest("[data-compliance-repo]");
  if (!compliance) return;
  event.preventDefault();
  byId("search").value = compliance.dataset.complianceRepo; setView("compliance");
});
byId("owners-list").addEventListener("click", event => {
  const card = event.target.closest("[data-owner-login]");
  if (!card) return;
  const select = byId("contributor");
  select.value = select.value === card.dataset.ownerLogin ? "" : card.dataset.ownerLogin;
  render();
  const replacement = [...byId("owners-list").querySelectorAll("[data-owner-login]")].find(button => button.dataset.ownerLogin === card.dataset.ownerLogin);
  replacement?.focus();
});
try { const requestedView = new URL(location.href).searchParams.get("view"); if (["health", "repositories", "issues", "compliance", "owners"].includes(requestedView)) view.mode = requestedView; } catch {}
updateLayout();
updateThemeButton();
setInterval(updateFreshness, 60000);
loadSnapshot();
