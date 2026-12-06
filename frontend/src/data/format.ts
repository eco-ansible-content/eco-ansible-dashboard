import type { Snapshot } from './snapshot';
export function safeURL(value: unknown) {
  try {
    const url = new URL(String(value));
    return url.protocol === 'https:' && url.hostname === 'github.com' ? url.href : '#';
  } catch {
    return '#';
  }
}
export function relative(value: string | null | undefined) {
  if (!value || !Number.isFinite(Date.parse(value))) return 'Unknown';
  const m = Math.max(0, Math.floor((Date.now() - Date.parse(value)) / 60000));
  return m < 1
    ? 'just now'
    : m < 60
      ? `${m}m ago`
      : m < 1440
        ? `${Math.floor(m / 60)}h ago`
        : m < 43200
          ? `${Math.floor(m / 1440)}d ago`
          : new Date(value).toLocaleDateString(undefined, {
              month: 'short',
              day: 'numeric',
              year: 'numeric',
            });
}
export function snapshotIsStale(s: Snapshot) {
  const time = Date.parse(s.generated_at);
  return (
    !Number.isFinite(time) ||
    Date.now() - time > Math.max((s.refresh_minutes || 30) * 3, 90) * 60000
  );
}
