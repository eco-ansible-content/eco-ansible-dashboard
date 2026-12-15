"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

test("versioned asset URLs match the shipped JavaScript and stylesheet", () => {
  const {createHash} = require("node:crypto");
  const html = fs.readFileSync(path.join(__dirname, "../site/index.html"), "utf8");
  for (const asset of ['app.js', 'styles.css']) {
    const digest = createHash('sha256').update(fs.readFileSync(path.join(__dirname, '../site', asset))).digest('hex').slice(0, 12);
    assert.ok(html.includes(`${asset}?v=${digest}`), `${asset} needs a new cache version after content changes`);
  }
});

async function dashboard(snapshot, {storedLayout, storedPerson, storageBlocked = false} = {}) {
  const storage = new Map([...(storedLayout ? [["eco-layout", storedLayout]] : []), ...(storedPerson ? [["eco-person", storedPerson]] : [])]);
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, {
      value: ["compliance-status"].includes(id) ? "all" : id === "sort" ? "name" : "",
      hidden: ["for-me-picker", "for-me-feedback", "change-my-name"].includes(id), textContent: "", innerHTML: "", disabled: false,
      attributes: new Map(), listeners: new Map(), querySelectorAll: () => [], classList: {toggle() {}},
      setAttribute(name, value) { this.attributes.set(name, value); },
      removeAttribute(name) { this.attributes.delete(name); },
      addEventListener(name, callback) { this.listeners.set(name, callback); },
      focus() { this.focused = true; },
    });
    return elements.get(id);
  };
  const viewButtons = ["health", "repositories", "issues", "compliance", "owners"].map(mode => {
    const button = element(mode + "-tab");
    button.dataset = {view: mode};
    return button;
  });
  const state = {next: async () => snapshot, calls: 0};
  const context = vm.createContext({
    document: {addEventListener() {}, getElementById: element, querySelectorAll: selector => selector === "[data-view]" ? viewButtons : [], documentElement: {dataset: {theme: "light"}}},
    localStorage: {
      getItem: key => { if (storageBlocked) throw Error("Storage blocked"); return storage.get(key) || null; },
      setItem: (key, value) => { if (storageBlocked) throw Error("Storage blocked"); storage.set(key, value); },
    },
    matchMedia: () => ({addEventListener() {}}), setInterval() {}, URL,
    fetch: async () => { state.calls++; return {ok: true, json: () => state.next()}; },
  });
  const source = fs.readFileSync(path.join(__dirname, "../site/app.js"), "utf8")
    .replace(/loadSnapshot\(\);\s*$/, "globalThis.initialLoad = loadSnapshot();");
  vm.runInContext(source, context);
  await context.initialLoad;
  return {element, state, context, storage, clickLayout: () => element("layout-toggle").listeners.get("click")(), reload: () => vm.runInContext("loadSnapshot(true)", context)};
}
const snapshot = (minutes = 0) => ({schema_version: 1, repositories: [], generated_at: new Date(Date.now() - minutes * 60000).toISOString(), refresh_minutes: 30});

test("reload confirms when the published snapshot has not changed", async () => {
  const app = await dashboard(snapshot());
  await app.reload();
  assert.match(app.element("reload-feedback").textContent, /^No newer snapshot is published/);
  assert.equal(app.element("reload-feedback").hidden, false);
  assert.equal(app.element("reload").textContent, "Reload data");
});

function detailedReportRepo() {
  return {name: "collection", full_name: "example/collection", url: "https://github.com/example/collection", group: "Windows", default_branch: "trunk", errors: ["Partial metadata"], compliance: {
    state: "non_compliant", profile: "powershell", tier: 2, tier_label: "Tier 2 · PowerShell collection", collection_kind: "powershell", owned: true, commit_sha: "abc123", basis: "default_branch_configuration", discovery_complete: true,
    required_core_versions: ["2.20"], missing_versions: ["2.20"], integration_modes: ["windows-integration"],
    providers: [{name: "Azure Pipelines", notes: ["Provider warning"], sources: [{label: "Pipeline root", url: "https://github.com/example/collection/blob/abc123/azure.yml"}]}],
    standards_workflows: [{workflow: "certification.yml", ref: "a".repeat(40), status: "verified", sha_pinned: true, caller_url: "https://github.com/example/collection/blob/abc123/cert.yml", url: "https://github.com/eco-ansible-content/collections-standards/blob/pin/.github/workflows/certification.yml"}],
    checks: [{title: "Integration tests", status: "fail", observed: "first | detail\nsecond line", confidence: "explicit", basis: "configuration", notes: ["Coverage warning"], remediation: "Wire the existing test job", remediation_plan: {file: "azure.yml", steps: ["Inspect Windows targets", "Keep the self-hosted environment"], verification: ["Confirm targets executed"], example: {language: "yaml", content: "steps: []"}, references: [{label: "Team pattern", url: "https://github.com/example/reference"}]}, sources: [{label: "Test script", provider: "azure_pipelines", url: "https://github.com/example/collection/blob/abc123/test.sh", chain: [{label: "Root", url: "https://github.com/example/collection/blob/abc123/azure.yml"}, {label: "Script", url: "https://github.com/example/collection/blob/abc123/test.sh"}]}]},
      {title: "Unit tests", status: "not_applicable", observed: "PowerShell exemption"},
      {title: "Collection certification", status: "pass", observed: "Shared workflow"},
      {title: "Changelog fragment check", status: "unknown", observed: "Evidence incomplete"}],
  }};
}

