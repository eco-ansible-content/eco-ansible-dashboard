import { useEffect, useRef, useState } from 'react';
import type { Snapshot } from '../../data/snapshot';
import { complianceRepositories } from '../../data/selectors';
import { teamComplianceReport } from './reports';
export function DownloadReport({ snapshot }: { snapshot: Snapshot | null }) {
  const ref = useRef<HTMLDetailsElement>(null),
    [feedback, setFeedback] = useState('');
  useEffect(() => {
    const outside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) ref.current.open = false;
    };
    document.addEventListener('click', outside);
    return () => document.removeEventListener('click', outside);
  }, []);
  function download(format: 'md' | 'csv') {
    let url: string | undefined, anchor: HTMLAnchorElement | undefined;
    try {
      const report = teamComplianceReport(snapshot, format);
      url = URL.createObjectURL(new Blob([report.content], { type: report.type }));
      anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = report.filename;
      anchor.hidden = true;
      document.body.append(anchor);
      anchor.click();
      setFeedback(
        `Download started · ${complianceRepositories(snapshot).length} repositories · ${format === 'csv' ? 'CSV' : 'Markdown'}`,
      );
    } catch (e) {
      setFeedback(
        'Could not download the report. ' + (e instanceof Error ? e.message : 'Try again.'),
      );
    } finally {
      anchor?.remove();
      if (url) {
        const objectURL = url;
        setTimeout(() => URL.revokeObjectURL(objectURL), 1000);
      }
      if (ref.current) ref.current.open = false;
      ref.current?.querySelector('summary')?.focus();
    }
  }
  return (
    <>
      <details
        ref={ref}
        id="report-download"
        className="report-download"
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            e.currentTarget.open = false;
            e.currentTarget.querySelector('summary')?.focus();
          }
        }}
      >
        <summary>
          Download report{' '}
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="m4 6 4 4 4-4" />
          </svg>
        </summary>
        <div className="report-download-options">
          <button
            type="button"
            disabled={!complianceRepositories(snapshot).length}
            onClick={() => download('md')}
          >
            Markdown (.md)
          </button>
          <button
            type="button"
            disabled={!complianceRepositories(snapshot).length}
            onClick={() => download('csv')}
          >
            CSV (.csv)
          </button>
        </div>
      </details>
      {feedback && (
        <p className="download-feedback" role="status">
          {feedback}
        </p>
      )}
    </>
  );
}
