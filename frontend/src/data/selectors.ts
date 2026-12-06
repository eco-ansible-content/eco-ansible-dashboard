import type { Repository, Snapshot, Check, Compliance, Issue } from './snapshot';
export type Mode = 'repositories' | 'issues' | 'compliance';
export interface Filters {
  search: string;
  domain: string;
  contributor: string;
  status: string;
  compliance: string;
  sort: string;
  triage: string;
  label: string;
}
export const defaultFilters: Filters = {
  search: '',
  domain: '',
  contributor: '',
  status: 'all',
  compliance: 'all',
  sort: 'name',
  triage: 'all',
  label: '',
};
export const people = (repo: Repository) => repo.main_contributors?.people || [];
export const contributorText = (repo: Repository) =>
  people(repo)
    .map((p) => `${p.name} ${p.login}`)
    .join(' ');
export const effectiveState = (repo: Repository) =>
  repo.errors?.length ? 'error' : repo.ci?.state || 'unknown';
export const attention = (repo: Repository) =>
  ['failing', 'unknown', 'error'].includes(effectiveState(repo));
export const complianceState = (repo: Repository) => repo.compliance?.state || 'unknown';
export const complianceRepositories = (snapshot: Snapshot | null) =>
  (snapshot?.repositories || []).filter((r) => complianceState(r) !== 'excluded');
export const requirementLevel = (check: Check) => check.level || 'required';
export const requiredCheck = (check: Check) => requirementLevel(check) === 'required';
export function levelName(check: Check) {
  return check.status === 'not_applicable' && requirementLevel(check) !== 'informational'
    ? 'Not applicable'
    : {
        required: 'Required',
        recommended: 'Recommended',
        informational: 'Informational',
        not_applicable: 'Not applicable',
      }[requirementLevel(check)];
}
export function complianceProfile(report: Compliance | null | undefined) {
  if (!report?.tier)
    return report?.profile === 'powershell' ? 'PowerShell collection' : 'Standard profile';
  return `Tier ${report.tier} · ${report.tier === 3 ? 'Owned by another team' : report.profile === 'validated_content' ? 'Validated content' : report.profile === 'powershell' ? 'Team-owned PowerShell' : 'Team-owned Python'}`;
}
export function knownTotal(repos: Repository[], get: (r: Repository) => number | null | undefined) {
  const values = repos.map(get),
    known = values.filter((v): v is number => typeof v === 'number');
  return known.length
    ? `${known.reduce((a, b) => a + b, 0)}${known.length < values.length ? '+' : ''}`
    : repos.length
      ? '—'
      : '0';
}
export const allIssues = (snapshot: Snapshot | null): Issue[] =>
  (snapshot?.repositories || []).flatMap((repo) =>
    (repo.issue_activity?.recent || []).map((issue) => ({ ...issue, repo })),
  );
export const groups = (snapshot: Snapshot | null) => [
  ...new Set([
    ...(snapshot?.groups || []),
    ...(snapshot?.repositories || []).map((r) => r.group || 'Ungrouped'),
  ]),
];
export const contributors = (snapshot: Snapshot | null) =>
  [
    ...new Map(
      (snapshot?.repositories || []).flatMap(people).map((p) => [p.login.toLowerCase(), p.name]),
    ).entries(),
  ].sort((a, b) => a[1].localeCompare(b[1]));
export const issueLabels = (snapshot: Snapshot | null) =>
  [
    ...new Map(
      allIssues(snapshot).flatMap((i) => i.labels.map((l) => [l.toLowerCase(), l] as const)),
    ).entries(),
  ].sort((a, b) => a[0].localeCompare(b[0]));
function common(repo: Repository, f: Filters) {
  return (
    (!f.domain || repo.group === f.domain) &&
    (!f.contributor ||
      (f.contributor === '__unassigned__'
        ? repo.main_contributors?.status === 'unassigned'
        : people(repo).some((p) => p.login.toLowerCase() === f.contributor)))
  );
}
export function selectRepositories(snapshot: Snapshot | null, f: Filters, compliance = false) {
  const all = compliance ? complianceRepositories(snapshot) : snapshot?.repositories || [];
  const rows = all.filter(
    (r) =>
      common(r, f) &&
      `${r.full_name} ${r.display_name || ''} ${r.group} ${r.description || ''} ${contributorText(r)} ${(r.topics || []).join(' ')} ${
        compliance
          ? (r.compliance?.checks || [])
              .filter((c) => c.status !== 'pass')
              .map((c) => c.title)
              .join(' ')
          : ''
      }`
        .toLowerCase()
        .includes(f.search.trim().toLowerCase()) &&
      (compliance
        ? f.compliance === 'all' || complianceState(r) === f.compliance
        : f.status === 'all' ||
          (f.status === 'attention' ? attention(r) : effectiveState(r) === f.status)),
  );
  const rank: Record<string, number> = compliance
    ? { non_compliant: 0, unknown: 1, compliant: 2 }
    : { error: 0, failing: 1, unknown: 2, running: 3, no_ci: 4, passing: 5 };
  return rows.sort(
    (a, b) =>
      (f.sort === 'attention'
        ? (rank[compliance ? complianceState(a) : effectiveState(a)] ?? 2) -
          (rank[compliance ? complianceState(b) : effectiveState(b)] ?? 2)
        : f.sort === 'updated'
          ? (Date.parse(b.commit?.date || '') || 0) - (Date.parse(a.commit?.date || '') || 0)
          : f.sort === 'prs'
            ? (b.open_prs ?? -1) - (a.open_prs ?? -1)
            : 0) || a.full_name.localeCompare(b.full_name),
  );
}
export function selectIssues(snapshot: Snapshot | null, f: Filters) {
  return allIssues(snapshot)
    .filter(
      (i) =>
        common(i.repo, f) &&
        (!f.label || i.labels.some((l) => l.toLowerCase() === f.label)) &&
        (f.triage === 'all' || (f.triage === 'needs' ? i.needs_triage : !i.needs_triage)) &&
        `${i.repo.full_name} ${i.repo.display_name || ''} ${i.repo.group} ${contributorText(i.repo)} ${i.title} ${i.labels.join(' ')}`
          .toLowerCase()
          .includes(f.search.trim().toLowerCase()),
    )
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
}
