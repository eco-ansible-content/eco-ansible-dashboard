import { useId, useRef, useState } from 'react';
import type { Repository } from '../../data/snapshot';
import { Button, CloseIcon, GitHubLink } from '../../components/ui';
import { RepositoryContent } from './RepositoryContent';
export type DetailsDisplay = 'floating' | 'inline';
const sections = ['actions', 'core', 'activity'] as const;
export function RepositoryDetails({
  repo,
  display,
  onClose,
  onDisplay,
}: {
  repo: Repository;
  display: DetailsDisplay;
  onClose: () => void;
  onDisplay: (display: DetailsDisplay) => void;
}) {
  const [tab, setTab] = useState<(typeof sections)[number]>('actions'),
    id = useId(),
    body = useRef<HTMLDivElement>(null);
  return (
    <div
      className={`details-sheet ${display === 'inline' ? 'inline-details-sheet' : ''}`}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && display === 'inline') {
          e.preventDefault();
          onClose();
        }
      }}
    >
      <header className="details-sheet-heading">
        <div>
          <h2 id="repository-detail-title">{repo.display_name || repo.name}</h2>
          <p>{repo.full_name.split('/')[0]}</p>
        </div>
        <Button className="details-close" aria-label="Close repository details" onClick={onClose}>
          <CloseIcon />
        </Button>
      </header>
      <div className="details-tabs" role="tablist" aria-label="Repository detail sections">
        {sections.map((key, i) => (
          <button
            type="button"
            role="tab"
            key={key}
            id={`${id}-${key}-tab`}
            aria-controls={`${id}-${key}-panel`}
            aria-selected={tab === key}
            tabIndex={tab === key ? 0 : -1}
            onClick={() => {
              setTab(key);
              body.current?.scrollTo?.(0, 0);
            }}
            onKeyDown={(e) => {
              if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
              e.preventDefault();
              const next =
                e.key === 'Home'
                  ? 0
                  : e.key === 'End'
                    ? 2
                    : (i + (e.key === 'ArrowRight' ? 1 : -1) + 3) % 3;
              setTab(sections[next]);
              document.getElementById(`${id}-${sections[next]}-tab`)?.focus();
              if (body.current) body.current.scrollTop = 0;
            }}
          >
            {key === 'actions' ? 'Actions' : key === 'core' ? 'Core' : 'Activity'}
          </button>
        ))}
      </div>
      <div
        ref={body}
        className="details-sheet-body"
        tabIndex={0}
        aria-label="Scrollable repository details"
      >
        {sections.map((key) => (
          <div
            key={key}
            id={`${id}-${key}-panel`}
            role="tabpanel"
            aria-labelledby={`${id}-${key}-tab`}
            hidden={tab !== key}
          >
            <RepositoryContent repo={repo} section={key} />
          </div>
        ))}
      </div>
      <footer className="details-sheet-footer">
        <GitHubLink url={repo.url}>View on GitHub</GitHubLink>
        <Button onClick={() => onDisplay(display === 'floating' ? 'inline' : 'floating')}>
          {display === 'floating' ? 'Show in tile' : 'Open window'}
        </Button>
      </footer>
    </div>
  );
}
