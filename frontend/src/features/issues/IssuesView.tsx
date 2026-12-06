import type { Issue } from '../../data/snapshot';
import { relative } from '../../data/format';
import { GitHubLink } from '../../components/ui';
export function IssuesView({
  issues,
  onLabel,
}: {
  issues: Issue[];
  onLabel: (label: string) => void;
}) {
  return (
    <>
      {issues.map((i) => (
        <article className="issue-row" key={`${i.repo.full_name}/${i.number}`}>
          <div>
            <GitHubLink url={i.url} className="issue-title">
              #{i.number} {i.title}
            </GitHubLink>
            <div className="issue-meta">
              <GitHubLink url={i.repo.url}>{i.repo.display_name || i.repo.name}</GitHubLink>
              <span>{i.repo.group || 'Ungrouped'}</span>
              <span>Opened {relative(i.created_at)}</span>
              <span>
                {i.comments} {i.comments === 1 ? 'comment' : 'comments'}
              </span>
            </div>
            {i.labels.length > 0 && (
              <div className="issue-labels">
                {i.labels.map((l) => (
                  <button type="button" key={l} onClick={() => onLabel(l.toLowerCase())}>
                    {l}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="issue-triage">
            {i.needs_triage ? (
              <strong>Needs triage</strong>
            ) : (
              <span className="no-value">Other new issue</span>
            )}
            <p>
              {i.triage_reason ||
                (i.assignee_count
                  ? 'Assigned'
                  : i.comments
                    ? 'Has discussion'
                    : 'Not flagged by triage rule')}
            </p>
          </div>
        </article>
      ))}
    </>
  );
}
