import { it, expect } from 'vitest';
import fixture from '../../fixtures/dashboard.json';
import { parseSnapshot } from '../src/data/snapshot';
import {
  defaultFilters,
  selectRepositories,
  selectIssues,
  complianceRepositories,
  knownTotal,
} from '../src/data/selectors';
import { safeURL, snapshotIsStale } from '../src/data/format';
const snapshot = parseSnapshot(fixture);
it('filters leaders and backups in all three views and combines domain/search', () => {
  for (const compliance of [false, true]) {
    const rows = selectRepositories(
      snapshot,
      { ...defaultFilters, contributor: 'mikemorency' },
      compliance,
    );
    expect(rows.length).toBeGreaterThan(0);
    expect(
      rows.every((r) =>
        r.main_contributors?.people.some((p) => p.login.toLowerCase() === 'mikemorency'),
      ),
    ).toBe(true);
  }
  const rows = selectRepositories(snapshot, {
    ...defaultFilters,
    domain: 'Microsoft / Windows',
    search: 'Hen Yaish',
  });
  expect(rows.length).toBeGreaterThan(0);
  expect(rows.every((r) => r.group === 'Microsoft / Windows')).toBe(true);
  const issues = selectIssues(snapshot, { ...defaultFilters, contributor: 'yaish25491' });
  expect(
    issues.every((i) =>
      i.repo.main_contributors?.people.some((p) => p.login.toLowerCase() === 'yaish25491'),
    ),
  ).toBe(true);
});
it('retains excluded add-ons in health monitoring and excludes them from compliance', () => {
  expect(
    selectRepositories(snapshot, defaultFilters).some(
      (r) => r.full_name === 'ansible/splunk-eda-ta',
    ),
  ).toBe(true);
  expect(
    complianceRepositories(snapshot).some((r) => r.full_name === 'ansible/splunk-eda-ta'),
  ).toBe(false);
});
it('matches the all-new-issues count when triage is not narrowed', () => {
  expect(selectIssues(snapshot, defaultFilters)).toHaveLength(
    Number(knownTotal(snapshot.repositories, (r) => r.issue_activity?.new_count)),
  );
});
it('validates snapshot versions and malformed nested data', () => {
  expect(() => parseSnapshot({ ...fixture, schema_version: 2 })).toThrow();
  expect(() =>
    parseSnapshot({
      ...fixture,
      repositories: [{ ...fixture.repositories[0], ci: { state: 'passing', workflows: 'bad' } }],
    }),
  ).toThrow();
  expect(
    parseSnapshot({
      schema_version: 1,
      generated_at: '',
      repositories: [{ name: 'old', full_name: 'owner/old', url: 'https://github.com/owner/old' }],
    }).repositories[0].compliance,
  ).toBeUndefined();
});
it('preserves partial totals and stale evidence', () => {
  const rows = [
    ...snapshot.repositories.slice(0, 1),
    { name: 'missing', full_name: 'owner/missing', url: 'https://github.com/owner/missing' },
  ];
  expect(knownTotal(rows, (r) => r.open_prs)).toMatch(/\+$/);
  expect(snapshotIsStale({ ...snapshot, generated_at: 'invalid' })).toBe(true);
});
it('accepts only HTTPS github.com source links', () => {
  for (const url of [
    'javascript:alert(1)',
    'https://evil.example',
    'https://github.com.evil.example',
    'http://github.com',
  ])
    expect(safeURL(url)).toBe('#');
  expect(safeURL('https://github.com/owner/repo')).toContain('github.com/owner/repo');
});
