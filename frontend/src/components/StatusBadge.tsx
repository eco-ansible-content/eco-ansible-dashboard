export const actionLabels: Record<string, string> = {
  passing: 'Passing',
  failing: 'Failing',
  running: 'Running',
  unknown: 'Unknown',
  no_ci: 'No Actions',
  error: 'Data error',
};
function StatusIcon({ state }: { state: string }) {
  return (
    <svg className="status-icon" viewBox="0 0 16 16" aria-hidden="true">
      {state === 'passing' ? (
        <>
          <circle cx="8" cy="8" r="6.2" />
          <path d="m4.8 8 2.1 2.2 4.4-4.5" />
        </>
      ) : state === 'failing' ? (
        <>
          <circle cx="8" cy="8" r="6.2" />
          <path d="m5.8 5.8 4.4 4.4m0-4.4-4.4 4.4" />
        </>
      ) : state === 'running' ? (
        <>
          <circle cx="8" cy="8" r="6.2" />
          <path d="M8 4.3V8l2.5 1.5" />
        </>
      ) : state === 'no_ci' ? (
        <>
          <circle cx="8" cy="8" r="6.2" />
          <path d="M4.5 8h7" />
        </>
      ) : (
        <path d="m8 1.5 7 12H1zM8 6v3.2m0 2v.2" />
      )}
    </svg>
  );
}
export function Badge({ state, label }: { state: string; label?: string }) {
  const known = actionLabels[state] ? state : 'unknown';
  return (
    <span className={`badge ${known}`}>
      <StatusIcon state={known} />
      {label || actionLabels[known]}
    </span>
  );
}
export function ComplianceBadge({
  state,
  check = false,
  level = 'required',
}: {
  state: string;
  check?: boolean;
  level?: string;
}) {
  if (check && level === 'recommended' && state === 'fail')
    return <Badge state="unknown" label="Not met" />;
  const map: Record<string, [string, string]> = check
    ? {
        pass: ['passing', 'Yes'],
        fail: ['failing', 'No'],
        not_applicable: ['no_ci', 'Not applicable'],
      }
    : { compliant: ['passing', 'Compliant'], non_compliant: ['failing', 'Non-compliant'] };
  const [style, label] = map[state] || ['unknown', 'Not verified'];
  return <Badge state={style} label={label} />;
}
