import { useEffect, useRef, useState } from 'react';
import type { Repository, Check } from '../../data/snapshot';
import {
  complianceProfile,
  complianceState,
  levelName,
  requirementLevel,
} from '../../data/selectors';
import { Dialog } from '../../components/Dialog';
import { Button, CloseIcon, GitHubLink } from '../../components/ui';
import { ComplianceBadge } from '../../components/StatusBadge';
import { complianceReportMarkdown } from './reports';
import { complianceRequirement } from './requirementDescription';
function Evidence({ check }: { check: Check }) {
  return (
    <>
      <div className="sources">
        {check.sources?.map((source, i) => (
          <GitHubLink url={source.url} key={i} title={source.label}>
            {source.provider === 'azure_pipelines' ? 'Azure' : 'GitHub'} source {i + 1}
          </GitHubLink>
        ))}
      </div>
      {check.sources
        ?.filter((s) => s.chain?.length)
        .map((s, i) => (
          <details className="compliance-evidence" key={i}>
            <summary>{s.chain_label || 'Azure invocation chain'}</summary>
            <ol>
              {s.chain?.map((part, j) => (
                <li key={j}>
                  <GitHubLink url={part.url}>{part.label}</GitHubLink>
                </li>
              ))}
            </ol>
          </details>
        ))}
    </>
  );
}
function FixInstructions({ check }: { check: Check }) {
  const plan = check.remediation_plan;
  if (!plan) return null;
  return (
    <details className="compliance-fix-instructions">
      <summary>
        {requirementLevel(check) === 'recommended' ? 'Optional guidance' : 'Fix instructions'}
      </summary>
      {plan.file && (
        <p>
          <strong>File:</strong> <code>{plan.file}</code>
        </p>
      )}
      <ol>
        {plan.steps?.map((s, i) => (
          <li key={i}>{s}</li>
        ))}
      </ol>
      {plan.example && (
        <pre>
          <code>{plan.example.content}</code>
        </pre>
      )}
      {!!plan.verification?.length && (
        <>
          <h4>Verify the change</h4>
          <ol>
            {plan.verification.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
        </>
      )}
      <div className="sources">
        {plan.references?.map((s, i) => (
          <GitHubLink key={i} url={s.url}>
            {s.label}
          </GitHubLink>
        ))}
      </div>
    </details>
  );
}
export function ComplianceReport({ repo, onClose }: { repo: Repository; onClose: () => void }) {
  const report = repo.compliance,
    [copying, setCopying] = useState(false),
    [feedback, setFeedback] = useState(''),
    [fallback, setFallback] = useState(false),
    field = useRef<HTMLTextAreaElement>(null),
    mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (fallback) {
      field.current?.focus();
      field.current?.select();
    }
  }, [fallback]);
  async function copy() {
    if (copying) return;
    setCopying(true);
    setFeedback('Copying results and fixes…');
    try {
      await navigator.clipboard.writeText(complianceReportMarkdown(repo));
      if (mounted.current) {
        setFeedback('Results and fixes copied as Markdown.');
        setFallback(false);
      }
    } catch {
      if (mounted.current) {
        setFeedback('Automatic copy is unavailable. Copy the selected results and fixes below.');
        setFallback(true);
      }
    } finally {
      if (mounted.current) setCopying(false);
    }
  }
  return (
    <Dialog className="compliance-dialog" labelledBy="compliance-report-title" onClose={onClose}>
      <div className="details-sheet compliance-sheet">
        <header className="details-sheet-heading">
          <div>
            <h2 id="compliance-report-title">{repo.display_name || repo.name}</h2>
            <p>Compliance report · {complianceProfile(report)}</p>
          </div>
          <Button className="details-close" aria-label="Close compliance report" onClick={onClose}>
            <CloseIcon />
          </Button>
        </header>
        <div
          className="details-sheet-body compliance-report-body"
          tabIndex={0}
          aria-label="Scrollable compliance report"
        >
          {fallback && (
            <section className="compliance-copy-fallback">
              <label htmlFor="compliance-copy-text">Results and fixes (Markdown)</label>
              <textarea
                ref={field}
                id="compliance-copy-text"
                readOnly
                spellCheck={false}
                value={complianceReportMarkdown(repo)}
              />
            </section>
          )}
          <div className="compliance-report-intro">
            <ComplianceBadge state={complianceState(repo)} />
            <p>
              Checks inspect CI configuration on the default branch, including disabled workflows.
              GitHub Actions run results are shown in Repositories. Azure execution and test-target
              coverage are not verified.
            </p>
          </div>
          {!!report?.tier && (
            <p className="cell-note">
              Only required checks affect the verdict. Recommendations are optional improvements.
            </p>
          )}
          {report?.providers && (
            <section className="compliance-providers" aria-label="CI configuration">
              <p>
                <strong>CI configuration:</strong>{' '}
                {report.providers.map((p) => p.name).join(' + ') ||
                  (report.discovery_complete ? 'No supported provider found' : 'Not verified')}
              </p>
              {report.providers.length > 0 && (
                <details className="compliance-evidence">
                  <summary>CI provider sources and notes</summary>
                  {report.providers.map((p, i) => (
                    <div key={i}>
                      <h3>{p.name}</h3>
                      <div className="sources">
                        {p.sources?.map((s, j) => (
                          <GitHubLink key={j} url={s.url}>
                            {s.label}
                          </GitHubLink>
                        ))}
                      </div>
                      {p.notes?.length ? (
                        <ul>
                          {p.notes.map((n, j) => (
                            <li key={j}>{n}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="cell-note">
                          Configuration inspected. Execution is evaluated separately.
                        </p>
                      )}
                    </div>
                  ))}
                </details>
              )}
            </section>
          )}
          {report ? (
            <table className="compliance-report-table">
              <caption>
                {report.tier
                  ? 'Requirements and recommendations'
                  : 'Required standards and evidence'}
                {report.commit_sha && ` · commit ${report.commit_sha.slice(0, 7)}`}
              </caption>
              <thead>
                <tr>
                  <th scope="col">Requirement</th>
                  <th scope="col">Current status</th>
                  <th scope="col">Meets standard</th>
                </tr>
              </thead>
              <tbody>
                {report.checks?.map((c) => (
                  <tr key={c.id}>
                    <th scope="row">
                      {c.title}
                      {!!report.tier && <div className="cell-note">{levelName(c)}</div>}
                      <p>{complianceRequirement(c, report)}</p>
                    </th>
                    <td data-label="Current status">
                      <p>{c.observed}</p>
                      {c.notes?.map((n, i) => (
                        <p className="cell-note" key={i}>
                          {n}
                        </p>
                      ))}
                      {c.confidence === 'inferred' && (
                        <p className="cell-note">Evidence: inferred</p>
                      )}
                      {c.remediation && (
                        <p className="compliance-remediation">
                          <strong>
                            {requirementLevel(c) === 'recommended'
                              ? 'Optional improvement:'
                              : 'To resolve:'}
                          </strong>{' '}
                          {requirementLevel(c) === 'recommended'
                            ? c.remediation.replace(/^Optional improvement: /, '')
                            : c.remediation}
                        </p>
                      )}
                      <FixInstructions check={c} />
                      <Evidence check={c} />
                    </td>
                    <td data-label="Meets standard">
                      <ComplianceBadge state={c.status} check level={requirementLevel(c)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p>
              No compliance results in this snapshot. Run a collection with the updated collector to
              evaluate the requirements.
            </p>
          )}
        </div>
        <footer className="details-sheet-footer compliance-footer">
          <GitHubLink url={repo.url}>View repository on GitHub</GitHubLink>
          <div className="compliance-footer-actions">
            <Button
              onClick={copy}
              isDisabled={copying}
              aria-busy={copying}
              title="Copy the results table and fixes for failed required checks as Markdown"
            >
              Copy results &amp; fixes
            </Button>
            <Button onClick={onClose}>Close report</Button>
          </div>
          <p className="compliance-copy-feedback" role="status">
            {feedback}
          </p>
        </footer>
      </div>
    </Dialog>
  );
}
