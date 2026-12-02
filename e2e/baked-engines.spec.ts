import fs from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { appReady, expect, onlyIn, test } from './fixtures';

// The two Lycoming engines are baked studies: one GLB with its animation clips inside and a contract that lists them (scripts/bake_web_motion.py in
// lycoming-io320-ttc). Each test opens the engine, checks it opens in Toy plastic, walks every motion the contract declares through the Motion tab's
// pager, checks that the exploded view really spreads the model, taps a part to have it named, and turns on the cycle overlay. Software drawing makes
// each engine a slow test, so they run on two sizes only.

onlyIn('phone-390', 'tablet-768');
test.describe.configure({ timeout: 300_000 });
test.afterEach(async ({ page }) => { await page.goto('about:blank').catch(() => undefined); });

const ENGINES = ['lycoming-io320-b1a', 'lycoming-o320-d2j'];
type Contract = { parts: { id: string; label: string }[]; motions: { id: string; label: string; stages: { label: string }[] }[] };
const contractOf = (id: string): Contract => JSON.parse(fs.readFileSync(`web/${id}-contract.json`, 'utf8'));
// The card's small heading is written in capitals in the page, and a stage-based motion shows its stage as the title, so match the label whole and ignoring case.
const whole = (text: string) => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');

/** The share of the canvas (below the toolbar row) whose pixels differ clearly between two screenshots of it. */
async function changed(page: Page, before: Buffer, after: Buffer) {
  return page.evaluate(async ({ before, after }) => {
    const read = async (png: string) => {
      const image = new Image();
      image.src = `data:image/png;base64,${png}`;
      await image.decode();
      const surface = document.createElement('canvas');
      surface.width = image.width;
      surface.height = image.height;
      const context = surface.getContext('2d')!;
      context.drawImage(image, 0, 0);
      return context.getImageData(0, 0, surface.width, surface.height);
    };
    const [first, second] = [await read(before), await read(after)];
    const from = Math.floor(first.height * 0.2) * first.width * 4;
    let differing = 0;
    for (let at = from; at < first.data.length; at += 4) {
      if (Math.abs(first.data[at] - second.data[at]) + Math.abs(first.data[at + 1] - second.data[at + 1]) + Math.abs(first.data[at + 2] - second.data[at + 2]) > 60) differing += 1;
    }
    return differing / ((first.data.length - from) / 4);
  }, { before: before.toString('base64'), after: after.toString('base64') });
}

