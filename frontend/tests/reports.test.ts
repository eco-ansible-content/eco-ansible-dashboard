import { describe, it, expect } from 'vitest';
import snapshot from '../../fixtures/dashboard.json';
import golden from '../../fixtures/report-parity.json';
import { parseSnapshot, type Check, type Repository } from '../src/data/snapshot';
import { complianceReportMarkdown, teamComplianceReport } from '../src/features/compliance/reports';
const data = parseSnapshot(snapshot);
describe('legacy report parity', () => {
  it.each(['md', 'csv'] as const)(
    'preserves the complete %s team report byte for byte',
    (format) => {
      expect(teamComplianceReport(data, format).content).toBe(golden[format]);
    },
  );
  it.each(golden.reports)(
    'preserves copied results and fixes for $repository',
    ({ repository, markdown }) => {
      expect(
        complianceReportMarkdown(data.repositories.find((r) => r.full_name === repository)!),
      ).toBe(markdown);
    },
  );
});
const check = (id: string, status: Check['status'], level: Check['level'] = 'required'): Check => ({
  id,
  title: id,
  status,
  level,
  observed: `Observed ${id}`,
  remediation_plan: { file: `${id}.yml`, steps: [`Fix ${id}`] },
});
const repo = (checks: Check[]): Repository => ({
  name: 'test',
  full_name: 'owner/test',
  url: 'https://github.com/owner/test',
  compliance: { state: 'non_compliant', tier: 1, checks },
});
it('copies the full table but fixes only failed required checks', () => {
  const content = complianceReportMarkdown(
    repo([
      check('failed', 'fail'),
      check('passed', 'pass'),
      check('optional', 'fail', 'recommended'),
      check('unknown', 'unknown'),
      check('exempt', 'not_applicable'),
    ]),
  );
  for (const id of ['failed', 'passed', 'optional', 'unknown', 'exempt'])
    expect(content).toContain(`| ${id} |`);
  expect(content).toContain('Fix failed');
  for (const id of ['passed', 'optional', 'unknown', 'exempt'])
    expect(content).not.toContain(`Fix ${id}`);
});
it('consolidates identical units caller fixes while keeping both table rows', () => {
  const units = check('unit_tests', 'fail'),
    versions = check('unit_core_versions', 'fail');
  units.remediation_plan = {
    file: 'units.yml',
    steps: ['Keep runner'],
    example: { content: 'shared units' },
  };
  versions.remediation_plan = {
    file: 'units.yml',
    steps: ['Keep versions'],
    example: { content: 'shared units' },
  };
  const content = complianceReportMarkdown(repo([units, versions]));
  expect(content.match(/shared units/g)).toHaveLength(1);
  expect(content).toContain('Keep runner');
  expect(content).toContain('Keep versions');
  expect(content).toContain('| unit_core_versions |');
});
it('exports all in-scope collections and safely escapes markdown and CSV formulas', () => {
  const r = repo([check('a|b', 'pass')]);
  r.full_name = '=formula|<tag>';
  const s = {
    ...data,
    repositories: [r, ...data.repositories.filter((r) => r.compliance?.state === 'excluded')],
  };
  const md = teamComplianceReport(s, 'md').content,
    csv = teamComplianceReport(s, 'csv').content;
  expect(md).toContain('=formula\\|&lt;tag&gt;');
  expect(csv).toContain('"\'=formula|<tag>"');
  expect(md).not.toContain('splunk-eda-ta');
});
it('rejects empty downloads and preserves unknown results in older snapshots', () => {
  expect(() => teamComplianceReport(null, 'md')).toThrow();
  expect(
    teamComplianceReport(
      {
        ...data,
        repositories: [
          { name: 'old', full_name: 'owner/old', url: 'https://github.com/owner/old' },
        ],
      },
      'md',
    ).content,
  ).toContain('Not verified');
});
