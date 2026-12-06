import { useCallback, useEffect, useRef, useState } from 'react';
import { parseSnapshot, type Snapshot } from './snapshot';
import { relative } from './format';
export function useSnapshot() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null),
    [loading, setLoading] = useState(true),
    [failed, setFailed] = useState(false),
    [feedback, setFeedback] = useState(''),
    current = useRef<Snapshot | null>(null),
    request = useRef<AbortController | null>(null);
  const reload = useCallback(async (showFeedback = true) => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    if (showFeedback) setFeedback('Checking for a newer published snapshot…');
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}data/status.json?t=${Date.now()}`, {
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!response.ok) throw Error('Snapshot unavailable');
      const next = parseSnapshot(await response.json());
      if (controller.signal.aborted) return;
      const previous = current.current;
      current.current = next;
      setSnapshot(next);
      setFailed(false);
      if (showFeedback)
        setFeedback(
          next.generated_at === previous?.generated_at
            ? `No newer snapshot is published. Showing data collected ${relative(next.generated_at)}.`
            : `Loaded the published snapshot collected ${relative(next.generated_at)}.`,
        );
    } catch {
      if (controller.signal.aborted) return;
      setFailed(true);
      if (showFeedback)
        setFeedback(
          current.current
            ? 'Reload failed. Keeping the previously loaded snapshot. Try again.'
            : 'Reload failed. No snapshot could be loaded. Try again.',
        );
    } finally {
      if (request.current === controller) {
        request.current = null;
        setLoading(false);
      }
    }
  }, []);
  useEffect(() => {
    void reload(false);
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [reload]);
  return { snapshot, loading, failed, feedback, reload };
}
