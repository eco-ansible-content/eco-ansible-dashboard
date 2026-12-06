import type { Repository } from '../../data/snapshot';
import {
  complianceState,
  complianceProfile,
  requiredCheck,
  requirementLevel,
} from '../../data/selectors';
import { ComplianceBadge } from '../../components/StatusBadge';
import { Button, GitHubLink } from '../../components/ui';
export function ComplianceCard({
  repo,
  onReport,
}: {
  repo: Repository;
  onReport: (repo: Repository) => void;
}) {
  const report = repo.compliance,
    checks = report?.checks || [],
    required = checks.filter((c) => requiredCheck(c) && c.status !== 'not_applicable'),
    gaps = required.filter((c) => c.status === 'fail' || c.status === 'unknown'),
    exempt = checks.filter(
      (c) => c.status === 'not_applicable' && requirementLevel(c) !== 'informational',
    ).length,
    recommended = checks.filter(
      (c) => requirementLevel(c) === 'recommended' && ['fail', 'unknown'].includes(c.status),
    ).length;
  return (
    <article className="compliance-row">
      <div className="compliance-identity">
        <h3 className="repo-title">
          <GitHubLink url={repo.url} className="repo-name">
            {repo.display_name || repo.name}
          </GitHubLink>
        </h3>
        <div className="repo-owner">{repo.full_name.split('/')[0]}</div>
        {!!report?.providers?.length && (
          <div className="repo-owner">{report.providers.map((p) => p.name).join(' · ')}</div>
        )}
      </div>
      <div className="compliance-result">
        <ComplianceBadge state={complianceState(repo)} />
        {!!report?.tier && <div className="cell-note">{complianceProfile(report)}</div>}
      </div>
      <div className="compliance-progress">
        <span className="compliance-mobile-label">
          {report?.tier ? 'Required standards met' : 'Standards met'}
        </span>
        {report
          ? `${required.filter((c) => c.status === 'pass').length} of ${required.length}`
          : '—'}
        {!!exempt && <span className="cell-note">{exempt} exempt</span>}
        {!!recommended && (
          <span className="cell-note">
            {recommended} recommended {recommended === 1 ? 'improvement' : 'improvements'}
          </span>
        )}
      </div>
      <div className="compliance-gaps">
        <span className="compliance-mobile-label">Missing or unverified</span>
        {gaps.length
          ? gaps.map((c) => c.title + (c.status === 'unknown' ? ' (not verified)' : '')).join(' · ')
          : report
            ? report.tier
              ? 'All required standards met'
              : 'All applicable standards met'
            : 'Collect a new snapshot to evaluate this repository'}
      </div>
      <Button onClick={() => onReport(repo)} aria-label={`View compliance report for ${repo.name}`}>
        View report
      </Button>
    </article>
  );
}
