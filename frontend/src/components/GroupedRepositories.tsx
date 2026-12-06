import { Fragment, type ReactNode } from 'react';
import type { Repository } from '../data/snapshot';
export function GroupedRepositories({
  rows,
  groups,
  kind,
  children,
}: {
  rows: Repository[];
  groups: string[];
  kind: 'repositories' | 'compliance';
  children: (repo: Repository) => ReactNode;
}) {
  return (
    <>
      {groups.map((group) => {
        const members = rows.filter((r) => (r.group || 'Ungrouped') === group);
        return members.length ? (
          <section className="domain-group" aria-label={`${group} ${kind}`} key={group}>
            <div className="domain-heading">
              <h2>{group}</h2>
              <span>
                {members.length} {members.length === 1 ? 'repository' : 'repositories'}
              </span>
            </div>
            <div className={`repo-grid ${kind === 'compliance' ? 'compliance-grid' : ''}`}>
              {members.map((repo) => (
                <Fragment key={repo.full_name}>{children(repo)}</Fragment>
              ))}
            </div>
          </section>
        ) : null;
      })}
    </>
  );
}
