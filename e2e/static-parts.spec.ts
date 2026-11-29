import fs from 'node:fs';
import { appReady, expect, onlyIn, test } from './fixtures';

// A static model (adapter static-gltf) has no contract, but if its file carries named parts and a catalogue lists them, a learner can tap a
// part to learn its name, choose it from the list, isolate it and bring everything back, as in any other Explore model. The Bendix S-20
// cutaway stands in for all three Lycoming models: it is the small one, so this stays cheap on a software-rendered CI runner.

onlyIn('phone-390', 'tablet-768');
test.describe.configure({ timeout: 180_000 });
test.afterEach(async ({ page }) => { await page.goto('about:blank').catch(() => undefined); });

const MODEL = 'bendix-s20-magneto';
type Part = { id: string; label: string; group: string };
const catalogue: { parts: Part[]; groups: { id: string; label: string }[] } = JSON.parse(fs.readFileSync(`web/${MODEL}-parts.json`, 'utf8'));

async function openModel(page: import('@playwright/test').Page) {
  await page.goto('/#/explore');
  await appReady(page);
  await page.locator(`button[aria-describedby="capabilities-${MODEL}"]`).click();
  const panel = page.getByRole('complementary', { name: 'Explore controls' });
  const component = panel.getByRole('combobox', { name: 'Component', exact: true });
  await expect(component).toBeVisible({ timeout: 120_000 });
  return { panel, component, card: page.locator('aside[aria-label^="Component information for"]') };
}

test('the gallery tile says how many parts can be named, and the Parts list offers every one by its catalogue name', async ({ page, problems }) => {
  await page.goto('/#/explore');
  await appReady(page);
  await expect(page.locator(`button[aria-describedby="capabilities-${MODEL}"]`)).toBeVisible();
  await expect(page.locator(`#capabilities-${MODEL}`)).toContainText(`${catalogue.parts.length} named parts`);
  const { component } = await openModel(page);
  const offered = await component.locator('option').allTextContents();
  for (const part of catalogue.parts) expect(offered, `${part.label} is offered`).toContain(part.label);
  // This model has no guided tour, so nothing may be drawn for one: no row of chips and no empty bar at the foot of the 3D view.
  await expect(page.getByLabel('Guided model hotspots')).toHaveCount(0);
  await expect(page.locator('div.absolute.inset-x-3.bottom-3.z-20')).toHaveCount(0);
  problems.assertNone();
});

test('a static model that does have a guided tour still shows its hotspot chips', async ({ page, problems }) => {
  await page.goto('/#/explore');
  await appReady(page);
  await page.locator('button[aria-describedby="capabilities-wright-1903-engine"]').click();
  const chips = page.getByLabel('Guided model hotspots');
  await expect(chips).toBeVisible({ timeout: 120_000 });
  await expect(chips.getByRole('button')).toHaveCount(6);
  problems.assertNone();
});

test('tapping the model names the part that was tapped, and the card offers Isolate', async ({ page, problems }) => {
  const { panel, component, card } = await openModel(page);
  const canvas = page.locator('canvas');
  const box = (await canvas.boundingBox())!;
  // The model fills the middle of the canvas; a small deterministic grid finds geometry in both layouts.
  for (const [fx, fy] of [[.5, .5], [.45, .35], [.5, .3], [.55, .4], [.6, .5], [.4, .55], [.4, .65], [.55, .6]]) {
    await page.touchscreen.tap(box.x + box.width * fx, box.y + box.height * fy);
    if (await card.isVisible()) break;
    await page.waitForTimeout(400);
  }
  await expect(card).toBeVisible();
  const picked = (await component.locator('option:checked').textContent())!.trim();
  expect(catalogue.parts.map((part) => part.label), 'the tapped part is one the catalogue names').toContain(picked);
  await expect(card).toContainText(picked);
  await expect(panel.getByRole('button', { name: `Remove ${picked}`, exact: true })).toBeVisible();
  problems.assertNone();
});

test('a part chosen from the list is named and can be isolated; Unisolate and Show all both bring everything back', async ({ page, problems }) => {
  const { panel, component, card } = await openModel(page);
  const target = catalogue.parts.find((part) => part.id.includes('ignition_coil')) ?? catalogue.parts[2];
  await component.selectOption({ label: target.label });
  await expect(card).toBeVisible();
  await expect(card).toContainText(target.label);

  // As in every Explore model, Unisolate shows everything again and closes the card.
  await card.getByRole('button', { name: 'Isolate', exact: true }).click();
  await expect(card.getByRole('button', { name: 'Unisolate', exact: true })).toBeVisible();
  await card.getByRole('button', { name: 'Unisolate', exact: true }).click();
  await expect(card).toHaveCount(0);
  await expect(component).toHaveValue('');

  await component.selectOption({ label: target.label });
  await card.getByRole('button', { name: 'Isolate', exact: true }).click();
  await expect(card.getByRole('button', { name: 'Unisolate', exact: true })).toBeVisible();
  await panel.getByRole('button', { name: 'Show all', exact: true }).click();
  await expect(card).toHaveCount(0);
  await expect(component).toHaveValue('');
  problems.assertNone();
});
