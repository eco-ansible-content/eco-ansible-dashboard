import type { Filters, Mode } from '../data/selectors';
import { contributors, groups, issueLabels } from '../data/selectors';
import type { Snapshot } from '../data/snapshot';
export function FilterBar({
  snapshot,
  filters,
  mode,
  onChange,
}: {
  snapshot: Snapshot | null;
  filters: Filters;
  mode: Mode;
  onChange: (key: keyof Filters, value: string) => void;
}) {
  const select = (key: keyof Filters, label: string, options: [string, string][], aria: string) => (
    <label>
      {label}
      <select
        aria-label={aria}
        value={filters[key]}
        onChange={(e) => onChange(key, e.target.value)}
      >
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
  const hasUnassigned = snapshot?.repositories.some(
    (r) => r.main_contributors?.status === 'unassigned',
  );
  return (
    <div className="toolbar">
      <label className="search-label">
        Search
        <input
          type="search"
          placeholder="Search repositories, issues, labels, or contributors"
          aria-label="Search repositories, issues, labels, or contributors"
          value={filters.search}
          onChange={(e) => onChange('search', e.target.value)}
        />
      </label>
      {select(
        'domain',
        'Domain',
        [['', 'All domains'], ...groups(snapshot).map((g) => [g, g] as [string, string])],
        'Filter by domain',
      )}
      {select(
        'contributor',
        'Contributor',
        [
          ['', 'All contributors'],
          ...contributors(snapshot),
          ...(hasUnassigned ? [['__unassigned__', 'Unassigned'] as [string, string]] : []),
        ],
        'Filter by contributor',
      )}
      {mode === 'repositories' &&
        select(
          'status',
          'Actions status',
          [
            ['all', 'All statuses'],
            ['attention', 'Needs attention'],
            ['failing', 'Failing'],
            ['passing', 'Passing'],
            ['running', 'Running'],
            ['unknown', 'Unknown'],
            ['no_ci', 'No Actions'],
          ],
          'Filter by Actions status',
        )}
      {mode === 'compliance' &&
        select(
          'compliance',
          'Compliance status',
          [
            ['all', 'All results'],
            ['compliant', 'Compliant'],
            ['non_compliant', 'Non-compliant'],
            ['unknown', 'Not verified'],
          ],
          'Filter by compliance status',
        )}
      {mode !== 'issues' &&
        select(
          'sort',
          'Sort',
          [
            ['name', 'Name A–Z'],
            ['attention', 'Attention first'],
            ['updated', 'Recent activity'],
            ['prs', 'Most open PRs'],
          ],
          'Sort repositories',
        )}
      {mode === 'issues' && (
        <>
          {select(
            'triage',
            'Triage',
            [
              ['all', 'All new issues'],
              ['needs', 'Needs triage'],
              ['reviewed', 'Other new issues'],
            ],
            'Filter by triage status',
          )}
          {select(
            'label',
            'Issue label',
            [['', 'All labels'], ...issueLabels(snapshot)],
            'Filter by issue label',
          )}
        </>
      )}
    </div>
  );
}
