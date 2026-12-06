import type { Repository } from '../../data/snapshot';
import { people } from '../../data/selectors';
import { relative } from '../../data/format';
import { Badge } from '../../components/StatusBadge';
import { GitHubLink } from '../../components/ui';
export function CoreVersions({ repo }: { repo: Repository }) {
  const core = repo.compatibility,
    tested = core?.tested || [],
    short = tested.slice(0, 3).join(', ') + (tested.length > 3 ? ` +${tested.length - 3}` : '');
  return (
    <dl className="core-versions">
      <div>
        <dt>Supported</dt>
        <dd>
          {core?.supported_source ? (
            <GitHubLink url={core.supported_source}>{core.supported || 'Not declared'}</GitHubLink>
          ) : (
            <span className="no-value">{core?.supported || 'Not declared'}</span>
          )}
        </dd>
      </div>
      <div>
        <dt>CI tested</dt>
        <dd>
          {tested.length ? (
            <GitHubLink url={core?.tested_sources?.[0]} title={tested.join(', ')}>
              {short}
            </GitHubLink>
          ) : (
            <span className="no-value">Not declared</span>
          )}
        </dd>
      </div>
    </dl>
  );
}
export function MainContributors({ repo }: { repo: Repository }) {
  return (
    <div className="main-contributors">
      <h3>Main Contributors</h3>
      {!repo.main_contributors || repo.main_contributors.status === 'unavailable' ? (
        <p className="cell-note">Contributor assignments are not available in this snapshot.</p>
      ) : (
        <dl>
          {['leader', 'backup'].map((role) => {
            const person = people(repo).find((p) => p.role === role);
            return (
              <div key={role}>
                <dt>{role === 'leader' ? 'Leader' : 'Backup'}</dt>
                <dd>
                  {person ? (
                    <>
                      <GitHubLink url={person.url}>{person.name}</GitHubLink>
                      <span className="cell-note">@{person.login}</span>
                    </>
                  ) : (
                    <span className="no-value">Not assigned</span>
                  )}
                </dd>
              </div>
            );
          })}
        </dl>
      )}
    </div>
  );
}
export function RepositoryContent({
  repo,
  section,
}: {
  repo: Repository;
  section?: 'actions' | 'core' | 'activity';
}) {
  const core = repo.compatibility,
    notes = [...(repo.errors || []), ...(core?.notes || [])];
  return (
    <>
      {(!section || section === 'actions') && (
        <section>
          <h3>GitHub Actions · {repo.default_branch || 'Unknown branch'}</h3>
          <div className="workflow-list">
            {repo.ci?.workflows?.length ? (
              repo.ci.workflows.map((w, i) => (
                <div className="workflow-item" key={i}>
                  <Badge state={w.state} />
                  {w.url ? <GitHubLink url={w.url}>{w.name}</GitHubLink> : <span>{w.name}</span>}
                  <span className="cell-note">
                    {w.conclusion ||
                      (w.state === 'running' ? 'In progress' : 'No successful run on this commit')}
                  </span>
                </div>
              ))
            ) : (
              <span className="no-value">No workflow results available.</span>
            )}
          </div>
        </section>
      )}
      {(!section || section === 'core') && (
        <section>
          <h3>Ansible Core compatibility</h3>
          <p>Supported: {core?.supported || 'Not declared'}</p>
          <p>
            CI tested: {core?.tested?.join(', ') || 'No explicit versions found in CI definitions'}
          </p>
          <div className="sources">
            {core?.supported_source && (
              <GitHubLink url={core.supported_source}>Support metadata</GitHubLink>
            )}
            {core?.tested_sources?.map((url, i) => (
              <GitHubLink url={url} key={url}>
                CI source {i + 1}
              </GitHubLink>
            ))}
          </div>
          <p>
            From the current default branch; configured test coverage does not imply passing runs.
          </p>
        </section>
      )}
      {(!section || section === 'activity') && (
        <>
          <section>
            <h3>Recent activity</h3>
            <p>{repo.description || 'No description provided.'}</p>
            <p>
              {repo.commit ? (
                <>
                  <GitHubLink url={repo.commit.url}>{repo.commit.sha.slice(0, 7)}</GitHubLink> ·{' '}
                  {relative(repo.commit.date)} · {repo.commit.message}
                </>
              ) : (
                'No commit available.'
              )}
            </p>
            <p>
              {repo.open_issues == null ? (
                'Open issue count unavailable'
              ) : (
                <GitHubLink url={repo.url + '/issues'}>{repo.open_issues} open issues</GitHubLink>
              )}
              {repo.release && ` · Released ${relative(repo.release.published_at)}`}
            </p>
            <MainContributors repo={repo} />
          </section>
          {notes.length > 0 && (
            <ul className="detail-errors">
              {notes.map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
          )}
        </>
      )}
    </>
  );
}
