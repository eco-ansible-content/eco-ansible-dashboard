import type { Snapshot, Repository, Check } from '../../data/snapshot';
import {
  complianceRepositories,
  complianceState,
  requirementLevel,
  levelName,
  requiredCheck,
} from '../../data/selectors';
export function teamComplianceReport(snapshot: Snapshot | null, format: 'md' | 'csv') {
  if (!['md', 'csv'].includes(format)) throw Error('Choose Markdown or CSV.');
  const repositories = complianceRepositories(snapshot);
  if (!repositories?.length) throw Error('Load repository data before downloading a report.');
  const names: Record<string, string> = {
    pass: 'Pass',
    fail: 'Fail',
    not_applicable: 'Not applicable',
    compliant: 'Compliant',
    non_compliant: 'Non-compliant',
  };
  const label = (status: string | undefined) => names[status || 'unknown'] || 'Not verified';
  const requirements = [
    ...new Set(
      repositories.flatMap((repo) => (repo.compliance?.checks || []).map((check) => check.title)),
    ),
  ];
  const hasTiers = repositories.some((repo) => repo.compliance?.tier);
  const rows = [
    ['Repository', 'Domain', ...(hasTiers ? ['Tier'] : []), 'Compliance', ...requirements],
    ...repositories.map((repo) => [
      repo.full_name || repo.name,
      repo.group,
      ...(hasTiers ? [repo.compliance?.tier || 'Not assigned'] : []),
      label(complianceState(repo)),
      ...requirements.map((title) => {
        const check = repo.compliance?.checks?.find((check) => check.title === title);
        return (
          label(check?.status) +
          (check && ['recommended', 'informational'].includes(requirementLevel(check))
            ? ` (${levelName(check).toLowerCase()})`
            : '')
        );
      }),
    ]),
  ];
  const collected = new Date(snapshot!.generated_at);
  const date = Number.isNaN(collected.getTime()) ? null : collected.toISOString();
  let content;
  if (format === 'csv') {
    const cell = (value: unknown) => {
      let text = String(value ?? '');
      if (/^[\s\uFEFF]*[=+@-]/.test(text)) text = "'" + text;
      return '"' + text.replace(/"/g, '""') + '"';
    };
    content = '\uFEFF' + rows.map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n';
  } else {
    const cell = (value: unknown) =>
      String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\\/g, '\\\\')
        .replace(/\|/g, '\\|')
        .replace(/\r\n?|\n/g, '<br>');
    const table = (row: unknown[]) => '| ' + row.map(cell).join(' | ') + ' |';
    content = [
      `# Compliance results`,
      '',
      `${repositories.length} repositories · Snapshot: ${date || 'Not available'}`,
      '',
      table(rows[0]),
      table(rows[0].map(() => '---')),
      ...rows.slice(1).map(table),
      '',
    ].join('\n');
  }
  return {
    content,
    filename: `eco-ansible-compliance-${(date || new Date().toISOString()).slice(0, 10)}.${format}`,
    type: format === 'csv' ? 'text/csv;charset=utf-8' : 'text/markdown;charset=utf-8',
  };
}
function failedRequiredChecks(checks: Check[]) {
  const failed = checks.filter((check) => check.status === 'fail' && requiredCheck(check));
  const units = failed.find((check) => check.id === 'unit_tests'),
    versions = failed.find((check) => check.id === 'unit_core_versions');
  const plan = units?.remediation_plan,
    other = versions?.remediation_plan;
  if (
    !plan?.example?.content ||
    plan.example.content !== other?.example?.content ||
    plan.file !== other.file
  )
    return failed;
  return failed
    .filter((check) => check !== versions)
    .map((check) =>
      check !== units
        ? check
        : {
            ...units,
            title: `${units!.title} / ${versions!.title}`,
            remediation_plan: {
              ...plan,
              steps: [...new Set([...(plan.steps || []), ...(other!.steps || [])])],
            },
          },
    );
}
export function complianceReportMarkdown(repo: Repository) {
  const report = repo.compliance,
    checks = report?.checks || [];
  const text = (value: unknown) => String(value ?? '').replace(/\r\n?/g, '\n');
  const cell = (value: unknown) =>
    text(value).replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\n/g, '<br>');
  const resultName = (status: string) =>
    (
      ({
        pass: 'Pass',
        fail: 'Fail',
        unknown: 'Not verified',
        not_applicable: 'Not applicable',
        compliant: 'Compliant',
        non_compliant: 'Non-compliant',
      }) as Record<string, string>
    )[status] || 'Not verified';
  const lines = [`# Compliance results: ${text(repo.full_name)}`, ''];
  if (!report)
    return lines.concat('No compliance results are available in this snapshot.', '').join('\n');
  lines.push(
    '## Requirements and results',
    '',
    report.tier
      ? '| Requirement | Level | Current status | Result |'
      : '| Requirement | Current status | Result |',
    report.tier ? '| --- | --- | --- | --- |' : '| --- | --- | --- |',
  );
  for (const check of checks)
    lines.push(
      `| ${cell(check.title)} | ${report.tier ? levelName(check) + ' | ' : ''}${cell(check.observed)} | ${resultName(check.status)} |`,
    );
  const failed = failedRequiredChecks(checks);
  if (failed.length) lines.push('', '## How to fix failed checks');
  for (const check of failed) {
    lines.push('', `### ${text(check.title)}`, '');
    const plan = check.remediation_plan;
    if (plan) {
      if (plan.file) lines.push(`File: ${text(plan.file)}`, '');
      lines.push(...(plan.steps || []).map((step, index) => `${index + 1}. ${text(step)}`));
      if (plan.example) {
        const code = text(plan.example.content),
          fence = '`'.repeat(
            Math.max(3, ...[...code.matchAll(/`+/g)].map((match) => match[0].length + 1)),
          );
        lines.push('', fence + (plan.example.language || ''), code.trimEnd(), fence);
      }
      if (plan.references?.length)
        lines.push(
          '',
          ...plan.references.map(
            (source) => `- Standards guidance: ${text(source.label)} — ${text(source.url)}`,
          ),
        );
    } else
      lines.push(
        text(check.remediation || 'Review the missing configuration for this requirement.'),
      );
  }
  return lines.join('\n').trimEnd() + '\n';
}
