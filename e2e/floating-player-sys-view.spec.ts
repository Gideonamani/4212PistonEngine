import type { Locator } from '@playwright/test';
import { appReady, expect, onlyIn, test } from './fixtures';

/** Sys View's own controls that can be reached right now, under 44 px. (The player's older rows are checked elsewhere.) */
async function smallSysViewTargets(player: Locator) {
  return player.evaluate((root) => [...root.querySelectorAll<HTMLElement>('[aria-label="Display view type"] button, select[aria-label="Engine system"], button[aria-expanded]')]
    .filter((element) => element.getBoundingClientRect().width > 0 && getComputedStyle(element).visibility !== 'hidden')
    .map((element) => ({ name: element.getAttribute('aria-label') || element.innerText.trim(), size: Math.min(element.getBoundingClientRect().width, element.getBoundingClientRect().height) }))
    .filter((target) => target.size < 44));
}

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

  // Always-visible bottom status strip starts tucked showing ALL SYSTEMS, with Sys View as its only control.
  const sysStrip = floatPlayer.getByTestId('sys-view-status');
  const sysToggle = floatPlayer.getByRole('button', { name: /Sys View|Tuck/i });
  await expect(sysStrip).toContainText('ALL SYSTEMS');
  await expect(sysToggle).toHaveText('Sys View');
  await expect(sysToggle).toHaveAttribute('aria-expanded', 'false');

  // The strip stays slim, but the toggle's tap area is the full 44 px, and the tucked drawer's controls are out of reach.
  const stripHeight = await sysStrip.evaluate((el) => el.parentElement!.getBoundingClientRect().height);
  expect(stripHeight).toBeLessThanOrEqual(37);
  const toggleBox = await sysToggle.boundingBox();
  expect(Math.min(toggleBox!.width, toggleBox!.height)).toBeGreaterThanOrEqual(44);
  const floatBox = await floatPlayer.boundingBox();
  expect(toggleBox!.y + toggleBox!.height).toBeLessThanOrEqual(floatBox!.y + floatBox!.height + 0.5);
  await expect(floatPlayer.getByRole('combobox', { name: 'Engine system' })).toBeHidden();
  expect(await smallSysViewTargets(floatPlayer)).toEqual([]);
  expect(await floatPlayer.evaluate((root) => [...root.querySelectorAll('[aria-label="Display view type"] button, select')].filter((el) => getComputedStyle(el).visibility !== 'hidden').length)).toBe(0);

  // Unfold Row 4.
  await sysToggle.click();
  await expect(sysToggle).toHaveAttribute('aria-expanded', 'true');
  await expect(sysToggle).toHaveText('Tuck');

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
  expect(await smallSysViewTargets(floatPlayer)).toEqual([]);

  // Verify there is clear spacing between the view label ("Highlight") and the "Tuck" toggle text.
  const viewRight = await sysStrip.getByText('Highlight', { exact: true }).evaluate((el) => el.getBoundingClientRect().right);
  const tuckLeft = await sysToggle.getByText('Tuck', { exact: true }).evaluate((el) => el.getBoundingClientRect().left);
  expect(tuckLeft - viewRight).toBeGreaterThanOrEqual(8);

  // Choosing the view already shown keeps it, as a radio button would.
  await highlightBtn.click();
  await expect(highlightBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(sysStrip).toContainText('Highlight');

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
  await sysToggle.click();
  await expect(sysToggle).toHaveAttribute('aria-expanded', 'false');
  await expect(sysToggle).toHaveText('Sys View');

  problems.assertNone();
});
