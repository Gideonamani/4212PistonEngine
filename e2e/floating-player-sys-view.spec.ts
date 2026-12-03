import { appReady, expect, onlyIn, test } from './fixtures';

onlyIn('phone-390');

test.afterEach(async ({ page }) => { await page.goto('about:blank').catch(() => undefined); });

test('Explore floating motion player: tucked Sys View drawer selects a system and switches Highlight / X-ray / Isolate', async ({ page, problems }) => {
  test.setTimeout(120_000);
  await page.goto('/#/explore');
  await appReady(page);
  await page.locator('button[aria-describedby="capabilities-two-stroke-cylinder"]').click();
  await expect(page.getByRole('application')).toBeVisible({ timeout: 60_000 });
  const viewer = page.getByRole('region', { name: /Interactive 3D model of/ });
  await expect(viewer.getByRole('status')).toHaveCount(0, { timeout: 90_000 });

  // Hide Explore controls so the floating motion player appears.
  const panel = page.getByRole('complementary', { name: 'Explore controls' });
  await panel.getByRole('button', { name: 'Hide Explore controls' }).click();

  const floatPlayer = page.getByTestId('motion-player-float');
  await expect(floatPlayer).toBeVisible();

  // Always-visible bottom status strip starts tucked showing ALL SYSTEMS and Sys View.
  const sysStrip = floatPlayer.getByRole('button', { name: /Sys View|Tuck/i });
  await expect(sysStrip).toBeVisible();
  await expect(sysStrip).toContainText('ALL SYSTEMS');
  await expect(sysStrip).toContainText('Sys View');
  await expect(sysStrip).toHaveAttribute('aria-expanded', 'false');

  // Unfold Row 4.
  await sysStrip.click();
  await expect(sysStrip).toHaveAttribute('aria-expanded', 'true');
  await expect(sysStrip).toContainText('Tuck');

  // Display view buttons wait until a system is selected.
  const highlightBtn = floatPlayer.getByRole('button', { name: 'Highlight', exact: true });
  const xrayBtn = floatPlayer.getByRole('button', { name: 'X-ray', exact: true });
  const isolateBtn = floatPlayer.getByRole('button', { name: 'Isolate', exact: true });
  await expect(highlightBtn).toBeDisabled();
  await expect(xrayBtn).toBeDisabled();
  await expect(isolateBtn).toBeDisabled();

  // Pick the first real system from the dropdown.
  const sysSelect = floatPlayer.getByRole('combobox', { name: 'Engine system' });
  const firstSystemValue = await sysSelect.locator('option:not([value=""])').first().getAttribute('value');
  expect(firstSystemValue).toBeTruthy();
  await sysSelect.selectOption(firstSystemValue!);

  // Selecting a system immediately activates the default Highlight mode and enables all three view buttons.
  await expect(highlightBtn).toBeEnabled();
  await expect(highlightBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(sysStrip).toContainText('Highlight');

  // Verify there is clear spacing between the view label ("Highlight") and the "Tuck" toggle.
  const spacing = await sysStrip.evaluate((btn) => {
    const viewEl = Array.from(btn.querySelectorAll('span')).find((el) => el.textContent?.trim() === 'Highlight');
    const tuckEl = Array.from(btn.querySelectorAll('span')).find((el) => el.textContent?.trim() === 'Tuck');
    if (!viewEl || !tuckEl) return null;
    return tuckEl.getBoundingClientRect().left - viewEl.getBoundingClientRect().right;
  });
  expect(spacing).not.toBeNull();
  expect(spacing!).toBeGreaterThanOrEqual(8);

  await xrayBtn.click();
  await expect(xrayBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(sysStrip).toContainText('X-ray');

  await isolateBtn.click();
  await expect(isolateBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(sysStrip).toContainText('Isolate');

  // Clearing back to ALL SYSTEMS disables the view buttons; clicking the strip tucks Row 4 away.
  await sysSelect.selectOption('');
  await expect(highlightBtn).toBeDisabled();
  await expect(sysStrip).toContainText('ALL SYSTEMS');
  await sysStrip.click();
  await expect(sysStrip).toHaveAttribute('aria-expanded', 'false');
  await expect(sysStrip).toContainText('Sys View');

  problems.assertNone();
});
