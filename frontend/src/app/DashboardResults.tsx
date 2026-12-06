import type { Dashboard } from './useDashboard';
import { groups } from '../data/selectors';
import { GroupedRepositories } from '../components/GroupedRepositories';
import { EmptyState } from '../components/ui';
import { RepositoryCard } from '../features/repositories/RepositoryCard';
import { IssuesView } from '../features/issues/IssuesView';
import { ComplianceCard } from '../features/compliance/ComplianceCard';
type ResultsState = Pick<
  Dashboard,
  | 'snapshot'
  | 'loading'
  | 'mode'
  | 'issues'
  | 'change'
  | 'all'
  | 'filters'
  | 'rows'
  | 'setReport'
  | 'pref'
  | 'showIssues'
  | 'isExpanded'
  | 'openDetail'
  | 'closeDetail'
>;
export function DashboardResults({ state }: { state: ResultsState }) {
  const {
    snapshot,
    loading,
    mode,
    issues,
    change,
    all,
    filters,
    rows,
    setReport,
    pref,
    showIssues,
    isExpanded,
    openDetail,
    closeDetail,
  } = state;
  return (
    <div
      id={
        mode === 'compliance' ? 'compliance-list' : mode === 'issues' ? 'issue-list' : 'repo-list'
      }
      className="content-list"
      aria-live="polite"
      aria-busy={loading && !snapshot}
    >
      {!snapshot ? (
        loading ? (
          <EmptyState title="Loading repository status">
            Fetching the latest published snapshot.
          </EmptyState>
        ) : (
          <EmptyState title="Repository data is unavailable">
            Use Reload data after the next successful dashboard deployment. For a local preview, use
            the included fixture or run the collector.
          </EmptyState>
        )
      ) : mode === 'issues' ? (
        issues.length ? (
          <IssuesView issues={issues} onLabel={(label) => change('label', label)} />
        ) : (
          <EmptyState
            title={
              !all.some((r) => r.issue_activity)
                ? 'Issue activity is not available yet'
                : filters.triage === 'needs'
                  ? 'No new issues awaiting triage'
                  : 'No matching new issues'
            }
          >
            Try another domain, label, search, or triage filter. This view includes open issues
            created in the past seven days.
          </EmptyState>
        )
      ) : rows.length ? (
        <>
          <div
            className={mode === 'compliance' ? 'compliance-columns' : 'column-labels'}
            aria-hidden="true"
          >
            {(mode === 'compliance'
              ? [
                  'Repository',
                  'Compliance',
                  'Required checks met',
                  'Missing or unverified',
                  'Report',
                ]
              : [
                  'Repository',
                  'Actions',
                  'Ansible Core',
                  'New issues past 7 days',
                  'Total open issues',
                  'PRs',
                  'Release',
                ]
            ).map((label) => (
              <span key={label}>{label}</span>
            ))}
          </div>
          <GroupedRepositories
            rows={rows}
            groups={groups(snapshot)}
            kind={mode === 'compliance' ? 'compliance' : 'repositories'}
          >
            {(repo) =>
              mode === 'compliance' ? (
                <ComplianceCard repo={repo} onReport={setReport} />
              ) : (
                <RepositoryCard
                  repo={repo}
                  tiles={pref.layout === 'tiles'}
                  expanded={isExpanded(repo)}
                  display={pref.display}
                  onDetails={openDetail}
                  onClose={() => closeDetail(repo)}
                  onDisplay={pref.setDisplay}
                  onIssues={showIssues}
                />
              )
            }
          </GroupedRepositories>
        </>
      ) : (
        <EmptyState
          title={all.length ? 'No matching repositories' : 'Your repositories will appear here'}
        >
          {all.length
            ? 'Try another search, domain, contributor, or status filter.'
            : 'Add selected public repositories to config/collections.json, then run the dashboard workflow.'}
        </EmptyState>
      )}
    </div>
  );
}