test("copied Markdown contains the complete table and only failed-check fix instructions", async () => {
  const app = await dashboard(snapshot());
  app.context.repo = detailedReportRepo();
  const markdown = vm.runInContext('complianceReportMarkdown(repo)', app.context);
  for (const value of ['example/collection', 'first \\| detail<br>second line', '| Unit tests | PowerShell exemption | Not applicable |', '| Collection certification | Shared workflow | Pass |', '| Changelog fragment check | Evidence incomplete | Not verified |', 'File: azure.yml', 'Inspect Windows targets', 'Team pattern', '```yaml\nsteps: []\n```']) assert.ok(markdown.includes(value), value);
  assert.deepEqual([...markdown.matchAll(/^### (.+)$/gm)].map(match => match[1]), ['Integration tests']);
  for (const value of ['## CI providers', '## Version and integration policy', '## Centralized workflow calls', 'Snapshot collected at', 'Evidence confidence', 'Provider warning', 'Coverage warning', 'Confirm targets executed', 'Verify the change', 'Partial metadata']) assert.ok(!markdown.includes(value), value);
  assert.doesNotMatch(markdown, /\bS[2-7]\b/);
  assert.match(markdown, /Standards guidance:/);
  assert.doesNotMatch(markdown, /Reference pattern:|Evidence: No source links recorded/);
});

test("passing exempt and unverified checks get no copied instructions even when plans exist", async () => {
  const app = await dashboard(snapshot());
  app.context.repo = detailedReportRepo();
  app.context.repo.compliance.checks = app.context.repo.compliance.checks.slice(1).map(check => ({...check, remediation: 'Do not copy this', remediation_plan: {steps: ['Do not copy this']}}));
  const markdown = vm.runInContext('complianceReportMarkdown(repo)', app.context);
  assert.match(markdown, /\| Unit tests \| PowerShell exemption \| Not applicable \|/);
  assert.doesNotMatch(markdown, /How to fix|Do not copy this|^### /m);
});

test("older failed checks copy their available fix without duplicate explanations", async () => {
  const app = await dashboard(snapshot());
  app.context.repo = detailedReportRepo();
  delete app.context.repo.compliance.checks[0].remediation_plan;
  const markdown = vm.runInContext('complianceReportMarkdown(repo)', app.context);
  assert.match(markdown, /### Integration tests\n\nWire the existing test job/);
  assert.doesNotMatch(markdown, /Requirement:|Current status:|Evidence:/);
});

function prepareCopy(app) {
  const dialog = app.element('compliance-dialog');
  const nodes = Object.fromEntries(['[data-copy-feedback]', '[data-copy-fallback]', '[data-copy-text]', '[data-close-compliance]'].map(key => [key, {hidden: true, textContent: '', value: '', focus() { this.focused = true; }, select() { this.selected = true; }}]));
  dialog.querySelector = selector => nodes[selector];
  dialog.showModal = () => { dialog.open = true; };
  app.context.repo = detailedReportRepo();
  vm.runInContext('openComplianceReport(repo, null)', app.context);
  app.context.copyButton = app.element('copy-button');
  return nodes;
}

test("Copy results and fixes writes the opened report even if a newer snapshot loads", async () => {
  const data = snapshot(), app = await dashboard(data), nodes = prepareCopy(app);
  assert.match(app.element('compliance-dialog').innerHTML, /Copy results &amp; fixes<\/button>/);
  let copied;
  app.context.navigator = {clipboard: {writeText: async text => { copied = text; }}};
  vm.runInContext('view.snapshot = {...view.snapshot, repositories: [{...repo, compliance: {...repo.compliance, checks: [{title: "New result", status: "pass", observed: "Newer data"}]}}]}', app.context);
  await vm.runInContext('copyComplianceReport(copyButton)', app.context);
  assert.ok(copied.includes('first \\| detail<br>second line'));
  assert.ok(!copied.includes('Newer data'));
  assert.equal(nodes['[data-copy-feedback]'].textContent, 'Results and fixes copied as Markdown.');
  assert.equal(nodes['[data-copy-fallback]'].hidden, true);
  assert.equal(app.context.copyButton.disabled, false);
});

test("blocked or unsupported clipboard exposes complete selected Markdown for manual copying", async () => {
  for (const navigator of [undefined, {clipboard: {writeText: async () => { throw Error('Denied'); }}}]) {
    const app = await dashboard(snapshot()), nodes = prepareCopy(app);
    app.context.navigator = navigator;
    await vm.runInContext('copyComplianceReport(copyButton)', app.context);
    assert.match(nodes['[data-copy-feedback]'].textContent, /Automatic copy is unavailable/);
    assert.equal(nodes['[data-copy-fallback]'].hidden, false);
    assert.equal(nodes['[data-copy-text]'].selected, true);
    assert.match(nodes['[data-copy-text]'].value, /# Compliance results: example\/collection/);
    assert.equal(app.context.copyButton.disabled, false);
  }
});

test("pending clipboard requests do not change a newly opened report", async () => {
  const app = await dashboard(snapshot()), oldNodes = prepareCopy(app);
  let finish;
  app.context.navigator = {clipboard: {writeText: () => new Promise(resolve => { finish = resolve; })}};
  const copying = vm.runInContext('copyComplianceReport(copyButton)', app.context);
  assert.equal(app.context.copyButton.disabled, true);
  const newNodes = prepareCopy(app);
  finish();
  await copying;
  assert.equal(newNodes['[data-copy-feedback]'].textContent, '');
  assert.notEqual(oldNodes['[data-copy-feedback]'].textContent, 'Results and fixes copied as Markdown.');
});

test("fix instruction markup escapes configuration examples and supports older snapshots", async () => {
  const app = await dashboard(snapshot());
  app.context.check = {remediation_plan: {file: '<path>', steps: ['<script>'], example: {content: '<img src=x>'}, verification: ['Check <target>'], references: []}};
  const markup = vm.runInContext('complianceFixInstructions(check)', app.context);
  assert.match(markup, /&lt;script&gt;/);
  assert.match(markup, /&lt;img src=x&gt;/);
  assert.doesNotMatch(markup, /<script>|<img src=x>/);
  assert.equal(vm.runInContext('complianceFixInstructions({})', app.context), '');
});

test("reload distinguishes a newly published snapshot", async () => {
  const app = await dashboard(snapshot(40));
  app.state.next = async () => snapshot();
  await app.reload();
  assert.match(app.element("reload-feedback").textContent, /^Loaded the published snapshot/);
  assert.equal(app.element("notice").hidden, true);
});

test("failed reload preserves the displayed snapshot and reports failure", async () => {
  const original = snapshot(40), app = await dashboard(original);
  app.state.next = async () => { throw Error("Network unavailable"); };
  await app.reload();
  assert.match(app.element("reload-feedback").textContent, /Reload failed.*Keeping/);
  assert.equal(vm.runInContext("view.snapshot.generated_at", app.context), original.generated_at);
  assert.equal(app.element("reload").disabled, false);
});

test("overdue collection is explained separately from successful snapshot downloads", async () => {
  const app = await dashboard(snapshot(180));
  await app.reload();
  assert.match(app.element("reload-feedback").textContent, /^No newer snapshot/);
  assert.equal(app.element("notice").hidden, false);
  assert.match(app.element("notice").innerHTML, /Collection is overdue/);
  assert.match(app.element("notice").innerHTML, /https:\/\/github.com\/eco-ansible-content\/eco-ansible-dashboard\/actions\/workflows\/dashboard.yml/);
  assert.match(app.element("refresh-description").textContent, /Collection scheduled every 30 minutes/);
});

test("loading prevents duplicate requests and restores the button afterward", async () => {
  const app = await dashboard(snapshot());
  let resolve;
  app.state.next = () => new Promise(done => { resolve = done; });
  const loading = app.reload();
  await Promise.resolve();
  assert.equal(app.element("reload").disabled, true);
  assert.equal(app.element("reload").textContent, "Reloading…");
  await app.reload();
  assert.equal(app.state.calls, 2);
  resolve(snapshot());
  await loading;
  assert.equal(app.element("reload").disabled, false);
  assert.equal(app.element("reload").textContent, "Reload data");
});

test("repository layout defaults to list and ignores invalid saved choices", async () => {
  for (const storedLayout of [undefined, "invalid"]) {
    const app = await dashboard(snapshot(), {storedLayout});
    assert.equal(app.context.document.documentElement.dataset.layout, "list");
    assert.equal(app.element("layout-toggle").attributes.get("aria-label"), "Switch to tile layout");
  }
});

test("saved tiles layout is restored with an explicit accessible toggle state", async () => {
  const app = await dashboard(snapshot(), {storedLayout: "tiles"});
  vm.runInContext('setView("repositories")', app.context);
  assert.equal(app.context.document.documentElement.dataset.layout, "tiles");
  assert.equal(app.element("layout-toggle").hidden, false);
  assert.equal(app.element("layout-toggle").attributes.get("aria-pressed"), "true");
  assert.equal(app.element("layout-toggle").attributes.get("aria-label"), "Switch to list layout");
});

test("switching layouts preserves repository markup and filter inputs", async () => {
  const app = await dashboard(snapshot());
  vm.runInContext('setView("repositories")', app.context);
  app.element("repo-list").innerHTML = "Repository markup with an open disclosure";
  app.element("search").value = "windows";
  app.clickLayout();
  assert.equal(app.storage.get("eco-layout"), "tiles");
  assert.equal(app.context.document.documentElement.dataset.layout, "tiles");
  assert.equal(app.element("repo-list").innerHTML, "Repository markup with an open disclosure");
  assert.equal(app.element("search").value, "windows");
  app.clickLayout();
  assert.equal(app.storage.get("eco-layout"), "list");
});

test("layout switching still works when browser storage is unavailable", async () => {
  const app = await dashboard(snapshot(), {storageBlocked: true});
  vm.runInContext('setView("repositories")', app.context);
  app.clickLayout();
  assert.equal(app.context.document.documentElement.dataset.layout, "tiles");
});

test("issue browsing hides the repository layout control and restores the saved layout on return", async () => {
  const app = await dashboard(snapshot(), {storedLayout: "tiles"});
  vm.runInContext('setView("issues")', app.context);
  assert.equal(app.element("layout-toggle").hidden, true);
  assert.equal(app.context.document.documentElement.dataset.layout, "list");
  vm.runInContext('setView("repositories")', app.context);
  assert.equal(app.element("layout-toggle").hidden, false);
  assert.equal(app.context.document.documentElement.dataset.layout, "tiles");
});

 test("details comparison defaults to a floating window and accepts only known modes", async () => {
  const app = await dashboard(snapshot(), {storedLayout: "tiles"});
  vm.runInContext('setView("repositories")', app.context);
  assert.equal(app.context.document.documentElement.dataset.detailsDisplay, "floating");
  vm.runInContext('setDetailsDisplay("inline")', app.context);
  assert.equal(app.context.document.documentElement.dataset.detailsDisplay, "inline");
  vm.runInContext('setDetailsDisplay("invalid")', app.context);
  assert.equal(app.context.document.documentElement.dataset.detailsDisplay, "inline");
  assert.equal(app.context.document.documentElement.dataset.layout, "tiles");
});

test("detail clicks do not mistake the document mode attribute for a mode button", async () => {
  const app = await dashboard(snapshot(), {storedLayout: "tiles"});
  vm.runInContext('setView("repositories")', app.context);
  const summary = {name: "Repository details"};
  let prevented = false;
  app.context.detailEvent = {target: {closest(selector) {
    if (selector === '[data-details-display]') return {dataset: {detailsDisplay: "floating"}};
    if (selector === '.details > summary') return summary;
    return null;
  }}, preventDefault() { prevented = true; }};
  vm.runInContext('openRepositoryDetails = summary => { globalThis.openedSummary = summary; }; handleDetailsClick(detailEvent)', app.context);
  assert.equal(prevented, true);
  assert.equal(app.context.openedSummary, summary);
});

test("floating detail focus cycles between its first and last controls", async () => {
  const app = await dashboard(snapshot());
  const first = {tabIndex: 0, getClientRects: () => [1], focus() { app.context.document.activeElement = first; }};
  const last = {tabIndex: 0, getClientRects: () => [1], focus() { app.context.document.activeElement = last; }};
  const sheet = {querySelectorAll: () => [first,last], closest: () => ({open: true})};
  let prevented = 0;
  app.context.document.activeElement = first;
  app.context.focusEvent = {key: "Tab", shiftKey: true, target: {closest: () => sheet}, preventDefault() { prevented++; }};
  vm.runInContext('handleDetailsKey(focusEvent)', app.context);
  assert.equal(app.context.document.activeElement, last);
  app.context.focusEvent.shiftKey = false;
  vm.runInContext('handleDetailsKey(focusEvent)', app.context);
  assert.equal(app.context.document.activeElement, first);
  assert.equal(prevented, 2);
});

test("an open list disclosure hands its repository context to the selected tile detail view", async () => {
  const app = await dashboard(snapshot());
  vm.runInContext('setView("repositories")', app.context);
  const summary = {name: "Open repository"};
  const details = {open: true, querySelector: selector => selector === "summary" ? summary : null};
  app.context.document.querySelectorAll = selector => selector === ".repo-row > .details[open]" ? [details] : [];
  vm.runInContext('openRepositoryDetails = summary => { globalThis.reopenedSummary = summary; }', app.context);
  app.clickLayout();
  assert.equal(app.context.reopenedSummary, summary);
  assert.equal(details.open, false);
});


function triageSnapshot() {
  const data = snapshot();
  const repo = (name, group, open_issues, open_prs, numbers) => ({
    name, full_name: "ansible-collections/" + name, url: "https://github.com/ansible-collections/" + name, group, open_issues, open_prs,
    issue_activity: {days: 30, needs_triage_count: numbers.length, needs_triage: numbers.map((number, index) => ({
      number, title: `Triage ${name} ${number}`, url: `https://github.com/ansible-collections/${name}/issues/${number}`,
      created_at: new Date(Date.now() - index * 86400000).toISOString(), labels: index ? ["needs-triage"] : [],
      reason: index ? "Needs-triage label" : "No labels", comments: index,
    }))},
  });
  data.repositories = [
    repo("microsoft.ad", "Microsoft / Windows", 7, 2, [12, 11]),
    repo("ansible.windows", "Microsoft / Windows", 10, 3, [5]),
    repo("vmware.vmware", "VMware", 4, 1, []),
  ];
  return data;
}

test("Needs triage reports team totals and groups matching issues by repository", async () => {
  const app = await dashboard(triageSnapshot());
  assert.equal(app.element("issue-count").textContent, "3");
  assert.equal(app.element("stat-triage").textContent, "3");
  app.element("issues-tab").listeners.get("click")();
  assert.equal(app.element("issues-overview").hidden, false);
  assert.equal(app.element("team-overview").hidden, true);
  assert.equal(app.element("page-title").textContent, "Issue triage");
  assert.equal(app.element("stat-open-issues").textContent, "21");
  assert.equal(app.element("stat-open-prs").textContent, "6");
  assert.equal(app.element("stat-issues-triage").textContent, "3");
  assert.equal(app.element("stat-alert-repos").textContent, 2);
  const markup = app.element("issue-list").innerHTML;
  assert.equal((markup.match(/class="issue-repo-group"/g) || []).length, 2);
  assert.equal((markup.match(/class="issue-row"/g) || []).length, 3);
  assert.doesNotMatch(markup, /vmware\.vmware/);
  assert.ok(markup.indexOf("ansible.windows") < markup.indexOf("microsoft.ad"));
  assert.ok(markup.indexOf("Triage microsoft.ad 12") < markup.indexOf("Triage microsoft.ad 11"));
  assert.match(markup, /No labels/);
  assert.match(markup, /Needs-triage label/);
  assert.equal(app.element("shown-count").textContent, "3 issues need triage across 2 repositories · opened in the past 30 days");
  app.element("repositories-tab").listeners.get("click")();
  assert.equal(app.element("issues-overview").hidden, true);
  assert.equal(app.element("team-overview").hidden, false);
  assert.match(app.element("repo-list").innerHTML, /data-repo="ansible-collections\/microsoft.ad"[^>]*>2</);
});

test("repository triage counts and the summary shortcut open the triage view", async () => {
  const app = await dashboard(triageSnapshot());
  app.element("repo-list").listeners.get("click")({target: {closest: () => ({dataset: {repo: "ansible-collections/microsoft.ad"}})}, preventDefault() {}});
  assert.equal(vm.runInContext("view.mode", app.context), "issues");
  assert.equal(app.element("search").value, "ansible-collections/microsoft.ad");
  assert.equal((app.element("issue-list").innerHTML.match(/class="issue-repo-group"/g) || []).length, 1);
  app.element("domain").value = "VMware";
  app.element("triage-summary").listeners.get("click")();
  assert.equal(app.element("search").value, "");
  assert.equal(app.element("domain").value, "");
  assert.equal((app.element("issue-list").innerHTML.match(/class="issue-row"/g) || []).length, 3);
});

test("triage view explains empty, filtered, and unavailable results", async () => {
  const data = triageSnapshot();
  data.repositories = data.repositories.map(repo => ({...repo, issue_activity: {days: 30, needs_triage_count: 0, needs_triage: []}}));
  let app = await dashboard(data);
  vm.runInContext('setView("issues")', app.context);
  assert.match(app.element("issue-list").innerHTML, /No issues need triage/);
  app = await dashboard(triageSnapshot());
  app.element("search").value = "no such issue";
  vm.runInContext('setView("issues")', app.context);
  assert.match(app.element("issue-list").innerHTML, /No matching issues need triage/);
  const older = triageSnapshot();
  older.repositories = older.repositories.map(repo => ({...repo, issue_activity: {new_count: 1, untriaged_count: 1, recent: []}}));
  app = await dashboard(older);
  vm.runInContext('setView("issues")', app.context);
  assert.equal(app.element("stat-issues-triage").textContent, "—");
  assert.match(app.element("issue-list").innerHTML, /Issue triage data is not available yet/);
});

test("triage issue markup escapes titles, labels, and contributor names", async () => {
  const data = triageSnapshot();
  const target = data.repositories[1];
  target.issue_activity.needs_triage[0] = {...target.issue_activity.needs_triage[0], title: "<img src=x>", labels: ["<script>"]};
  target.main_contributors = {status: "assigned", people: [{login: "p3ck", name: "<b>Bill</b>", role: "leader", url: "https://github.com/p3ck"}]};
  const app = await dashboard(data);
  vm.runInContext('setView("issues")', app.context);
  const markup = app.element("issue-list").innerHTML;
  assert.doesNotMatch(markup, /<img src=x>|<script>|<b>Bill/);
  assert.match(markup, /&lt;img src=x&gt;/);
  assert.match(markup, /Leader: &lt;b&gt;Bill/);
});

function healthSnapshot() {
  const data = snapshot();
  data.groups = ["Cloud", "Windows"];
  const days = value => new Date(Date.now() - value * 86400000).toISOString();
  const run = (name, age, conclusion) => ({date: days(age), conclusion, workflow: "Integration",
    url: `https://github.com/example/${name}/actions/runs/1`});
  const github = (name, age, conclusion) => ({configured: true, modes: ["integration"], provider: "github_actions",
    workflows: [".github/workflows/integration.yml"], last_run: conclusion ? run(name, age, conclusion) : null,
    ...(conclusion ? {} : {no_runs: true})});
  const base = (name, group, extra = {}) => ({
    name, full_name: `example/${name}`, url: `https://github.com/example/${name}`, group,
    display_name: name, description: `${name} collection`, open_issues: 3, open_prs: 1,
    compatibility: {supported: ">=2.16.0", supported_source: `https://github.com/example/${name}/blob/abc123/meta/runtime.yml`},
    release: {tag: "1.0.0", url: `https://github.com/example/${name}/releases/tag/v1.0.0`, published_at: days(20)},
    issue_activity: {days: 30, needs_triage_count: 0, needs_triage: []},
    compliance: {state: "compliant", integration_modes: ["integration"], checks: []},
    ...extra,
  });
  data.repositories = [
    base("healthy", "Cloud", {integration: github("healthy", 3, "success")}),
    base("azure-ci", "Windows", {integration: {configured: true, modes: ["windows-integration"], provider: "azure_pipelines", workflows: [], last_run: null}}),
    base("no-integration", "Cloud", {integration: {configured: false, modes: [], provider: null, workflows: [], last_run: null}}),
    base("triage", "Cloud", {issue_activity: {days: 30, needs_triage_count: 2, needs_triage: [{
      number: 11, title: "Triage issue", url: "https://github.com/example/triage/issues/11",
      created_at: days(2), labels: [], reason: "No labels", comments: 0,
    }]}}),
    base("gap", "Windows", {compliance: {state: "non_compliant", integration_modes: ["integration"], checks: []}}),
    base("broken-ci", "Windows", {integration: github("broken-ci", 5, "failure")}),
    base("stale-ci", "Cloud", {integration: github("stale-ci", 120, "success")}),
    base("never-ci", "Cloud", {integration: github("never-ci", null, null)}),
    base("broken-data", "Windows", {errors: ["Integration runs: GitHub API request failed"],
      integration: {configured: true, modes: ["integration"], provider: null, workflows: [], last_run: null}}),
  ];
  return data;
}

test("health view opens by default and lists only repositories that need attention", async () => {
  const app = await dashboard(healthSnapshot());
  assert.equal(app.element("health-list").hidden, false);
  assert.equal(app.element("repo-list").hidden, true);
  assert.equal(app.element("health-overview").hidden, false);
  assert.equal(app.element("team-overview").hidden, true);
  assert.equal(app.element("page-title").textContent, "Health");
  assert.equal(app.element("layout-toggle").hidden, true);
  assert.equal(app.element("sort-control").hidden, true);
  assert.equal(app.element("health-attention").textContent, 6);
  assert.equal(app.element("health-count").textContent, 6);
  assert.equal(app.element("health-triage").textContent, "2");
  assert.equal(app.element("health-noncompliant").textContent, 1);
  assert.equal(app.element("health-integration").textContent, 3);
  assert.match(app.element("shown-count").textContent, /^6 of 9 repositories need attention$/);
  const markup = app.element("health-list").innerHTML;
  assert.doesNotMatch(markup, /example\/healthy|example\/azure-ci|example\/no-integration/);
  assert.match(markup, /2 issues need triage/);
  assert.match(markup, /Non-compliant/);
  assert.match(markup, /Integration tests failed 5d ago/);
  assert.match(markup, /Integration tests stale · last passed/);
  assert.match(markup, /Integration tests never ran on the default branch/);
  assert.match(markup, /1 collection error/);
  const names = [...markup.matchAll(/example\/([\w-]+)/g)].map(match => match[1]);
  assert.deepEqual([...new Set(names)], ["broken-ci", "broken-data", "gap", "never-ci", "stale-ci", "triage"]);
});

test("health signals deep link into the matching view and clear on the way", async () => {
  const app = await dashboard(healthSnapshot());
  app.element("health-list").listeners.get("click")({target: {closest: selector => selector === "[data-repo]" ? {dataset: {repo: "example/triage"}} : null}, preventDefault() {}});
  assert.equal(vm.runInContext("view.mode", app.context), "issues");
  assert.equal(app.element("search").value, "example/triage");
  assert.match(app.element("issue-list").innerHTML, /example\/triage/);
  vm.runInContext('setView("health")', app.context);
  app.element("health-list").listeners.get("click")({target: {closest: selector => selector === "[data-compliance-repo]" ? {dataset: {complianceRepo: "example/gap"}} : null}, preventDefault() {}});
  assert.equal(vm.runInContext("view.mode", app.context), "compliance");
  assert.equal(app.element("search").value, "example/gap");
  app.element("health-triage-summary").listeners.get("click")();
  assert.equal(vm.runInContext("view.mode", app.context), "issues");
  assert.equal(app.element("search").value, "");
  vm.runInContext('setView("health")', app.context);
  app.element("health-compliance-summary").listeners.get("click")();
  assert.equal(vm.runInContext("view.mode", app.context), "compliance");
  assert.equal(app.element("compliance-status").value, "non_compliant");
  assert.match(app.element("compliance-list").innerHTML, /example\/gap/);
});

test("health view explains empty, filtered, and unavailable results", async () => {
  const data = healthSnapshot();
  data.repositories = data.repositories.map(repo => ({
    ...repo, issue_activity: {days: 30, needs_triage_count: 0, needs_triage: []},
    compliance: {state: "compliant", checks: []}, integration: null, errors: [],
  }));
  let app = await dashboard(data);
  assert.match(app.element("health-list").innerHTML, /All repositories look healthy/);
  app = await dashboard(healthSnapshot());
  app.element("domain").value = "Windows";
  vm.runInContext('render()', app.context);
  assert.equal([...app.element("health-list").innerHTML.matchAll(/class="health-row"/g)].length, 3);
  app.element("search").value = "healthy";
  vm.runInContext('render()', app.context);
  assert.match(app.element("health-list").innerHTML, /No matching repositories need attention/);
  const older = healthSnapshot();
  older.repositories = older.repositories.map(repo => ({...repo, compliance: null, integration: null, issue_activity: null, errors: []}));
  app = await dashboard(older);
  assert.match(app.element("health-list").innerHTML, /Health signals are not available yet/);
  assert.match(app.element("shown-count").textContent, /integration history is unavailable/);
});

test("repository rows show release dates, declared Core, and integration history", async () => {
  const app = await dashboard(healthSnapshot());
  vm.runInContext('setView("repositories")', app.context);
  const markup = app.element("repo-list").innerHTML;
  assert.match(markup, /<span>Last<br>release<\/span>/);
  assert.match(markup, /<span>Min<br>Core<\/span>/);
  assert.match(markup, /<span>Integration<br>tests<\/span>/);
  assert.match(markup, /class="min-core-link"[^>]*>&gt;=2\.16\.0</);
  assert.match(markup, /meta\/runtime\.yml/);
  assert.match(markup, /20d ago/);
  assert.match(markup, /integration-passed[^>]*>Passed 3d ago/);
  assert.match(markup, /integration-failed[^>]*>Failed 5d ago/);
  assert.match(markup, /integration-stale[^>]*>Passed/);
  assert.match(markup, /Unknown · Azure Pipelines/);
  assert.match(markup, /Never run/);
  assert.match(markup, /Not configured/);
  assert.match(markup, /class="min-core-cell"/);
  assert.match(markup, /class="integration-cell"/);
  assert.doesNotMatch(markup, /class="actions-cell"|class="core-cell"|CI tested|workflow-item|Needs attention/);
  assert.equal(app.element("shown-count").textContent, "Showing 9 of 9 repositories");
  assert.equal(app.element("stat-integration").textContent, 3);
  assert.equal(app.element("team-overview").hidden, false);
});

test("repository details reduce to Core and Activity tabs without per-commit Actions", async () => {
  const app = await dashboard(healthSnapshot());
  vm.runInContext('setView("repositories")', app.context);
  const sections = [{outerHTML: "<section><h3>Core and tests</h3></section>"},
    {outerHTML: "<section><h3>Recent activity</h3></section>"},
    {outerHTML: '<ul class="detail-errors"></ul>'}];
  const article = {querySelector: selector => selector === ".detail-body" ? {children: sections}
    : selector === ".repo-name" ? {textContent: "repo", getAttribute: () => "https://github.com/example/repo"}
    : selector === ".repo-owner" ? {textContent: "example"} : null};
  const summary = {closest: () => article};
  app.context.summary = summary;
  const sheet = vm.runInContext("detailsSheet(summary, 'floating')", app.context);
  assert.match(sheet, /Core & tests/);
  assert.match(sheet, /Activity/);
  assert.equal((sheet.match(/role="tabpanel"/g) || []).length, 2);
  assert.doesNotMatch(sheet, /Actions/);
  assert.match(sheet, /detail-errors/);
});

test("the dashboard no longer ships per-commit Actions status markup", () => {
  const html = fs.readFileSync(path.join(__dirname, "../site/index.html"), "utf8");
  const js = fs.readFileSync(path.join(__dirname, "../site/app.js"), "utf8");
  for (const source of [html, js]) {
    assert.doesNotMatch(source, /id="status"|byId\("status"\)|data-action-state|status-guide|summarize_ci|class="actions-cell"|class="core-cell"|workflow-item/);
  }
  assert.doesNotMatch(html, /Attention first|Actions status/);
  assert.doesNotMatch(js, /compatibility\.tested/);
});

test("compliance has its own grouped view, summary counts, and status filter", async () => {
  const data = snapshot();
  data.groups = ["VMware"];
  data.repositories = ["compliant", "non_compliant", "unknown"].map((state, index) => ({
    name: "repo" + index, full_name: "example/repo" + index, url: "https://github.com/example/repo" + index,
    group: "VMware", compliance: {state, checks: [{id: "certification", title: "Certification", status: state === "compliant" ? "pass" : state === "unknown" ? "unknown" : "fail"}], required_core_versions: ["2.22"]},
  }));
  const app = await dashboard(data, {storedLayout: "tiles"});
  app.element("compliance-tab").listeners.get("click")();
  assert.equal(app.element("compliance-list").hidden, false);
  assert.equal(app.element("repo-list").hidden, true);
  assert.equal(app.element("layout-toggle").hidden, false);
  assert.equal(app.context.document.documentElement.dataset.layout, "tiles");
  assert.equal(app.element("compliance-passed").textContent, 1);
  assert.equal(app.element("compliance-failed").textContent, 1);
  assert.equal(app.element("compliance-unknown").textContent, 1);
  assert.match(app.element("compliance-list").innerHTML, /VMware compliance/);
  assert.equal((app.element("compliance-list").innerHTML.match(/data-compliance-report=/g) || []).length, 3);
  app.element("compliance-status").value = "non_compliant";
  app.element("compliance-status").listeners.get("change")();
  assert.equal((app.element("compliance-list").innerHTML.match(/data-compliance-report=/g) || []).length, 1);
  assert.match(app.element("compliance-list").innerHTML, /example\/repo1/);
  app.element("repositories-tab").listeners.get("click")();
  assert.equal(app.context.document.documentElement.dataset.layout, "tiles");
  assert.equal(app.element("compliance-list").hidden, true);
});

test("Compliance and Repositories share layout changes while preserving filters and reports", async () => {
  const app = await dashboard(contributorSnapshot(), {storedPerson:'p3ck'});
  app.element('for-me').listeners.get('click')();
  vm.runInContext('setView("compliance")', app.context);
  app.element('compliance-status').value = 'non_compliant';
  app.element('compliance-status').listeners.get('change')();
  const markup = app.element('compliance-list').innerHTML;
  app.clickLayout();
  assert.equal(app.context.document.documentElement.dataset.layout, 'tiles');
  assert.equal(app.storage.get('eco-layout'), 'tiles');
  assert.equal(app.element('layout-toggle').attributes.get('aria-pressed'), 'true');
  assert.equal(app.element('compliance-list').innerHTML, markup);
  assert.match(markup, /repo-grid compliance-grid/);
  assert.match(markup, /data-compliance-report=/);
  assert.equal(app.element('contributor').value, 'p3ck');
  assert.equal(app.element('compliance-status').value, 'non_compliant');
  vm.runInContext('setView("repositories")', app.context);
  assert.equal(app.context.document.documentElement.dataset.layout, 'tiles');
  assert.equal(app.element('layout-toggle').hidden, false);
  app.clickLayout();
  vm.runInContext('setView("compliance")', app.context);
  assert.equal(app.context.document.documentElement.dataset.layout, 'list');
  assert.equal(app.element('layout-toggle').attributes.get('aria-pressed'), 'false');
  app.clickLayout();
  vm.runInContext('setView("issues")', app.context);
  assert.equal(app.context.document.documentElement.dataset.layout, 'list');
  assert.equal(app.element('layout-toggle').hidden, true);
  vm.runInContext('setView("compliance")', app.context);
  assert.equal(app.context.document.documentElement.dataset.layout, 'tiles');
  assert.equal(app.element('layout-toggle').hidden, false);
  assert.equal(app.element('details-display').hidden, true);
});

test("older snapshots show unverified compliance instead of green or missing checks", async () => {
  const data = snapshot();
  data.repositories = [{name: "legacy", full_name: "example/legacy", url: "https://github.com/example/legacy"}];
  const app = await dashboard(data);
  app.element("compliance-tab").listeners.get("click")();
  assert.equal(app.element("compliance-unknown").textContent, 1);
  assert.equal(app.element("compliance-passed").textContent, 0);
  assert.match(app.element("compliance-list").innerHTML, /Not verified/);
  assert.match(app.element("compliance-list").innerHTML, /Collect a new snapshot/);
});

function tierRepo(tier, state, checks) {
  const labels = {1: "Tier 1 · Python collection", 2: "Tier 2 · Validated content", 3: "Tier 3 · Owned by another team"};
  return {name: "repo" + tier, full_name: "example/repo" + tier, url: "https://github.com/example/repo" + tier, group: "Cloud",
    compliance: {state, tier, tier_label: labels[tier], checks}};
}
function tierSnapshot() {
  const data = snapshot();
  data.groups = ["Cloud"];
  data.repositories = [
    tierRepo(1, "non_compliant", [{title: "Collection certification", standard: "S1", level: "required", status: "fail", observed: "Missing"}]),
    tierRepo(2, "compliant", [{title: "Collection certification", standard: "S1", level: "required", status: "pass", observed: "Shared"}, {title: "Unit tests", standard: "S1", level: "not_applicable", status: "not_applicable", observed: "Exempt"}]),
    tierRepo(3, "compliant", [
      {title: "Collection certification", standard: "S1", level: "required", status: "pass", observed: "Partner certification checker"},
      {title: "Changelog fragment check", standard: "S1", level: "recommended", status: "pass", observed: "Shared"},
      {title: "Documentation lint", standard: "S1", level: "recommended", status: "recommended", observed: "Recommended for tier 3; not required.", remediation: "Recommended: call docs-lint.yml", remediation_plan: {file: ".github/workflows/docs-lint.yml", steps: ["Add the shared docs-lint caller"]}},
      {title: "Unit-test Ansible Core versions", standard: "S1", level: "not_applicable", status: "not_applicable", observed: "Not required in tier 3"},
      {title: "Integration tests", standard: "S2", level: "required", status: "pass", observed: "Configured"},
    ]),
  ];
  return data;
}

test("tier filter combines with compliance filters and searches tier labels", async () => {
  const app = await dashboard(tierSnapshot());
  assert.equal(app.element("tier-control").hidden, true);
  app.element("compliance-tab").listeners.get("click")();
  assert.equal(app.element("tier-control").hidden, false);
  const shown = () => [...app.element("compliance-list").innerHTML.matchAll(/data-compliance-report="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(shown(), ["example/repo1", "example/repo2", "example/repo3"]);
  app.element("tier").value = "3";
  app.element("tier").listeners.get("change")();
  assert.deepEqual(shown(), ["example/repo3"]);
  app.element("compliance-status").value = "non_compliant";
  app.element("compliance-status").listeners.get("change")();
  assert.deepEqual(shown(), []);
  assert.match(app.element("compliance-list").innerHTML, /tier/);
  app.element("tier").value = "";
  app.element("compliance-status").value = "all";
  app.element("search").value = "validated content";
  app.element("search").listeners.get("input")();
  assert.deepEqual(shown(), ["example/repo2"]);
  app.element("repositories-tab").listeners.get("click")();
  assert.equal(app.element("tier-control").hidden, true);
});

test("recommended checks are labelled, excluded from required counts and copied as improvements", async () => {
  const data = tierSnapshot(), app = await dashboard(data);
  app.context.reportRepo = data.repositories[2];
  const row = vm.runInContext("complianceRow(reportRepo)", app.context);
  assert.match(row, /Tier 3 · Owned by another team/);
  assert.match(row, /2 of 2/);
  assert.match(row, /<span class="cell-note">1 exempt<\/span><span class="cell-note">1 recommended<\/span>/);
  assert.match(row, /All required standards met/);
  assert.match(vm.runInContext('complianceBadge("recommended", true)', app.context), /badge recommended.*Recommended/);
  const markdown = vm.runInContext("complianceReportMarkdown(reportRepo)", app.context);
  assert.match(markdown, /^Tier 3 · Owned by another team$/m);
  assert.match(markdown, /\| Documentation lint \| Recommended for tier 3; not required\. \| Recommended \|/);
  assert.match(markdown, /## Recommended improvements\n\n### Documentation lint\n\nFile: \.github\/workflows\/docs-lint\.yml/);
  assert.doesNotMatch(markdown, /How to fix failed checks/);
  const csv = vm.runInContext('teamComplianceReport(view.snapshot, "csv").content', app.context);
  assert.match(csv, /"example\/repo3","Cloud","Tier 3","Compliant"/);
  assert.match(csv, /"Recommended"/);
});

test("compliance report shows the tier and tags each requirement with its standard", async () => {
  const data = tierSnapshot(), app = await dashboard(data);
  const dialog = app.element("compliance-dialog");
  dialog.querySelector = () => ({focus() {}});
  dialog.showModal = () => {};
  app.context.reportRepo = data.repositories[2];
  vm.runInContext("openComplianceReport(reportRepo, null)", app.context);
  assert.match(dialog.innerHTML, /Compliance report · Tier 3 · Owned by another team/);
  assert.match(dialog.innerHTML, /Integration tests <span class="compliance-standard" title="Team standard S2">S2<\/span>/);
  assert.match(dialog.innerHTML, /badge recommended/);
  app.context.reportRepo = {...detailedReportRepo(), compliance: {...detailedReportRepo().compliance, tier: undefined, tier_label: undefined}};
  vm.runInContext("openComplianceReport(reportRepo, null)", app.context);
  assert.match(dialog.innerHTML, /Compliance report · PowerShell collection/);
});

test("compliance row escapes repository metadata and includes explicit badge text", async () => {
  const app = await dashboard(snapshot());
  app.context.reportRepo = {name: '<script>alert(1)</script>', full_name: 'example/repo', url: 'https://github.com/example/repo', compliance: {state: 'non_compliant', checks: [{id: 'certification', title: '<img src=x>', status: 'fail'}]}};
  const markup = vm.runInContext('complianceRow(reportRepo)', app.context);
  assert.doesNotMatch(markup, /<script>|<img src=x>/);
  assert.match(markup, /Non-compliant/);
  assert.match(markup, /&lt;img src=x&gt;/);
});

test("compliance explains mixed providers, enablement, and linked Azure invocation evidence safely", async () => {
  const app = await dashboard(snapshot());
  app.context.providerReport = {providers: [
    {name: "GitHub Actions", notes: ["disabled_inactivity <script>"], sources: []},
    {name: "Azure Pipelines", notes: [], sources: []},
  ]};
  const providers = vm.runInContext('complianceProviders(providerReport)', app.context);
  assert.match(providers, /GitHub Actions \+ Azure Pipelines/);
  assert.match(providers, /disabled_inactivity &lt;script&gt;/);
  app.context.check = {sources: [{provider: "azure_pipelines", url: "https://github.com/example/repo/blob/head/windows.sh", label: "Resolved command", chain: [
    {url: "https://github.com/example/repo/blob/head/azure-pipelines.yml", label: "azure-pipelines.yml"},
    {url: "https://github.com/example/repo/blob/head/windows.sh", label: "windows.sh<script>"},
  ]}]};
  const sources = vm.runInContext('complianceEvidence(check)', app.context);
  assert.match(sources, /Azure invocation chain/);
  assert.match(sources, /Azure source 1/);
  assert.match(sources, /windows.sh&lt;script&gt;/);
  assert.doesNotMatch(sources, /<script>/);
});

test("centralized workflow chains retain a GitHub label and escape shared-workflow text", async () => {
  const app = await dashboard(snapshot());
  app.context.check = {sources: [{provider: "github_actions", url: "https://github.com/example/repo/blob/head/ci.yml", label: "Centralized certification", chain_label: "Reusable workflow chain", chain: [
    {url: "https://github.com/example/repo/blob/head/ci.yml", label: "Caller"},
    {url: "https://github.com/eco-ansible-content/collections-standards/blob/pin/.github/workflows/certification.yml", label: "certification.yml@pin<script>"},
  ]}]};
  const sources = vm.runInContext('complianceEvidence(check)', app.context);
  assert.match(sources, /Reusable workflow chain/);
  assert.match(sources, /GitHub source 1/);
  assert.match(sources, /certification.yml@pin&lt;script&gt;/);
  assert.doesNotMatch(sources, /Azure invocation chain|<script>/);
});

test("requirement descriptions work with descriptive and older snapshot identifiers", async () => {
  const app = await dashboard(snapshot());
  for (const id of ['certification', 'older-identifier']) {
    app.context.check = {id, title: 'Collection certification'};
    assert.match(vm.runInContext('complianceRequirement(check)', app.context), /collections-standards\/\.github\/workflows\/certification.yml/);
  }
  app.context.check = {id: 'unit_core_versions', title: 'Unit-test Ansible Core versions', basis: 'centralized_workflow'};
  const requirement = vm.runInContext('complianceRequirement(check)', app.context);
  assert.match(requirement, /maintained by the shared units workflow/);
  assert.doesNotMatch(requirement, /must cover/);
});

test("Azure requirements and copied fixes retain their provider-specific versions and commands", async () => {
  const app = await dashboard(snapshot());
  app.context.check = {
    title: "Unit-test Ansible Core versions", status: "fail", evaluation_provider: "azure_pipelines",
    requirement: "Azure: run unit tests for every required Core series.",
    observed: "Azure Pipelines. Required: stable-2.18, stable-2.20. Detected: stable-2.18. Missing: stable-2.20.",
    remediation_plan: {file: "ci/tests.yml", steps: ["Add stable-2.20 to the Azure unit-test matrix."], references: []},
  };
  assert.match(vm.runInContext('complianceRequirement(check)', app.context), /^Azure:/);
  assert.doesNotMatch(vm.runInContext('complianceRequirement(check)', app.context), /collections-standards/);
  app.context.repo = {full_name: "example/azure", compliance: {checks: [app.context.check]}};
  const copied = vm.runInContext('complianceReportMarkdown(repo)', app.context);
  assert.match(copied, /Missing: stable-2.20/);
  assert.match(copied, /ci\/tests.yml/);
  assert.match(copied, /Azure unit-test matrix/);
  assert.doesNotMatch(copied, /collections-standards|jobs\.<job>\.uses/);
  app.context.check.status = "not_applicable";
  assert.match(vm.runInContext('complianceRequirement(check)', app.context), /does not apply/);
});

function contributorSnapshot() {
  const data = snapshot();
  const person = (login, name, role = "leader") => ({login, name, role, url: `https://github.com/${login}`});
  data.repositories = [
    {name: "alpha", people: [person("p3ck", "Bill Peck"), person("Yaish25491", "Hen Yaish", "backup")]},
    {name: "beta", people: [person("ronger4", "Ron Gershburg"), person("p3ck", "Bill Peck", "backup")]},
    {name: "unassigned", people: []},
  ].map((entry, index) => ({...detailedReportRepo(), name: entry.name, full_name: `example/${entry.name}`, url: `https://github.com/example/${entry.name}`,
    group: index ? "Cloud" : "Windows", description: "Collection description",
    main_contributors: {status: entry.people.length ? "assigned" : "unassigned", people: entry.people},
    issue_activity: {days: 30, needs_triage_count: 1, needs_triage: [{number: index + 1, title: `Issue for ${entry.name}`, url: `https://github.com/example/${entry.name}/issues/1`, labels: [], created_at: '2026-12-01T08:00:00Z', comments: 0, reason: 'No labels'}]},
  }));
  return data;
}

function chooseMyName(app, login) {
  app.element('remembered-name').value = login;
  app.element('for-me-picker').listeners.get('submit')({preventDefault() {}});
}

test("For me asks for a name once then toggles leader and backup assignments in both views", async () => {
  const app = await dashboard(contributorSnapshot());
  assert.equal(app.element('for-me').attributes.get('aria-pressed'), 'false');
  assert.equal(app.element('for-me-picker').hidden, true);
  app.element('for-me').listeners.get('click')();
  assert.equal(app.element('for-me-picker').hidden, false);
  assert.equal(app.element('remembered-name').focused, true);
  assert.equal(app.element('for-me').attributes.get('aria-expanded'), 'true');
  chooseMyName(app, 'p3ck');
  assert.equal(app.storage.get('eco-person'), 'p3ck');
  assert.equal(app.element('for-me').textContent, 'My Repos');
  assert.match(app.element('for-me').attributes.get('title'), /Bill Peck/);
  assert.equal(app.element('for-me').attributes.get('aria-pressed'), 'true');
  vm.runInContext('setView("repositories")', app.context);
  assert.equal(app.element('shown-count').textContent, 'Showing 2 of 3 repositories');
  assert.equal(app.element('for-me-picker').hidden, true);
  vm.runInContext('setView("compliance")', app.context);
  assert.equal(app.element('contributor').value, 'p3ck');
  assert.equal(app.element('for-me-controls').hidden, false);
  assert.doesNotMatch(app.element('compliance-list').innerHTML, /example\/unassigned/);
  app.element('for-me').listeners.get('click')();
  assert.equal(app.element('contributor').value, '');
  assert.equal(app.element('for-me').attributes.get('aria-pressed'), 'false');
  assert.equal(app.element('for-me').textContent, 'All Repos');
  assert.match(app.element('for-me').attributes.get('title'), /Bill Peck/);
  assert.equal(app.element('shown-count').textContent, 'Showing 3 of 3 repositories');
  app.element('for-me').listeners.get('click')();
  assert.equal(app.element('contributor').value, 'p3ck');
  assert.equal(app.element('for-me-picker').hidden, true);
});

test("a remembered identity survives a page load without automatically filtering the new visit", async () => {
  const app = await dashboard(contributorSnapshot(), {storedPerson: 'Yaish25491'});
  assert.equal(app.element('for-me').textContent, 'All Repos');
  assert.equal(app.element('contributor').value, '');
  assert.equal(app.element('for-me').attributes.get('aria-pressed'), 'false');
  vm.runInContext('setView("repositories")', app.context);
  app.element('for-me').listeners.get('click')();
  assert.equal(app.element('contributor').value, 'yaish25491');
  assert.equal(app.element('shown-count').textContent, 'Showing 1 of 3 repositories');
  await app.reload();
  assert.equal(app.element('for-me').attributes.get('aria-pressed'), 'true');
});

test("For me preserves other filters and manual contributor selection controls the pressed state", async () => {
  const data = contributorSnapshot();
  data.repositories[0].compliance.state = 'compliant';
  const app = await dashboard(data, {storedPerson:'p3ck'});
  app.element('domain').value = 'Cloud';
  app.element('search').value = 'beta';
  app.element('compliance-status').value = 'non_compliant';
  vm.runInContext('setView("compliance")', app.context);
  app.element('for-me').listeners.get('click')();
  assert.equal(app.element('shown-count').textContent, 'Showing 1 of 3 repositories');
  assert.equal(app.element('domain').value, 'Cloud');
  assert.equal(app.element('search').value, 'beta');
  assert.equal(app.element('compliance-status').value, 'non_compliant');
  app.element('contributor').value = 'ronger4';
  app.element('contributor').listeners.get('change')();
  assert.equal(app.element('for-me').attributes.get('aria-pressed'), 'false');
  app.element('contributor').value = 'p3ck';
  app.element('contributor').listeners.get('change')();
  assert.equal(app.element('for-me').attributes.get('aria-pressed'), 'true');
});

test("changing or cancelling a remembered name does not leave stale contributor filters", async () => {
  const app = await dashboard(contributorSnapshot(), {storedPerson:'p3ck'});
  vm.runInContext('setView("repositories")', app.context);
  app.element('for-me').listeners.get('click')();
  app.element('change-my-name').listeners.get('click')();
  app.element('remembered-name').value = 'ronger4';
  app.element('cancel-my-name').listeners.get('click')();
  assert.equal(app.storage.get('eco-person'), 'p3ck');
  assert.equal(app.element('contributor').value, 'p3ck');
  app.element('change-my-name').listeners.get('click')();
  chooseMyName(app, 'ronger4');
  assert.equal(app.storage.get('eco-person'), 'ronger4');
  assert.equal(app.element('for-me').textContent, 'My Repos');
  assert.equal(app.element('contributor').value, 'ronger4');
  assert.equal(app.element('shown-count').textContent, 'Showing 1 of 3 repositories');
  app.element('change-my-name').listeners.get('click')();
  app.element('for-me-picker').listeners.get('keydown')({key:'Escape',preventDefault() {}});
  assert.equal(app.element('for-me-picker').hidden, true);
  assert.equal(app.element('for-me').focused, true);
});

test("For me continues to work for this visit if browser storage is blocked", async () => {
  const app = await dashboard(contributorSnapshot(), {storageBlocked:true});
  app.element('for-me').listeners.get('click')();
  chooseMyName(app,'p3ck');
  assert.equal(app.element('for-me').attributes.get('aria-pressed'), 'true');
  assert.match(app.element('for-me-feedback').textContent, /for this visit only/);
  app.element('for-me').listeners.get('click')();
  assert.equal(app.element('contributor').value, '');
});

test("invalid or removed saved identities never become active personal filters", async () => {
  for (const storedPerson of ['<script>', '__unassigned__', 'removed-user']) {
    const app = await dashboard(contributorSnapshot(), {storedPerson});
    assert.equal(app.element('for-me').textContent, 'All Repos');
    assert.equal(app.element('for-me').attributes.get('aria-pressed'), 'false');
    app.element('for-me').listeners.get('click')();
    chooseMyName(app, 'not-in-the-team');
    assert.equal(app.element('contributor').value, '');
  }
  const app = await dashboard(snapshot(), {storedPerson:'p3ck'});
  assert.equal(app.element('for-me').disabled, true);
  assert.equal(app.storage.get('eco-person'), 'p3ck');
});

test("Needs triage keeps the contributor filter but hides the personal shortcut and closes its picker", async () => {
  const app = await dashboard(contributorSnapshot(), {storedPerson:'p3ck'});
  app.element('for-me').listeners.get('click')();
  app.element('change-my-name').listeners.get('click')();
  vm.runInContext('setView("issues")', app.context);
  assert.equal(app.element('for-me-controls').hidden, true);
  assert.equal(app.element('for-me-picker').hidden, true);
  assert.equal(app.element('contributor').value, 'p3ck');
  vm.runInContext('setView("compliance")', app.context);
  assert.equal(app.element('for-me-controls').hidden, false);
  assert.equal(app.element('for-me').attributes.get('aria-pressed'), 'true');
});

test("contributor filter includes leaders and backups across repositories compliance and issues", async () => {
  const app = await dashboard(contributorSnapshot());
  assert.equal(app.element('contributor').innerHTML.match(/>Bill Peck</g).length, 1);
  vm.runInContext('setView("repositories")', app.context);
  app.element('contributor').value = 'p3ck';
  app.element('contributor').listeners.get('change')();
  assert.match(app.element('repo-list').innerHTML, /example\/alpha|example\/beta/);
  assert.doesNotMatch(app.element('repo-list').innerHTML, /example\/unassigned/);
  assert.equal(app.element('shown-count').textContent, 'Showing 2 of 3 repositories');
  vm.runInContext('setView("compliance")', app.context);
  assert.equal(app.element('contributor').value, 'p3ck');
  assert.doesNotMatch(app.element('compliance-list').innerHTML, /example\/unassigned/);
  vm.runInContext('setView("issues")', app.context);
  assert.match(app.element('issue-list').innerHTML, /Issue for alpha/);
  assert.match(app.element('issue-list').innerHTML, /Issue for beta/);
  assert.doesNotMatch(app.element('issue-list').innerHTML, /Issue for unassigned/);
  app.element('domain').value = 'Windows';
  vm.runInContext('render()', app.context);
  assert.match(app.element('issue-list').innerHTML, /Issue for alpha/);
  assert.doesNotMatch(app.element('issue-list').innerHTML, /Issue for beta/);
});

test("free text search recognizes contributor names and logins in every view", async () => {
  const app = await dashboard(contributorSnapshot());
  for (const query of ['RON GERSHBURG', 'ronger4']) for (const mode of ['health', 'repositories', 'compliance', 'issues', 'owners']) {
    app.element('search').value = query;
    vm.runInContext(`setView("${mode}")`, app.context);
    const target = mode === 'repositories' ? 'repo-list' : mode === 'compliance' ? 'compliance-list' : mode === 'issues' ? 'issue-list' : mode === 'health' ? 'health-list' : 'owners-list';
    assert.match(app.element(target).innerHTML, /example\/beta/);
    assert.doesNotMatch(app.element(target).innerHTML, /example\/alpha/);
  }
});

test("owners view consolidates leaders and backups with per-person load", async () => {
  const app = await dashboard(contributorSnapshot());
  vm.runInContext('setView("owners")', app.context);
  assert.equal(app.element('owners-list').hidden, false);
  assert.equal(app.element('repo-list').hidden, true);
  assert.equal(app.element('owners-overview').hidden, false);
  assert.equal(app.element('team-overview').hidden, true);
  assert.equal(app.element('sort-control').hidden, true);
  assert.equal(app.element('layout-toggle').hidden, true);
  assert.equal(app.element('page-title').textContent, 'Owners');
  assert.equal(app.element('owners-count').textContent, '3');
  assert.equal(app.element('owners-total').textContent, 3);
  assert.equal(app.element('owners-people').textContent, '3');
  assert.equal(app.element('owners-covered').textContent, '2');
  assert.equal(app.element('shown-count').textContent, 'Showing 3 of 3 repositories');
  const markup = app.element('owners-list').innerHTML;
  assert.match(markup, /By owner/);
  assert.match(markup, /data-owner-login="p3ck"/);
  assert.match(markup, /Leads 1 · Backs up 1/);
  assert.match(markup, /Backs up 1/);
  assert.match(markup, /Ron Gershburg/);
  assert.match(markup, /Hen Yaish/);
  assert.match(markup, /example\/alpha/);
  assert.match(markup, /No owner assigned/);
  assert.match(markup, /Not assigned/);
  assert.match(markup, /Leader and backup assigned/);
  assert.doesNotMatch(markup, /Collect a new snapshot/);
});

test("owner cards toggle the contributor filter and stay in sync with it", async () => {
  const app = await dashboard(contributorSnapshot());
  vm.runInContext('setView("owners")', app.context);
  const replacement = {dataset: {ownerLogin: 'p3ck'}, focus() { this.focused = true; }};
  app.element('owners-list').querySelectorAll = () => [replacement];
  const click = login => app.element('owners-list').listeners.get('click')({target: {closest: selector => selector === '[data-owner-login]' ? {dataset: {ownerLogin: login}} : null}});
  click('p3ck');
  assert.equal(replacement.focused, true);
  assert.equal(app.element('contributor').value, 'p3ck');
  assert.equal(app.element('shown-count').textContent, 'Showing 2 of 3 repositories');
  assert.doesNotMatch(app.element('owners-list').innerHTML, /example\/unassigned/);
  assert.match(app.element('owners-list').innerHTML, /data-owner-login="p3ck" aria-pressed="true"/);
  click('p3ck');
  assert.equal(app.element('contributor').value, '');
  assert.equal(app.element('shown-count').textContent, 'Showing 3 of 3 repositories');
  assert.match(app.element('owners-list').innerHTML, /data-owner-login="p3ck" aria-pressed="false"/);
  app.element('domain').value = 'Windows';
  vm.runInContext('render()', app.context);
  assert.equal(app.element('shown-count').textContent, 'Showing 1 of 3 repositories');
  app.element('search').value = 'nothing matches';
  vm.runInContext('render()', app.context);
  assert.match(app.element('owners-list').innerHTML, /By owner/);
  assert.match(app.element('owners-list').innerHTML, /No matching repositories/);
});

test("owners downloads include every repository with explicit unassigned values", async () => {
  const data = contributorSnapshot();
  data.generated_at = '2026-11-29T08:00:00Z';
  const app = await dashboard(data);
  app.element('search').value = 'no matches';
  const report = vm.runInContext('teamOwnersReport(view.snapshot, "md")', app.context);
  assert.equal(report.filename, 'eco-ansible-owners-2026-11-29.md');
  assert.match(report.content, /# Ownership assignments/);
  assert.match(report.content, /3 repositories · Snapshot: 2026-11-29T08:00:00.000Z/);
  assert.match(report.content, /\| Repository \| Domain \| Leader \| Backup \|/);
  assert.match(report.content, /\| example\/alpha \| Windows \| Bill Peck \(@p3ck\) \| Hen Yaish \(@Yaish25491\) \|/);
  assert.match(report.content, /\| example\/unassigned \| Cloud \| Not assigned \| Not assigned \|/);
  const csv = vm.runInContext('teamOwnersReport(view.snapshot, "csv")', app.context);
  assert.ok(csv.content.startsWith('\uFEFF"Repository","Domain","Leader","Backup"\r\n'));
  assert.ok(csv.content.includes('"example/beta","Cloud","Ron Gershburg (@ronger4)","Bill Peck (@p3ck)"'));
  assert.equal(csv.filename, 'eco-ansible-owners-2026-11-29.csv');
});

test("owner rows escape repository and contributor metadata", async () => {
  const app = await dashboard(snapshot());
  app.context.ownerRepo = {name: '<script>alert(1)</script>', full_name: 'example/<b>repo</b>', url: 'https://github.com/example/repo', group: 'Cloud',
    main_contributors: {status: 'assigned', people: [{login: 'evil<', name: 'Bad <img src=x>', role: 'leader', url: 'https://github.com/evil'}]}};
  const markup = vm.runInContext('ownerRow(ownerRepo)', app.context);
  assert.doesNotMatch(markup, /<script>|<img src=x>|evil<|<b>repo<\/b>/);
  assert.match(markup, /&lt;script&gt;/);
  assert.match(markup, /Bad &lt;img src=x&gt;/);
  assert.match(markup, /@evil&lt;/);
  assert.match(markup, /No backup assigned/);
  app.context.ownerRepo.main_contributors = {status: 'unavailable', people: []};
  assert.match(vm.runInContext('ownerRow(ownerRepo)', app.context), /Not in this snapshot/);
  assert.match(vm.runInContext('ownerRow(ownerRepo)', app.context), /Unavailable/);
  assert.doesNotMatch(vm.runInContext('ownerRow(ownerRepo)', app.context), /Not assigned/);
  assert.equal(vm.runInContext('ownerReportName(ownerRepo, "leader")', app.context), 'Unavailable');
});

test("owners view explains missing assignments without an empty roster", async () => {
  const data = snapshot();
  data.repositories = [{name: 'legacy', full_name: 'example/legacy', url: 'https://github.com/example/legacy'}];
  const app = await dashboard(data);
  vm.runInContext('setView("owners")', app.context);
  assert.equal(app.element('owners-count').textContent, '—');
  assert.equal(app.element('owners-covered').textContent, '—');
  assert.match(app.element('owners-list').innerHTML, /Owner assignments are not available yet/);
  assert.equal(app.element('download-owners-markdown').disabled, false);
  const report = vm.runInContext('teamOwnersReport(view.snapshot, "md")', app.context);
  assert.match(report.content, /\| example\/legacy \| Ungrouped \| Unavailable \| Unavailable \|/);
});

test("owners summaries distinguish partially unavailable assignments", async () => {
  const data = contributorSnapshot();
  data.repositories[2].main_contributors = {status: 'unavailable', people: []};
  const app = await dashboard(data);
  vm.runInContext('setView("owners")', app.context);
  assert.equal(app.element('owners-count').textContent, '3+');
  assert.equal(app.element('owners-covered').textContent, '2+');
  assert.match(app.element('owners-list').innerHTML, /Not in this snapshot/);
});

test("contributor reload preserves selections and drops identities absent from the new snapshot", async () => {
  const data = contributorSnapshot(), app = await dashboard(data);
  app.element('contributor').value = 'p3ck';
  await app.reload();
  assert.equal(app.element('contributor').value, 'p3ck');
  app.state.next = async () => snapshot();
  await app.reload();
  assert.equal(app.element('contributor').value, '');
  assert.equal(app.element('contributor').innerHTML, '<option value="">All contributors</option>');
});

test("unassigned contributors stay distinct from unavailable older snapshots", async () => {
  const app = await dashboard(contributorSnapshot());
  vm.runInContext('setView("repositories")', app.context);
  app.element('contributor').value = '__unassigned__';
  vm.runInContext('render()', app.context);
  assert.match(app.element('repo-list').innerHTML, /example\/unassigned/);
  assert.doesNotMatch(app.element('repo-list').innerHTML, /example\/alpha|example\/beta/);
  app.context.repo = {main_contributors: {status: 'assigned', people: [{name: 'Ron Gershburg', login: 'ronger4', role: 'leader', url:'https://github.com/ronger4'}]}};
  const markup = vm.runInContext('mainContributors(repo)', app.context);
  assert.match(markup, /Main Contributors/);
  assert.match(markup, /Leader.*Ron Gershburg/);
  assert.match(markup, /Backup.*Not assigned/);
  assert.match(vm.runInContext('mainContributors({})', app.context), /not available in this snapshot/);
});

test("contributor names and profile URLs are rendered safely", async () => {
  const data = contributorSnapshot();
  data.repositories[0].main_contributors.people[0].name = '<img src=x onerror=alert(1)>';
  data.repositories[0].main_contributors.people[0].url = 'https://example.com/steal';
  const app = await dashboard(data);
  assert.doesNotMatch(app.element('contributor').innerHTML, /<img/);
  app.context.repo = data.repositories[0];
  const markup = vm.runInContext('mainContributors(repo)', app.context);
  assert.match(markup, /&lt;img/);
  assert.doesNotMatch(markup, /href="https:\/\/example.com/);
  assert.match(markup, /href="#"/);
});

test("excluded add-ons remain monitored but are absent from compliance views totals and exports", async () => {
  const data = contributorSnapshot();
  data.repositories[0].name = 'splunk-eda-ta';
  data.repositories[0].full_name = 'ansible/splunk-eda-ta';
  data.repositories[0].compliance = {state:'excluded', checks:[], exclusion_reason:'EDA add-on'};
  const app = await dashboard(data);
  assert.equal(app.element('repo-count').textContent, 3);
  vm.runInContext('setView("repositories")', app.context);
  assert.match(app.element('repo-list').innerHTML, /splunk-eda-ta/);
  assert.equal(app.element('compliance-count').textContent, 2);
  assert.equal(app.element('compliance-total').textContent, 2);
  assert.equal(app.element('compliance-failed').textContent, 2);
  assert.equal(app.element('compliance-unknown').textContent, 0);
  vm.runInContext('setView("compliance")', app.context);
  assert.doesNotMatch(app.element('compliance-list').innerHTML, /splunk-eda-ta/);
  assert.equal(app.element('shown-count').textContent, 'Showing 2 of 2 repositories');
  for (const format of ['md','csv']) {
    const content = vm.runInContext('teamComplianceReport(view.snapshot, "' + format + '").content', app.context);
    assert.doesNotMatch(content, /splunk-eda-ta/);
    assert.match(content, /example\/beta/);
  }
  vm.runInContext('setView("issues")', app.context);
  assert.match(app.element('issue-list').innerHTML, /splunk-eda-ta/);
  app.element('contributor').value = 'yaish25491';
  app.element('contributor').listeners.get('change')();
  vm.runInContext('setView("repositories")', app.context);
  assert.match(app.element('repo-list').innerHTML, /splunk-eda-ta/);
  vm.runInContext('setView("compliance")', app.context);
  assert.equal(app.element('shown-count').textContent, 'Showing 0 of 2 repositories');
});

test("team Markdown exports every repository and requirement independently of filters", async () => {
  const data = snapshot();
  data.generated_at = '2026-11-29T08:00:00Z';
  data.repositories = [detailedReportRepo(), {name: 'unknown', full_name: 'example/unknown', group: 'Cloud'}];
  const app = await dashboard(data);
  app.element('search').value = 'no matches';
  app.element('domain').value = 'unmatched';
  app.element('compliance-status').value = 'compliant';
  const report = vm.runInContext('teamComplianceReport(view.snapshot, "md")', app.context);
  assert.equal(report.filename, 'eco-ansible-compliance-2026-11-29.md');
  assert.match(report.content, /2 repositories · Snapshot: 2026-11-29T08:00:00.000Z/);
  assert.match(report.content, /\| Repository \| Domain \| Tier \| Compliance \|/);
  assert.match(report.content, /\| example\/collection \| Windows \| Tier 2 \| Non-compliant \| Fail \| Not applicable \| Pass \| Not verified \|/);
  assert.match(report.content, /\| example\/unknown \| Cloud \| Not available \| Not verified \| Not verified \| Not verified \| Not verified \| Not verified \|/);
  assert.equal(report.content.split('\n').filter(line => line.startsWith('|')).length, 4);
  assert.doesNotMatch(report.content, /How to fix|Wire the existing|Provider warning/);
});

test("all new central workflow requirements appear in team exports and copied reports", async () => {
  const data = snapshot();
  data.repositories = [detailedReportRepo()];
  data.repositories[0].compliance.checks.push(
    {title: 'Documentation lint', status: 'fail', observed: 'Missing docs-lint.yml', remediation: 'Call shared docs-lint.yml'},
    {title: 'SonarCloud workflow', status: 'not_applicable', observed: 'PowerShell exemption'}
  );
  const app = await dashboard(data);
  app.context.repo = data.repositories[0];
  const markdown = vm.runInContext('teamComplianceReport(view.snapshot, "md").content', app.context);
  const csv = vm.runInContext('teamComplianceReport(view.snapshot, "csv").content', app.context);
  const report = vm.runInContext('complianceReportMarkdown(repo)', app.context);
  for (const title of ['Documentation lint', 'SonarCloud workflow']) {
    assert.ok(markdown.includes(title));
    assert.ok(csv.includes(title));
    assert.ok(report.includes(title));
    app.context.check = {title};
    assert.match(vm.runInContext('complianceRequirement(check)', app.context), /collections-standards\/\.github\/workflows\//);
  }
  assert.match(report, /### Documentation lint\n\nCall shared docs-lint.yml/);
  assert.doesNotMatch(report, /### SonarCloud workflow/);
});

test("minimum supported Core is displayed separately from the unit-test version policy", async () => {
  const data = snapshot();
  data.repositories = [detailedReportRepo()];
  data.repositories[0].compliance.minimum_core_version = '2.18';
  data.repositories[0].compliance.required_core_versions = ['99.99'];
  data.repositories[0].compliance.checks.push({title: 'Minimum supported Ansible Core', status: 'fail', observed: 'requires_ansible: >=2.15', remediation: 'Update meta/runtime.yml'});
  const app = await dashboard(data);
  app.element('compliance-tab').listeners.get('click')();
  assert.equal(app.element('minimum-core-floor').textContent, '2.18');
  assert.match(app.element('view-description').textContent, /declared Core support >= 2.18/);
  assert.doesNotMatch(app.element('view-description').textContent, /99.99/);
  app.context.repo = data.repositories[0];
  app.context.check = data.repositories[0].compliance.checks.at(-1);
  assert.match(vm.runInContext('complianceRequirement(check, repo.compliance)', app.context), /meta\/runtime.yml.*Core 2.18/);
  assert.match(vm.runInContext('complianceReportMarkdown(repo)', app.context), /\| Minimum supported Ansible Core \| requires_ansible: >=2.15 \| Fail \|/);
  for (const format of ['md', 'csv']) {
    app.context.format = format;
    assert.match(vm.runInContext('teamComplianceReport(view.snapshot, format).content', app.context), /Minimum supported Ansible Core/);
  }
});

test("team exports escape Markdown and CSV values and neutralize spreadsheet formulas", async () => {
  const app = await dashboard(snapshot());
  app.context.data = {repositories: [{full_name: '=HYPERLINK("bad")', group: 'Cloud, "team"\n雪 | <x>', compliance: {state: 'compliant', checks: [{title: '+title', status: 'pass'}]}}]};
  const csv = vm.runInContext('teamComplianceReport(data, "csv").content', app.context);
  assert.ok(csv.startsWith('\uFEFF"Repository","Domain","Tier","Compliance","\'+title"\r\n'));
  assert.ok(csv.includes('"\'=HYPERLINK(""bad"")","Cloud, ""team""\n雪 | <x>"'));
  const markdown = vm.runInContext('teamComplianceReport(data, "md").content', app.context);
  assert.ok(markdown.includes('Cloud, "team"<br>雪 \\| &lt;x&gt;'));
  for (const value of [' =cmd', '\t+cmd', '-cmd', '@cmd']) {
    app.context.data.repositories[0].group = value;
    const content = vm.runInContext('teamComplianceReport(data, "csv").content', app.context);
    assert.ok(content.includes('"\'' + value + '"'));
  }
});

test("download buttons create a file with all results and clean up its object URL", async () => {
  const data = snapshot();
  data.generated_at = '2026-11-29T08:00:00Z';
  data.repositories = [detailedReportRepo()];
  const app = await dashboard(data);
  const anchors = [], blobs = [], timers = [], revoked = [];
  app.context.Blob = Blob;
  app.context.URL = class extends URL {
    static createObjectURL(blob) { blobs.push(blob); return 'blob:test'; }
    static revokeObjectURL(url) { revoked.push(url); }
  };
  app.context.setTimeout = callback => timers.push(callback);
  app.context.document.createElement = tag => {
    assert.equal(tag, 'a');
    const anchor = {click() { this.clicked = true; }, remove() { this.removed = true; }};
    anchors.push(anchor);
    return anchor;
  };
  app.context.document.body = {append(anchor) { anchor.appended = true; }};
  for (const [id, extension, mime] of [['download-markdown', 'md', 'text/markdown'], ['download-csv', 'csv', 'text/csv']]) {
    assert.equal(app.element(id).disabled, false);
    app.element(id).listeners.get('click')();
    const anchor = anchors.at(-1), blob = blobs.at(-1);
    assert.equal(anchor.download, `eco-ansible-compliance-2026-11-29.${extension}`);
    assert.equal(anchor.href, 'blob:test');
    assert.ok(anchor.clicked && anchor.appended && anchor.removed);
    assert.ok(blob.type.startsWith(mime));
    assert.ok((await blob.text()).includes('example/collection'));
    assert.equal(app.element('report-download').open, false);
    assert.equal(app.element('report-download-toggle').focused, true);
    assert.match(app.element('report-download-feedback').textContent, /Download started · 1 repository/);
  }
  assert.equal(revoked.length, 0);
  timers.forEach(callback => callback());
  assert.deepEqual(revoked, ['blob:test', 'blob:test']);
});

test("downloads fail clearly with no snapshot or an unavailable browser download API", async () => {
  const app = await dashboard(snapshot());
  assert.equal(app.element('download-csv').disabled, true);
  app.element('download-csv').listeners.get('click')();
  assert.match(app.element('report-download-feedback').textContent, /Load repository data/);
  app.context.repo = detailedReportRepo();
  vm.runInContext('view.snapshot.repositories = [repo]', app.context);
  app.context.URL = {createObjectURL() { throw Error('Downloads unavailable'); }};
  app.context.Blob = Blob;
  app.element('download-markdown').listeners.get('click')();
  assert.match(app.element('report-download-feedback').textContent, /Could not download the report. Downloads unavailable/);
});

test("Escape dismisses the format choices and restores focus", async () => {
  const app = await dashboard(snapshot());
  app.element('report-download').open = true;
  let prevented = false;
  app.element('report-download').listeners.get('keydown')({key: 'Escape', preventDefault() { prevented = true; }});
  assert.ok(prevented);
  assert.equal(app.element('report-download').open, false);
  assert.equal(app.element('report-download-toggle').focused, true);
});
