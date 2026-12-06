import { useEffect, useState } from 'react';
import { useSnapshot } from '../data/useSnapshot';
import { snapshotIsStale } from '../data/format';
import {
  complianceRepositories,
  contributors,
  defaultFilters,
  groups,
  issueLabels,
  selectIssues,
  selectRepositories,
  type Filters,
  type Mode,
} from '../data/selectors';
import type { Repository } from '../data/snapshot';
import { usePreferences, readPreference, savePreference } from './usePreferences';

/** Coordinate shared UI state; compliance decisions remain in Python. */
export function useDashboard() {
  const { snapshot, loading, failed, feedback, reload } = useSnapshot();
  const [mode, setMode] = useState<Mode>(() => {
    const value = new URL(location.href).searchParams.get('view');
    return value === 'compliance' || value === 'issues' ? value : 'repositories';
  });
  const [filters, setFilters] = useState<Filters>({ ...defaultFilters }),
    [me, setMe] = useState(() => readPreference('eco-person').toLowerCase()),
    [picking, setPicking] = useState(false),
    [personalFeedback, setPersonalFeedback] = useState('');
  const [openRows, setOpenRows] = useState<Set<string>>(() => new Set());
  const [details, setDetails] = useState<Repository | null>(null),
    [report, setReport] = useState<Repository | null>(null),
    [, tick] = useState(0);
  const pref = usePreferences(mode),
    all = snapshot?.repositories || [],
    people = contributors(snapshot),
    myName = people.find(([login]) => login === me)?.[1] || '',
    personal = !!myName && filters.contributor === me;
  const collections = complianceRepositories(snapshot),
    rows = selectRepositories(snapshot, filters, mode === 'compliance'),
    issues = selectIssues(snapshot, filters);
  const minimumCore =
    all.find((r) => r.compliance?.minimum_core_version)?.compliance?.minimum_core_version || '2.16';
  const title = snapshot?.title || 'ECO Ansible';
  useEffect(() => {
    document.title = `${title} · Team dashboard`;
  }, [title]);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 60000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!snapshot) return;
    const names = contributors(snapshot),
      domains = groups(snapshot),
      labels = issueLabels(snapshot);
    setFilters((f) => ({
      ...f,
      domain: domains.includes(f.domain) ? f.domain : '',
      contributor:
        names.some(([login]) => login === f.contributor) ||
        (f.contributor === '__unassigned__' &&
          snapshot.repositories.some((r) => r.main_contributors?.status === 'unassigned'))
          ? f.contributor
          : '',
      label: labels.some(([label]) => label === f.label) ? f.label : '',
    }));
  }, [snapshot]);
  function change(key: keyof Filters, value: string) {
    setFilters((f) => ({ ...f, [key]: value }));
    setDetails(null);
  }
  function switchMode(next: Mode) {
    setMode(next);
    setDetails(null);
    setReport(null);
    if (next === 'issues') {
      setPicking(false);
      setPersonalFeedback('');
    }
    const url = new URL(location.href);
    url.searchParams.set('view', next);
    history.replaceState(null, '', url);
  }
  function closePicker() {
    setPicking(false);
    document.getElementById('for-me')?.focus();
  }
  function togglePersonal() {
    if (picking) {
      closePicker();
      return;
    }
    setPersonalFeedback('');
    if (!myName) setPicking(true);
    else change('contributor', personal ? '' : me);
  }
  function remember(login: string) {
    setMe(login);
    const saved = savePreference('eco-person', login);
    change('contributor', login);
    closePicker();
    setPersonalFeedback(
      saved
        ? 'Name remembered in this browser.'
        : 'Your name is remembered for this visit only; browser storage is unavailable.',
    );
  }
  function showIssues(repo: Repository) {
    setFilters((f) => ({ ...f, search: repo.full_name, label: '', triage: 'all' }));
    switchMode('issues');
  }
  const messages: string[] = [];
  if (snapshot) {
    if (failed) messages.push('Reload failed. Showing the last snapshot loaded in this browser.');
    if (snapshotIsStale(snapshot))
      messages.push(
        'Collection is overdue. Reload data only fetches the published snapshot; it cannot start a collection.',
      );
    const incomplete = all.filter((r) => r.errors?.length).length;
    if (incomplete)
      messages.push(
        `${incomplete} ${incomplete === 1 ? 'repository has' : 'repositories have'} incomplete data. Open repository details for the collection errors.`,
      );
  }
  const intro =
    mode === 'compliance'
      ? 'Required CI standards and the changes each collection needs.'
      : 'Health, compatibility, and new issues across the team’s content.';
  const description =
    mode === 'compliance'
      ? `Tier-specific CI requirements and declared Core support >= ${minimumCore}. Recommended improvements do not affect compliance.`
      : mode === 'issues'
        ? 'Open issues created in the past seven days. Contributor filters apply to each issue’s collection.'
        : 'Ansible Core support and CI coverage reflect the current default branch.';
  const shown = !snapshot
    ? loading
      ? 'Loading repositories…'
      : 'No snapshot available'
    : mode === 'issues'
      ? `${issues.length} matching ${issues.length === 1 ? 'issue' : 'issues'} · opened in the past 7 days`
      : `Showing ${rows.length} of ${mode === 'compliance' ? collections.length : all.length} repositories`;
  function openDetail(repo: Repository) {
    if (pref.layout === 'tiles') setDetails(repo);
    else setOpenRows((current) => new Set([...current, repo.full_name]));
  }
  function closeDetail(repo: Repository) {
    if (pref.layout === 'tiles') setDetails(null);
    else setOpenRows((current) => new Set([...current].filter((name) => name !== repo.full_name)));
  }
  function toggleLayout() {
    if (pref.layout === 'list') {
      const open = all.find((repo) => openRows.has(repo.full_name));
      if (open) setDetails(open);
    } else if (details) {
      setOpenRows((current) => new Set([...current, details.full_name]));
    }
    pref.toggleLayout();
  }
  const isExpanded = (repo: Repository) =>
    pref.layout === 'tiles' ? details?.full_name === repo.full_name : openRows.has(repo.full_name);

  return {
    snapshot,
    loading,
    feedback,
    reload,
    mode,
    filters,
    me,
    picking,
    setPicking,
    personalFeedback,
    setPersonalFeedback,
    details,
    setDetails,
    report,
    setReport,
    pref,
    all,
    people,
    myName,
    personal,
    collections,
    rows,
    issues,
    minimumCore,
    title,
    change,
    switchMode,
    closePicker,
    togglePersonal,
    remember,
    showIssues,
    messages,
    intro,
    description,
    shown,
    setFilters,
    openDetail,
    closeDetail,
    toggleLayout,
    isExpanded,
  };
}
export type Dashboard = ReturnType<typeof useDashboard>;