for (const id of ENGINES) {
  test(`${id}: every baked motion is offered, the exploded view spreads the model, a tap names a part, the cycle overlay fires 1-3-2-4, and it opens as the toy kit`, async ({ page, problems }) => {
    const contract = contractOf(id);
    // The test pages through every motion the contract declares, so its budget grows with them: the 11-motion IO-320-B1A needs
    // more than the 6-motion O-320-D2J under software drawing in CI.
    test.setTimeout(Math.max(300_000, 120_000 + 30_000 * contract.motions.length));
    await page.goto('/#/explore');
    await appReady(page);
    await page.locator(`button[aria-describedby="capabilities-${id}"]`).click();
    const panel = page.getByRole('complementary', { name: 'Explore controls' });
    await expect(panel).toBeVisible({ timeout: 150_000 });
    await expect(page.getByRole('region', { name: /Interactive 3D model of/ }).getByRole('status')).toHaveCount(0, { timeout: 150_000 });

    // The engine opens as the matte plastic kit of its master exports (src/viewer/core/toy-colours.mjs); the Look tab also offers the other two
    // colour treatments, and switching to one plainly repaints the model.
    const canvas = page.locator('canvas').first();
    await panel.getByRole('tab', { name: /^Look/ }).click();
    const treatment = panel.getByLabel('Colour treatment');
    await expect(treatment).toHaveValue('toy');
    await expect(treatment.locator('option')).toHaveText(['Inspection colours', 'Original CAD colours', 'Toy plastic']);
    await page.waitForTimeout(1000);
    const toy = await canvas.screenshot();
    await treatment.selectOption('inspection');
    await page.waitForTimeout(1500);
    const inspection = await canvas.screenshot();
    expect(await changed(page, toy, inspection), 'Inspection colours repaint the toy kit').toBeGreaterThan(0.01);
    await treatment.selectOption('toy');
    await panel.getByRole('tab', { name: /^Motion/ }).click();

    // The pager walks the contract's motions in order, and each page is headed by that motion's label.
    const next = panel.getByRole('button', { name: 'Next animation' });
    for (const [index, motion] of contract.motions.entries()) {
      await expect(panel.getByText(whole(motion.label)).first(), `motion ${index + 1}: ${motion.label}`).toBeVisible();
      if (index < contract.motions.length - 1) await next.click();
    }
    expect(contract.motions.map((motion) => motion.id)).toEqual(expect.arrayContaining(['exploded', 'reassembly']));

    // Back to the exploded page: assembled, then fully apart. Two frames of the assembled model are the control; the apart frame must differ clearly.
    const exploded = contract.motions.findIndex((motion) => motion.id === 'exploded');
    const previous = panel.getByRole('button', { name: 'Previous animation' });
    for (let step = contract.motions.length - 1; step > exploded; step -= 1) await previous.click();
    const progress = panel.getByRole('slider', { name: 'Motion progress' });
    await progress.fill('0');
    await page.waitForTimeout(1500);
    const assembled = await canvas.screenshot();
    await page.waitForTimeout(1000);
    const stillAssembled = await canvas.screenshot();
    await progress.fill('100');
    await expect(panel.getByText('Fully apart', { exact: true }).first()).toBeVisible();
    await page.waitForTimeout(2500);
    const apart = await canvas.screenshot();
    const control = await changed(page, assembled, stillAssembled);
    const pulledApart = await changed(page, assembled, apart);
    expect(control, 'two frames of the assembled model are the same').toBeLessThan(0.005);
    expect(pulledApart, 'fully apart looks clearly different from assembled').toBeGreaterThan(0.03);
    await progress.fill('0');
    await page.waitForTimeout(1500);

    // A tap names a part the contract knows.
    const box = (await canvas.boundingBox())!;
    const card = page.locator('aside[aria-label^="Component information for"]');
    for (const [fx, fy] of [[.5, .5], [.45, .45], [.5, .6], [.55, .55], [.4, .5], [.6, .5], [.5, .4], [.45, .65]]) {
      await page.touchscreen.tap(box.x + box.width * fx, box.y + box.height * fy);
      if (await card.isVisible()) break;
      await page.waitForTimeout(500);
    }
    await expect(card).toBeVisible();
    const labels = contract.parts.map((part) => part.label);
    const named = await card.getAttribute('aria-label');
    expect(labels.some((label) => named?.includes(label)), `"${named}" is a part of the contract`).toBe(true);
    await card.getByRole('button', { name: 'Close component details' }).click();

    // The operating motion offers the cycle overlay. Its firing strip runs in the order the baked clip fires, and at the clip's 0 % cylinder 1
    // is at firing TDC, as the clip shows it (scripts/test_cycle_timing.mjs measures the clip itself). The pane's own slider is cylinder 1's
    // angle in its cycle, so 0° there is its intake TDC.
    for (let step = exploded; step > 0; step -= 1) await previous.click();
    await expect(panel.getByText(whole(contract.motions[0].label)).first()).toBeVisible();
    await progress.fill('0');
    await panel.getByRole('checkbox', { name: 'Multi-cylinder airflow, firing order and Otto cycle' }).click();
    const strip = page.getByRole('radiogroup', { name: 'Firing order cylinder selector' });
    await expect(strip.getByRole('radio')).toHaveText(['1', '3', '2', '4']);
    await expect(strip.getByRole('radio').first()).toHaveAttribute('title', 'Cyl 1: power (360°)');
    await page.getByRole('slider', { name: 'Crank angle' }).fill('0');
    await expect(strip.getByRole('radio').first()).toHaveAttribute('title', 'Cyl 1: intake (0°)');
    problems.assertNone();
  });
}
