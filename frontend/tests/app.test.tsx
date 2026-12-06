import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, it, expect, vi } from 'vitest';
import fixture from '../../fixtures/dashboard.json';
import type { Check } from '../src/data/snapshot';
import { App } from '../src/app/App';
const data = () => structuredClone(fixture);
beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => data() }));
});
async function start() {
  const user = userEvent.setup();
  render(<App />);
  await screen.findByRole('heading', { name: 'VMware', level: 2 });
  return user;
}
const tab = (name: string) =>
  screen
    .getByRole('navigation', { name: 'Dashboard views' })
    .querySelector<HTMLButtonElement>(
      `button${name === 'Repositories' ? ':nth-child(1)' : name === 'New issues' ? ':nth-child(2)' : ':nth-child(3)'}`,
    )!;
it('opens all new issues by default after visiting triage, preserves shared filters', async () => {
  const user = await start();
  await user.click(screen.getByRole('button', { name: /new issues need triage/ }));
  expect(screen.getByLabelText('Filter by triage status')).toHaveValue('needs');
  await user.click(tab('Repositories'));
  await user.click(tab('New issues'));
  expect(screen.getByLabelText('Filter by triage status')).toHaveValue('all');
  await user.selectOptions(screen.getByLabelText('Filter by contributor'), 'yaish25491');
  await user.click(tab('Compliance'));
  expect(screen.getByLabelText('Filter by contributor')).toHaveValue('yaish25491');
});
it('synchronizes and persists layouts across Repositories and Compliance', async () => {
  const user = await start();
  await user.selectOptions(screen.getByLabelText('Filter by domain'), 'Microsoft / Windows');
  await user.click(screen.getByRole('button', { name: 'Switch to tile layout' }));
  expect(localStorage.getItem('eco-layout')).toBe('tiles');
  await user.click(tab('Compliance'));
  expect(document.documentElement.dataset.layout).toBe('tiles');
  expect(screen.getByLabelText('Filter by domain')).toHaveValue('Microsoft / Windows');
  await user.click(screen.getByRole('button', { name: 'Switch to list layout' }));
  await user.click(tab('Repositories'));
  expect(document.documentElement.dataset.layout).toBe('list');
  await user.click(tab('New issues'));
  expect(screen.queryByRole('button', { name: /Switch to .* layout/ })).not.toBeInTheDocument();
});
it('remembers a name and toggles both views without losing other filters', async () => {
  const user = await start();
  await user.click(screen.getByRole('button', { name: 'All Repos' }));
  await user.selectOptions(screen.getByLabelText('Your name'), 'yaish25491');
  await user.click(screen.getByRole('button', { name: 'Remember & filter' }));
  expect(localStorage.getItem('eco-person')).toBe('yaish25491');
  expect(screen.getByRole('button', { name: 'My Repos' })).toHaveAttribute('aria-pressed', 'true');
  await user.click(tab('Compliance'));
  expect(screen.getByLabelText('Filter by contributor')).toHaveValue('yaish25491');
  await user.click(screen.getByRole('button', { name: 'My Repos' }));
  expect(screen.getByLabelText('Filter by contributor')).toHaveValue('');
  await user.click(screen.getByRole('button', { name: 'Change name' }));
  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('form', { name: 'Remember your name' })).not.toBeInTheDocument();
});
it('restores identity without auto-filtering and degrades when storage is blocked', async () => {
  localStorage.setItem('eco-person', 'mikemorency');
  const user = await start();
  expect(screen.getByRole('button', { name: 'All Repos' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw Error('blocked');
  });
  await user.click(screen.getByRole('button', { name: 'Change name' }));
  await user.selectOptions(screen.getByLabelText('Your name'), 'yaish25491');
  await user.click(screen.getByRole('button', { name: 'Remember & filter' }));
  expect(screen.getByText(/for this visit only/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'My Repos' })).toBeInTheDocument();
});
it('reloads the snapshot with honest same/new/error feedback while preserving data', async () => {
  const user = await start();
  await user.click(screen.getByRole('button', { name: 'Reload data' }));
  expect(await screen.findByText(/No newer snapshot is published/)).toBeInTheDocument();
  vi.mocked(fetch).mockResolvedValueOnce({
    ok: true,
    json: async () => ({ ...data(), generated_at: new Date().toISOString() }),
  } as Response);
  await user.click(screen.getByRole('button', { name: 'Reload data' }));
  expect(await screen.findByText(/Loaded the published snapshot/)).toBeInTheDocument();
  vi.mocked(fetch).mockRejectedValueOnce(Error('offline'));
  await user.click(screen.getByRole('button', { name: 'Reload data' }));
  expect(await screen.findByText(/Reload failed. Keeping/)).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'VMware', level: 2 })).toBeInTheDocument();
});
it('rejects malformed reloads, prevents duplicate requests and permits recovery', async () => {
  const user = await start();
  let finish!: (value: unknown) => void;
  vi.mocked(fetch).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve as typeof finish;
      }),
  );
  await user.click(screen.getByRole('button', { name: 'Reload data' }));
  expect(screen.getByRole('button', { name: 'Reloading…' })).toBeDisabled();
  finish({ ok: true, json: async () => ({ schema_version: 99 }) });
  await screen.findByText(/Reload failed. Keeping/);
  await user.click(screen.getByRole('button', { name: 'Reload data' }));
  expect(await screen.findByText(/No newer snapshot/)).toBeInTheDocument();
});
it('shows an initial failure in any view and recovers via reload', async () => {
  history.replaceState(null, '', '/?view=compliance');
  vi.mocked(fetch).mockRejectedValueOnce(Error('offline'));
  const user = userEvent.setup();
  render(<App />);
  await screen.findByRole('heading', { name: 'Repository data is unavailable' });
  await user.click(screen.getByRole('button', { name: 'Reload data' }));
  expect(await screen.findByRole('heading', { name: 'VMware', level: 2 })).toBeInTheDocument();
});
it('renders report evidence, keeps opened context and offers manual copy fallback', async () => {
  const user = await start();
  await user.click(tab('Compliance'));
  await user.click(
    screen.getByRole('button', { name: 'View compliance report for ansible.windows' }),
  );
  const dialog = screen.getByRole('dialog');
  expect(within(dialog).getByRole('heading', { name: 'ansible.windows' })).toBeInTheDocument();
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: vi.fn().mockRejectedValue(Error('blocked')) },
  });
  await user.click(within(dialog).getByRole('button', { name: 'Copy results & fixes' }));
  const field = await within(dialog).findByLabelText('Results and fixes (Markdown)');
  expect((field as HTMLTextAreaElement).value).toContain(
    '# Compliance results: ansible-collections/ansible.windows',
  );
  expect(field).toHaveFocus();
  await user.click(within(dialog).getByRole('button', { name: 'Close report' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: 'View compliance report for ansible.windows' }),
  ).toHaveFocus();
});
it('renders floating and inline details with tab keyboard navigation', async () => {
  const user = await start();
  await user.click(screen.getByRole('button', { name: 'Switch to tile layout' }));
  await user.click(screen.getAllByText('Repository details', { selector: 'summary' })[0]);
  const dialog = screen.getByRole('dialog');
  await user.click(within(dialog).getByRole('tab', { name: 'Activity' }));
  expect(within(dialog).getByRole('heading', { name: 'Main Contributors' })).toBeVisible();
  await user.click(within(dialog).getByRole('button', { name: 'Show in tile' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  const sheet = document.querySelector('.inline-details-sheet')!;
  expect(sheet).toBeInTheDocument();
  const actions = within(sheet as HTMLElement).getByRole('tab', { name: 'Actions' });
  actions.focus();
  await user.keyboard('{ArrowRight}');
  expect(within(sheet as HTMLElement).getByRole('tab', { name: 'Core' })).toHaveFocus();
  await user.keyboard('{Escape}');
  expect(document.querySelector('.inline-details-sheet')).toBeNull();
});
it('restores a saved tile layout, theme and direct compliance link', async () => {
  localStorage.setItem('eco-layout', 'tiles');
  localStorage.setItem('eco-theme', 'dark');
  history.replaceState(null, '', '/?view=compliance');
  await start();
  expect(screen.getByRole('heading', { level: 1, name: 'Compliance' })).toBeInTheDocument();
  expect(document.documentElement.dataset.layout).toBe('tiles');
  expect(screen.getByRole('button', { name: 'Switch to light mode' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});
it('updates theme and clears a removed contributor on snapshot reload', async () => {
  const user = await start();
  await user.click(screen.getByRole('button', { name: 'Switch to dark mode' }));
  expect(localStorage.getItem('eco-theme')).toBe('dark');
  await user.selectOptions(screen.getByLabelText('Filter by contributor'), 'mikemorency');
  const next = data();
  next.repositories.forEach((r) => {
    r.main_contributors.people = r.main_contributors.people.filter(
      (p) => p.login !== 'mikemorency',
    );
  });
  vi.mocked(fetch).mockResolvedValueOnce({ ok: true, json: async () => next } as Response);
  await user.click(screen.getByRole('button', { name: 'Reload data' }));
  await waitFor(() => expect(screen.getByLabelText('Filter by contributor')).toHaveValue(''));
});
it('download exports all collections independently of active filters', async () => {
  const user = await start();
  await user.click(tab('Compliance'));
  await user.selectOptions(screen.getByLabelText('Filter by domain'), 'Microsoft / Windows');
  const create = vi.fn(() => 'blob:report'),
    revoke = vi.fn();
  URL.createObjectURL = create;
  URL.revokeObjectURL = revoke;
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  await user.click(screen.getByText('Download report'));
  await user.click(screen.getByRole('button', { name: 'CSV (.csv)' }));
  expect(create).toHaveBeenCalledOnce();
  expect(screen.getByText(/Download started · 7 repositories/)).toBeInTheDocument();
});
it('escapes repository metadata and never treats a source URL as HTML', async () => {
  const next = data();
  next.repositories[0].display_name = '<script>unsafe</script>';
  next.repositories[0].url = 'javascript:alert(1)';
  vi.mocked(fetch).mockResolvedValueOnce({ ok: true, json: async () => next } as Response);
  await start();
  expect(screen.getByRole('link', { name: '<script>unsafe</script>' })).toHaveAttribute(
    'href',
    '#',
  );
  expect(document.querySelector('script')).toBeNull();
});

it('keeps independent list disclosures and transfers an open repository into tiles', async () => {
  const user = await start();
  const summaries = screen.getAllByText('Repository details', { selector: 'summary' });
  await user.click(summaries[0]);
  await user.click(summaries[1]);
  expect(document.querySelectorAll('details.details[open]')).toHaveLength(2);
  await user.click(screen.getByRole('button', { name: 'Switch to tile layout' }));
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Close repository details' }));
  await user.click(screen.getByRole('button', { name: 'Switch to list layout' }));
  expect(document.querySelectorAll('details.details[open]')).toHaveLength(2);
});
it('older snapshots show unverified compliance and unavailable contributors', async () => {
  vi.mocked(fetch).mockResolvedValueOnce({
    ok: true,
    json: async () => ({
      schema_version: 1,
      generated_at: '2026-01-01',
      repositories: [{ name: 'old', full_name: 'owner/old', url: 'https://github.com/owner/old' }],
    }),
  } as Response);
  const user = userEvent.setup();
  render(<App />);
  await screen.findByRole('heading', { name: 'old' });
  expect(screen.getByRole('button', { name: 'All Repos' })).toBeDisabled();
  await user.click(tab('Compliance'));
  const article = document.querySelector('.compliance-row')!;
  expect(within(article as HTMLElement).getByText('Not verified')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'View compliance report for old' }));
  expect(screen.getByText(/No compliance results in this snapshot/)).toBeInTheDocument();
});
it('copies successfully and ignores completion from a closed report', async () => {
  const user = await start();
  let resolve!: () => void;
  const copy = vi.fn(
    () =>
      new Promise<void>((done) => {
        resolve = done;
      }),
  );
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: copy } });
  await user.click(tab('Compliance'));
  await user.click(
    screen.getByRole('button', { name: 'View compliance report for ansible.windows' }),
  );
  await user.click(screen.getByRole('button', { name: 'Copy results & fixes' }));
  expect(screen.getByRole('button', { name: 'Copy results & fixes' })).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'Close report' }));
  await user.click(screen.getByRole('button', { name: /^View compliance report for azure$/ }));
  resolve();
  await waitFor(() =>
    expect(screen.queryByText('Results and fixes copied as Markdown.')).not.toBeInTheDocument(),
  );
  expect(screen.getByRole('dialog')).toContainElement(
    screen.getByRole('heading', { name: 'azure.azcollection', level: 2 }),
  );
});
it('renders Azure evidence chains and configuration examples as text', async () => {
  const next = data(),
    repo = next.repositories.find((r) => r.name === 'ansible.windows')!;
  const check = repo.compliance.checks[0] as Check;
  check.status = 'fail';
  check.sources = [
    {
      url: 'javascript:alert(1)',
      label: 'pipeline',
      provider: 'azure_pipelines',
      chain_label: 'Azure invocation chain',
      chain: [
        { url: 'https://github.com/example/repo/blob/main/ci.yml', label: 'Template → script' },
      ],
    },
  ] as typeof check.sources;
  check.remediation_plan = {
    file: 'azure-pipelines.yml',
    steps: ['Keep the Windows runner'],
    example: { content: '<script>unsafe</script>' },
    verification: ['Run the affected check'],
    references: [],
  } as typeof check.remediation_plan;
  vi.mocked(fetch).mockResolvedValueOnce({ ok: true, json: async () => next } as Response);
  const user = await start();
  await user.click(tab('Compliance'));
  await user.click(
    screen.getByRole('button', { name: 'View compliance report for ansible.windows' }),
  );
  const dialog = screen.getByRole('dialog');
  const firstRow = within(dialog).getAllByRole('row')[1];
  expect(within(firstRow).getByRole('link', { name: 'Azure source 1' })).toHaveAttribute(
    'href',
    '#',
  );
  await user.click(within(firstRow).getByText('Azure invocation chain'));
  expect(within(firstRow).getByRole('link', { name: 'Template → script' })).toBeVisible();
  await user.click(within(firstRow).getByText('Fix instructions'));
  expect(within(dialog).getByText('<script>unsafe</script>')).toBeVisible();
  expect(dialog.querySelector('script')).toBeNull();
});
it('failed downloads provide recovery feedback and Escape closes the choices', async () => {
  const user = await start();
  await user.click(tab('Compliance'));
  URL.createObjectURL = vi.fn(() => {
    throw Error('unavailable');
  });
  await user.click(screen.getByText('Download report'));
  await user.click(screen.getByRole('button', { name: 'Markdown (.md)' }));
  expect(screen.getByText(/Could not download the report/)).toBeInTheDocument();
  await user.click(screen.getByText('Download report'));
  await user.keyboard('{Escape}');
  expect(screen.getByRole('button', { name: 'CSV (.csv)', hidden: true })).not.toBeVisible();
  expect(screen.getByText('Download report')).toHaveFocus();
});

it('successful copy uses the complete opened results and fixes', async () => {
  const user = await start(),
    copy = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: copy } });
  await user.click(tab('Compliance'));
  await user.click(
    screen.getByRole('button', { name: 'View compliance report for ansible.windows' }),
  );
  await user.click(screen.getByRole('button', { name: 'Copy results & fixes' }));
  expect(await screen.findByText('Results and fixes copied as Markdown.')).toBeInTheDocument();
  expect(copy.mock.calls[0][0]).toContain('| Requirement | Level | Current status | Result |');
  expect(copy.mock.calls[0][0]).toContain('Minimum supported Ansible Core');
});
