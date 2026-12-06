import { Badge } from './StatusBadge';
export function ReadingGuide({ minimumCore }: { minimumCore: string }) {
  return (
    <details className="reading-guide">
      <summary>How to read these results</summary>
      <div>
        <p>
          <strong>Actions:</strong> summarizes GitHub Actions for the latest commit on each
          repository’s default branch, using the newest run of each monitored workflow. All active
          workflows are monitored unless specific workflows are selected. External CI and
          PR-specific checks are not included.
        </p>
        <table className="status-guide">
          <caption>Actions statuses</caption>
          <thead>
            <tr>
              <th scope="col">Status</th>
              <th scope="col">Meaning</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">
                <Badge state="passing" />
              </th>
              <td>Every monitored workflow completed successfully on the current commit.</td>
            </tr>
            <tr>
              <th scope="row">
                <Badge state="failing" />
              </th>
              <td>At least one workflow failed, timed out, failed to start, or requires action.</td>
            </tr>
            <tr>
              <th scope="row">
                <Badge state="running" />
              </th>
              <td>At least one workflow is running, queued, or waiting, with no known failure.</td>
            </tr>
            <tr>
              <th scope="row">
                <Badge state="unknown" />
              </th>
              <td>
                A workflow has no run for the current commit, was cancelled or skipped, or returned
                a neutral or unrecognized result. A configured workflow that cannot be found also
                produces this status.
              </td>
            </tr>
            <tr>
              <th scope="row">
                <Badge state="no_ci" />
              </th>
              <td>There are no active workflows being monitored.</td>
            </tr>
            <tr>
              <th scope="row">
                <Badge state="error" />
              </th>
              <td>
                Some repository data could not be collected. This can include other metrics, such as
                issues or pull requests, even when workflow results are available.
              </td>
            </tr>
          </tbody>
        </table>
        <p>
          When results differ, the priority is{' '}
          <strong>Failing → Running → Unknown → Passing</strong>. A collection error overrides the
          result with <strong>Data error</strong>. “Actions need attention” counts repositories
          marked Failing, Unknown, or Data error.
        </p>
        <p>
          <strong>Unknown does not necessarily mean something is broken.</strong> A release workflow
          that runs only for tags may have no run on the latest default-branch commit. Open
          repository details to inspect individual workflows and their GitHub links.
        </p>
        <p>
          <strong>Core:</strong> supported versions come from <code>meta/runtime.yml</code>. CI
          tested versions are configured coverage from public CI definitions, including Azure
          Pipelines and reusable workflows; they do not imply a successful run. Open repository
          details for source links.
        </p>
        <p>
          <strong>Main Contributors:</strong> the team's assigned leader and backup, with GitHub
          identities verified from public collection commits. These assignments are maintained in
          the dashboard configuration; they are not a ranking of historical commit counts. The
          Contributor filter applies to collections in every view, including issues belonging to
          those collections. Unassigned roles remain explicit.
        </p>
        <p>
          <strong>My Repos / All Repos:</strong> the header toggle shows whether your personal
          contributor filter is active in Repositories or Compliance. Choose your name once to
          switch to My Repos; press again to return to All Repos. Change name updates the saved
          choice. Your name is remembered only in this browser; it is a preference, not a GitHub
          sign-in. Each new page load starts with all contributors. Search, domain and status
          filters still apply.
        </p>
        <p>
          <strong>Compliance:</strong> requirements follow ownership and collection type. Tier 1
          (team-owned Python) requires direct shared certification, units, changelog, docs-lint and
          SonarCloud GitHub callers. Tier 2 (team-owned PowerShell or validated content) requires
          certification, changelog and docs lint; units/Core coverage and SonarCloud are exempt.
          Tier 3 (owned by another team) accepts recognized certification and local unit-test
          workflows; changelog, docs lint, SonarCloud and Dependabot are recommended, and
          unit-version coverage is informational. Only required checks affect the compliance
          verdict. Azure equivalents remain supported per check, and mixed CI can use different
          providers. Integration testing and a declared Core floor at or above {minimumCore} remain
          required. Any configured central caller must use a full commit SHA. Reports label each
          check's level; optional recommendations are separate from required fixes. EDA add-ons
          excluded by policy remain monitored outside Compliance. Configuration does not establish
          successful execution, secret availability, quality-gate results or test coverage.
        </p>
        <p>
          <strong>Issues:</strong> New issues counts open issues created in the past seven days.
          Total open issues counts all currently open issues, regardless of when they were created.
          Both counts exclude pull requests. Needs triage means a needs-triage label, or no
          assignee/comments and no triaged label. This is a configurable signal of likely pending
          work, not proof that nobody has read the issue.
        </p>
        <p>
          <strong>Update schedule:</strong> fresh data collection is scheduled every 30 minutes, at
          7 and 37 minutes past each hour (UTC). Collection also runs after pushes to this
          dashboard’s <code>main</code> branch, or manually through Actions → Dashboard → Run
          workflow in the dashboard repository. Changes in monitored repositories appear after the
          next successful collection and deployment. GitHub can delay or drop scheduled runs, so
          this interval is an intended cadence rather than a guaranteed refresh.
        </p>
        <p>
          <strong>Viewing the latest data:</strong> an open tab does not automatically fetch new
          snapshots. Use <strong>Reload data</strong> or refresh the page to load the latest
          published snapshot; neither action starts a new collection. Reload data confirms whether a
          newer snapshot was available. “Updated … ago” shows the age of the snapshot you are
          viewing. A warning appears when it is over 90 minutes old.
        </p>
      </div>
    </details>
  );
}
