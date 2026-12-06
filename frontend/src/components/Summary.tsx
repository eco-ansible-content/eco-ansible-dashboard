import type { Snapshot } from '../data/snapshot';
import { attention, knownTotal, complianceRepositories, complianceState } from '../data/selectors';
import { DownloadReport } from '../features/compliance/DownloadReport';
export function Summary({
  snapshot,
  compliance,
  onTriage,
}: {
  snapshot: Snapshot | null;
  compliance: boolean;
  onTriage: () => void;
}) {
  const all = snapshot?.repositories || [],
    included = complianceRepositories(snapshot),
    count = (state: string) =>
      snapshot ? included.filter((r) => complianceState(r) === state).length : '—';
  return compliance ? (
    <section className="overview" aria-label="Compliance summary">
      <div>
        <strong>{snapshot ? included.length : '—'}</strong>
        <span>repositories</span>
      </div>
      <div className="compliance-good">
        <strong>{count('compliant')}</strong>
        <span>compliant</span>
      </div>
      <div className="compliance-bad">
        <strong>{count('non_compliant')}</strong>
        <span>non-compliant</span>
      </div>
      <div>
        <strong>{count('unknown')}</strong>
        <span>not verified</span>
      </div>
      <DownloadReport snapshot={snapshot} />
    </section>
  ) : (
    <section className="overview" aria-label="Team summary">
      <div>
        <strong>{snapshot ? all.length : '—'}</strong>
        <span>repositories</span>
      </div>
      <div>
        <strong>{snapshot ? all.filter(attention).length : '—'}</strong>
        <span>Actions need attention</span>
      </div>
      <button type="button" onClick={onTriage}>
        <strong>
          {snapshot ? knownTotal(all, (r) => r.issue_activity?.untriaged_count) : '—'}
        </strong>
        <span>new issues need triage</span>
      </button>
      <div>
        <strong>{snapshot ? knownTotal(all, (r) => r.open_prs) : '—'}</strong>
        <span>open pull requests</span>
      </div>
    </section>
  );
}
