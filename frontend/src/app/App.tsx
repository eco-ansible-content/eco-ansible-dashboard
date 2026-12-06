import { relative, snapshotIsStale } from '../data/format';
import { knownTotal } from '../data/selectors';
import { useDashboard } from './useDashboard';
import { DashboardResults } from './DashboardResults';
import { Header } from '../components/Header';
import { FilterBar } from '../components/FilterBar';
import { PersonalFilter } from '../components/PersonalFilter';
import { Summary } from '../components/Summary';
import { ReadingGuide } from '../components/ReadingGuide';
import { Button, GitHubLink } from '../components/ui';
import { Dialog } from '../components/Dialog';
import { RepositoryDetails } from '../features/repositories/RepositoryDetails';
import { ComplianceReport } from '../features/compliance/ComplianceReport';

export function App() {
  const dashboard = useDashboard();
  const {
    snapshot,
    loading,
    feedback,
    reload,
    mode,
    filters,
    me,
    picking,
    setPicking,
    personalFeedback,
    setPersonalFeedback,
    details,
    setDetails,
    report,
    setReport,
    pref,
    all,
    people,
    myName,
    personal,
    collections,
    minimumCore,
    title,
    change,
    switchMode,
    closePicker,
    togglePersonal,
    remember,
    messages,
    intro,
    description,
    shown,
    setFilters,
    toggleLayout,
  } = dashboard;
  return (
    <>
      <Header
        title={title}
        mode={mode}
        personal={personal}
        personalName={myName}
        picking={picking}
        onPersonal={togglePersonal}
        onChangeName={() => {
          setPersonalFeedback('');
          setPicking(true);
        }}
        hasPeople={!!people.length}
        layout={pref.layout}
        onLayout={toggleLayout}
        theme={pref.theme}
        onTheme={pref.toggleTheme}
      />
      <main id="dashboard">
        <section className="page-heading" aria-labelledby="page-title">
          <div>
            <h1 id="page-title">
              {mode === 'compliance'
                ? 'Compliance'
                : mode === 'issues'
                  ? 'New issues'
                  : 'Repository overview'}
            </h1>
            <p>{intro}</p>
          </div>
          <div className="snapshot">
            <span title={snapshot ? new Date(snapshot.generated_at).toLocaleString() : ''}>
              {snapshot
                ? `Updated ${relative(snapshot.generated_at)}`
                : loading
                  ? 'Loading snapshot…'
                  : 'No snapshot yet'}
            </span>
            <Button isDisabled={loading} onClick={() => void reload()}>
              {loading ? 'Reloading…' : 'Reload data'}
            </Button>
          </div>
        </section>
        {feedback && (
          <p className="reload-feedback" role="status">
            {feedback}
          </p>
        )}
        {import.meta.env.DEV && snapshot?.preview_notice && (
          <p className="notice">{snapshot.preview_notice}</p>
        )}
        {!!messages.length && (
          <div className="notice" role="status">
            {messages.join(' ')}
            {snapshot && snapshotIsStale(snapshot) && (
              <>
                {' '}
                <GitHubLink url="https://github.com/eco-ansible-content/eco-ansible-dashboard/actions/workflows/dashboard.yml">
                  Open the collection workflow on GitHub
                </GitHubLink>{' '}
                and run it on main to request fresh data.
              </>
            )}
          </div>
        )}
        <Summary
          snapshot={snapshot}
          compliance={mode === 'compliance'}
          onTriage={() => {
            setFilters((f) => ({ ...f, search: '', domain: '', label: '', triage: 'needs' }));
            switchMode('issues');
          }}
        />
        <nav className="view-tabs" aria-label="Dashboard views">
          {(['repositories', 'issues', 'compliance'] as const).map((view) => (
            <button
              key={view}
              type="button"
              className={mode === view ? 'active' : ''}
              aria-pressed={mode === view}
              onClick={() => {
                if (view === 'issues') change('triage', 'all');
                switchMode(view);
              }}
            >
              {view === 'repositories'
                ? 'Repositories'
                : view === 'issues'
                  ? 'New issues'
                  : 'Compliance'}{' '}
              <span>
                {snapshot
                  ? view === 'repositories'
                    ? all.length
                    : view === 'issues'
                      ? knownTotal(all, (r) => r.issue_activity?.new_count)
                      : collections.length
                  : '—'}
              </span>
            </button>
          ))}
        </nav>
        {mode === 'repositories' && pref.layout === 'tiles' && (
          <div className="details-display">
            <span>Repository details</span>
            <div role="group" aria-label="Repository details display">
              {(['floating', 'inline'] as const).map((d) => (
                <Button
                  key={d}
                  aria-pressed={pref.display === d}
                  onClick={() => pref.setDisplay(d)}
                >
                  {d === 'floating' ? 'Floating window' : 'In-tile panel'}
                </Button>
              ))}
            </div>
            <span className="details-display-note">3:4 view · scroll inside</span>
          </div>
        )}
        <section className="workspace" aria-label="Repository and issue browser">
          {picking && mode !== 'issues' && !!people.length && (
            <PersonalFilter
              people={people}
              selected={myName ? me : ''}
              onChoose={remember}
              onClose={closePicker}
            />
          )}{' '}
          {personalFeedback && mode !== 'issues' && (
            <p className="personal-filter-feedback" role="status">
              {personalFeedback}
            </p>
          )}
          <FilterBar snapshot={snapshot} filters={filters} mode={mode} onChange={change} />
          <p className="view-description">{description}</p>
          <DashboardResults state={dashboard} />
          <div className="list-footer">
            <span>{shown}</span>
            <span>Collection scheduled every {snapshot?.refresh_minutes || 30} minutes</span>
          </div>
        </section>
        <ReadingGuide minimumCore={minimumCore} />
        <footer>Public repository data · Collected by GitHub Actions</footer>
      </main>
      {details &&
        mode === 'repositories' &&
        pref.layout === 'tiles' &&
        pref.display === 'floating' && (
          <Dialog label="Repository details" onClose={() => setDetails(null)}>
            <RepositoryDetails
              repo={details}
              display="floating"
              onClose={() => setDetails(null)}
              onDisplay={pref.setDisplay}
            />
          </Dialog>
        )}
      {report && (
        <ComplianceReport key={report.full_name} repo={report} onClose={() => setReport(null)} />
      )}
    </>
  );
}
