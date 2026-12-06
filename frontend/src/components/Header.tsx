import { Button } from './ui';
import type { Mode } from '../data/selectors';
export function Header({
  title,
  mode,
  personal,
  personalName,
  picking,
  onPersonal,
  onChangeName,
  layout,
  onLayout,
  theme,
  onTheme,
  hasPeople,
}: {
  title: string;
  mode: Mode;
  personal: boolean;
  personalName: string;
  picking: boolean;
  onPersonal: () => void;
  onChangeName: () => void;
  layout: 'list' | 'tiles';
  onLayout: () => void;
  theme: string;
  onTheme: () => void;
  hasPeople: boolean;
}) {
  return (
    <>
      <a className="skip-link" href="#dashboard">
        Skip to dashboard
      </a>
      <header className="topbar">
        <a className="brand" href="./" aria-label="Red Hat ECO Ansible dashboard home">
          <img
            className="brand-logo"
            src={`${import.meta.env.BASE_URL}assets/red-hat.svg`}
            width="64"
            height="64"
            alt="Red Hat"
          />
          <span className="brand-lockup">
            <span className="brand-parent">Red Hat</span>
            <strong>{title}</strong>
          </span>
        </a>
        <div className="topbar-actions">
          <a
            href="https://github.com/eco-ansible-content/eco-ansible-dashboard"
            target="_blank"
            rel="noopener noreferrer"
          >
            GitHub
          </a>
          {mode !== 'issues' && personalName && !picking && (
            <Button className="text-button" onClick={onChangeName}>
              Change name
            </Button>
          )}
          <div className="header-toggles">
            {mode !== 'issues' && (
              <>
                <div className="personal-filter">
                  <Button
                    id="for-me"
                    isDisabled={!hasPeople}
                    aria-pressed={personal}
                    aria-expanded={picking}
                    aria-controls={picking ? 'for-me-picker' : undefined}
                    title={
                      personalName
                        ? `${personalName} — ${personal ? 'show all repositories' : 'show my repositories'}`
                        : 'Choose your name to show your repositories'
                    }
                    onClick={onPersonal}
                  >
                    {personal ? 'My Repos' : 'All Repos'}
                  </Button>
                </div>
                <Button
                  aria-label={
                    layout === 'tiles' ? 'Switch to list layout' : 'Switch to tile layout'
                  }
                  aria-pressed={layout === 'tiles'}
                  aria-controls={mode === 'compliance' ? 'compliance-list' : 'repo-list'}
                  onClick={onLayout}
                >
                  <svg className="layout-icon" viewBox="0 0 16 16" aria-hidden="true">
                    {layout === 'tiles' ? (
                      <path d="M6 4h8M6 8h8M6 12h8M2 4h.1M2 8h.1M2 12h.1" />
                    ) : (
                      <>
                        <rect x="1.5" y="1.5" width="5" height="5" />
                        <rect x="9.5" y="1.5" width="5" height="5" />
                        <rect x="1.5" y="9.5" width="5" height="5" />
                        <rect x="9.5" y="9.5" width="5" height="5" />
                      </>
                    )}
                  </svg>
                  <span>{layout === 'tiles' ? 'List' : 'Tiles'}</span>
                </Button>
              </>
            )}
            <Button
              aria-pressed={theme === 'dark'}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              onClick={onTheme}
            >
              {theme === 'dark' ? 'Light mode' : 'Dark mode'}
            </Button>
          </div>
        </div>
      </header>
    </>
  );
}
