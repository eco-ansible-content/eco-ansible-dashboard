import { useRef, useEffect } from 'react';
import type { Repository } from '../../data/snapshot';
import { effectiveState } from '../../data/selectors';
import { GitHubLink } from '../../components/ui';
import { Badge } from '../../components/StatusBadge';
import { CoreVersions, RepositoryContent } from './RepositoryContent';
import { RepositoryDetails, type DetailsDisplay } from './RepositoryDetails';
export function RepositoryCard({
  repo,
  tiles,
  expanded,
  display,
  onDetails,
  onClose,
  onDisplay,
  onIssues,
}: {
  repo: Repository;
  tiles: boolean;
  expanded: boolean;
  display: DetailsDisplay;
  onDetails: (repo: Repository) => void;
  onClose: () => void;
  onDisplay: (d: DetailsDisplay) => void;
  onIssues: (repo: Repository) => void;
}) {
  const ref = useRef<HTMLDetailsElement>(null),
    summary = useRef<HTMLElement>(null),
    wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !expanded) summary.current?.focus();
    wasOpen.current = expanded;
    if (expanded && display === 'inline')
      ref.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
  }, [expanded, display]);
  const recent = repo.issue_activity?.new_count,
    inline = tiles && expanded && display === 'inline';
  return (
    <article className="repo-row">
      <div className="repo-summary" hidden={inline}>
        <div className="repo-identity">
          <h3 className="repo-title">
            <GitHubLink url={repo.url} className="repo-name">
              {repo.display_name || repo.name}
            </GitHubLink>
          </h3>
          <div className="repo-owner">
            {repo.display_name && repo.display_name !== repo.name
              ? repo.full_name
              : repo.full_name.split('/')[0]}
          </div>
        </div>
        <div className="actions-cell">
          <span className="tile-label">Actions</span>
          <Badge state={effectiveState(repo)} />
        </div>
        <div className="core-cell">
          <span className="tile-label">Ansible Core</span>
          <CoreVersions repo={repo} />
        </div>
        <div className="metrics-cell">
          {recent == null ? (
            <span className="no-value">—</span>
          ) : (
            <a
              className="number-link issue-count-link"
              href="#new-issues"
              aria-label={`Show ${recent} new ${recent === 1 ? 'issue' : 'issues'} for ${repo.name}`}
              onClick={(e) => {
                e.preventDefault();
                onIssues(repo);
              }}
            >
              {recent}
            </a>
          )}
          <span className="mobile-label">new issues · 7d</span>
          {!!repo.issue_activity?.untriaged_count && (
            <div className="cell-note">
              {repo.issue_activity.untriaged_count}{' '}
              {repo.issue_activity.untriaged_count === 1 ? 'needs' : 'need'} triage
            </div>
          )}
        </div>
        <div className="metrics-cell open-issues-cell">
          {repo.open_issues == null ? (
            <span className="no-value">—</span>
          ) : (
            <GitHubLink
              url={repo.url + '/issues?q=is%3Aissue%20is%3Aopen'}
              className="number-link"
              aria-label={`Show ${repo.open_issues} total open issues for ${repo.name}`}
            >
              {repo.open_issues}
            </GitHubLink>
          )}
          <span className="mobile-label">total open issues</span>
        </div>
        <div className="metrics-cell">
          {repo.open_prs == null ? (
            <span className="no-value">—</span>
          ) : (
            <GitHubLink url={repo.url + '/pulls'} className="number-link">
              {repo.open_prs}
            </GitHubLink>
          )}
          <span className="mobile-label">open PRs</span>
        </div>
        <div className="release-cell">
          <span className="mobile-label">Release</span>
          {repo.release ? (
            <GitHubLink url={repo.release.url} className="release-link">
              {repo.release.tag}
            </GitHubLink>
          ) : (
            <span className="no-value">No release</span>
          )}
        </div>
      </div>
      <details
        className="details"
        ref={ref}
        open={tiles ? inline : expanded}
        onToggle={(e) => {
          if (!tiles && e.currentTarget.open !== expanded) {
            if (e.currentTarget.open) onDetails(repo);
            else onClose();
          }
        }}
      >
        <summary
          ref={summary}
          onClick={(e) => {
            e.preventDefault();
            if (expanded) onClose();
            else onDetails(repo);
          }}
        >
          Repository details
        </summary>
        {inline ? (
          <RepositoryDetails repo={repo} display="inline" onClose={onClose} onDisplay={onDisplay} />
        ) : !tiles && expanded ? (
          <div className="detail-body">
            <RepositoryContent repo={repo} />
          </div>
        ) : null}
      </details>
    </article>
  );
}
