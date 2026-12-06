import { test, expect } from '@playwright/test';
import fixture from '../../fixtures/dashboard.json' with { type: 'json' };
test.beforeEach(async ({ page }) => {
  await page.route('**/data/status.json?*', (route) => route.fulfill({ json: fixture }));
});
test('shared controls, new issue navigation and reports work at both screen sizes', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Repository overview' })).toBeVisible();
  await page.getByRole('button', { name: 'Switch to tile layout' }).click();
  await page.getByLabel('Filter by domain').selectOption('Microsoft / Windows');
  await page.getByRole('button', { name: 'All Repos', exact: true }).click();
  await page.getByRole('combobox', { name: /^Your name/ }).selectOption('yaish25491');
  await page.getByRole('button', { name: 'Remember & filter' }).click();
  await page
    .getByRole('navigation', { name: 'Dashboard views' })
    .getByRole('button', { name: /Compliance/ })
    .click();
  await expect(page.getByRole('button', { name: 'My Repos' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page
    .getByRole('button', { name: 'View compliance report for ansible.windows', exact: true })
    .click();
  const report = page.getByRole('dialog');
  await expect(report.getByRole('heading', { name: 'ansible.windows' })).toBeVisible();
  await expect(report.getByRole('table')).toContainText('Minimum supported Ansible Core');
  await page.keyboard.press('Escape');
  await expect(report).toBeHidden();
  await page
    .getByRole('navigation', { name: 'Dashboard views' })
    .getByRole('button', { name: /Repositories/ })
    .click();
  await page.locator('summary').filter({ hasText: 'Repository details' }).first().click();
  const details = page.getByRole('dialog');
  await expect(details).toBeVisible();
  const box = await details.boundingBox();
  expect(box!.height).toBeLessThanOrEqual(page.viewportSize()!.height - 30);
  expect(box!.width / box!.height).toBeCloseTo(0.75, 1);
  await details.getByRole('tab', { name: 'Activity' }).click();
  await expect(details.getByRole('heading', { name: 'Main Contributors' })).toBeVisible();
  await details.getByRole('button', { name: 'Show in tile' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const inline = page.locator('.inline-details-sheet');
  await expect(inline).toBeVisible();
  const ibox = await inline.boundingBox();
  expect(ibox!.height).toBeLessThanOrEqual(page.viewportSize()!.height - 30);
  await inline.getByRole('button', { name: 'Close repository details' }).click();
  await page
    .getByRole('navigation', { name: 'Dashboard views' })
    .getByRole('button', { name: /New issues/ })
    .click();
  await expect(page.getByLabel('Filter by triage status')).toHaveValue('all');
  await expect(page.getByRole('button', { name: 'My Repos' })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
    true,
  );
  expect(errors).toEqual([]);
});
test('download contains all in-scope repositories despite filters and keyboard closes menu', async ({
  page,
}) => {
  await page.goto('/?view=compliance');
  await page.getByLabel('Filter by domain').selectOption('Microsoft / Windows');
  await page.getByText('Download report', { exact: true }).click();
  const event = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Markdown (.md)' }).click();
  const download = await event;
  expect(download.suggestedFilename()).toMatch(/^eco-ansible-compliance-.*\.md$/);
  const path = await download.path();
  const { readFile } = await import('node:fs/promises');
  const report = await readFile(path!, 'utf8');
  expect(report).toContain('7 repositories');
  expect(report).toContain('ansible-collections/azure');
  expect(report).not.toContain('ansible/splunk-eda-ta');
  await page.getByText('Download report', { exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'CSV (.csv)' })).toBeHidden();
});
test('theme and layout persist, direct links work and reload only fetches a snapshot', async ({
  page,
}) => {
  await page.goto('/?details=inline');
  await expect(page.getByRole('button', { name: 'In-tile panel' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  await page.getByRole('button', { name: 'Switch to list layout' }).click();
  await page
    .getByRole('navigation', { name: 'Dashboard views' })
    .getByRole('button', { name: /Compliance/ })
    .click();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Compliance', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Switch to light mode' })).toBeVisible();
  await page.getByRole('button', { name: 'Reload data' }).click();
  await expect(page.getByText(/No newer snapshot is published/)).toBeVisible();
  await page.getByText('How to read these results').click();
  await expect(page.getByRole('table', { name: 'Actions statuses' })).toBeVisible();
});

test('production build resolves assets and snapshots beneath the Pages project path', async ({
  page,
}) => {
  const failures: string[] = [];
  page.on('response', (r) => {
    if (r.status() >= 400) failures.push(r.url());
  });
  await page.goto('http://127.0.0.1:8786/eco-ansible-dashboard/?view=compliance');
  await expect(page.getByRole('heading', { name: 'Compliance', exact: true })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'View compliance report for ansible.windows' }),
  ).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.fonts.check('16px "Red Hat Text"'))).toBe(true);
  expect(failures).toEqual([]);
});
