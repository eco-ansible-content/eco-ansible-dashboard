import type { Check, Compliance } from '../../data/snapshot';
/** Presentation fallback for older snapshots. Current snapshots supply requirement from Python. */
export function complianceRequirement(check: Check, report: Compliance) {
  if (check.status === 'not_applicable' && (!check.level || check.level === 'required'))
    return 'This requirement does not apply to this collection or CI configuration.';
  if (check.requirement) return check.requirement;
  if (check.status === 'not_applicable')
    return 'This requirement does not apply to this collection or CI configuration.';
  if (check.basis === 'centralized_workflow' && check.title === 'Unit-test Ansible Core versions')
    return 'Core-version coverage is maintained by the shared units workflow.';
  const requirements: Record<string, string> = {
    'Collection certification': 'Call collections-standards/.github/workflows/certification.yml.',
    'Unit tests': 'Call collections-standards/.github/workflows/units.yml.',
    'Integration tests': 'Configure integration testing; no specific Core version set is required.',
    'Unit-test Ansible Core versions':
      'Delegate Core-version coverage to collections-standards/.github/workflows/units.yml. Local version matrices do not satisfy this requirement.',
    'Changelog fragment check': 'Call collections-standards/.github/workflows/changelog.yml.',
    'Documentation lint': 'Call collections-standards/.github/workflows/docs-lint.yml.',
    'SonarCloud workflow':
      'Call collections-standards/.github/workflows/sonarcloud.yml. PowerShell collections are exempt.',
    'Dependabot for GitHub Actions': 'Configure Dependabot updates for github-actions.',
    'Minimum supported Ansible Core': `Declare requires_ansible in meta/runtime.yml with no stable versions below Core ${report?.minimum_core_version || '2.16'}.`,
    'Shared workflow commit pins':
      'Pin every collections-standards jobs.<job>.uses call to a full 40-character commit SHA.',
  };
  return requirements[check.title] || '';
}
