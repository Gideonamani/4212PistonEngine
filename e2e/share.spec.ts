import { appReady, expect, expectNoHorizontalOverflow, test } from './fixtures';

// Sharing (issues #152, #153): a model's address follows the open model, "Share this view" makes a link that opens the same view for
// someone else, and the lesson and course share buttons link to their share pages, which send the visitor back to the same screen.

const SHARED = 'v=1&part=PistonBody,WristPin&focus=xray&cut=x&pos=40&flip=0&look=cad&cam=0.3,0.2,0.4,0,0.05,0';

test.describe('Sharing', () => {
  test('a shared view link opens the model as it was shared, and sharing it again gives the same view', async ({ page, problems }) => {
    await page.goto(`/s/model/two-stroke-cylinder/?${SHARED}`);
    // The share page hands over to the app, which keeps only the model in its address once the view is on.
    await expect(page).toHaveURL(/#\/explore\?model=two-stroke-cylinder$/);
    await appReady(page);
    await expect(page.getByText('2 parts selected')).toBeVisible({ timeout: 60_000 });
    await expect(page.getByRole('button', { name: 'X-ray' })).toHaveAttribute('aria-pressed', 'true');

    const share = page.getByRole('button', { name: 'Share this view' });
    await share.click();
    const dialog = page.getByRole('dialog', { name: 'Share this view' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Copy link' })).toBeFocused();
    const link = new URL(await dialog.getByTestId('share-link').inputValue());
    expect(link.pathname).toMatch(/\/s\/model\/two-stroke-cylinder\/$/);
    const sent = new URLSearchParams(SHARED);
    for (const key of ['part', 'focus', 'cut', 'pos', 'flip', 'look']) expect(link.searchParams.get(key), key).toBe(sent.get(key));
    expect(link.searchParams.get('cam')?.split(',').map(Number)).toEqual(sent.get('cam')!.split(',').map(Number));
    await expectNoHorizontalOverflow(page);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(share).toBeFocused();
    problems.assertNone();
  });

  test('a link whose parts the model no longer has says so and shows the rest', async ({ page, problems }) => {
    await page.goto('/#/explore?model=two-stroke-cylinder&v=1&part=PistonBody,NoSuchPart');
    await appReady(page);
    await expect(page.getByText('This model has changed since the link was made, so 1 selected part could not be shown.')).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText('Port-timing 2-stroke piston', { exact: false }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Dismiss' }).click();
    await expect(page.getByText('This model has changed since the link was made', { exact: false })).toHaveCount(0);
    problems.assertNone();
  });

  test('the address follows the open model, so a reload or a copied address opens it again', async ({ page, problems }, testInfo) => {
    test.skip(testInfo.project.name !== 'tablet-768', 'one width is enough');
    await page.goto('/#/explore');
    await appReady(page);
    await page.locator('button[aria-describedby="capabilities-two-stroke-cylinder"]').click();
    await expect(page).toHaveURL(/#\/explore\?model=two-stroke-cylinder$/);
    await page.reload();
    await appReady(page);
    await expect(page.getByRole('region', { name: /Interactive 3D model of the 2-stroke/ })).toBeVisible();
    await page.getByRole('button', { name: '3D Explore' }).first().click();
    await expect(page).toHaveURL(/#\/explore$/);
    problems.assertNone();
  });

  test.describe('without loading models', () => {
    test.beforeEach(async ({ page }) => { await page.route(/\.glb(\.gz)?(\?.*)?$/, (route) => route.abort()); });

    test('a lesson shares its share page, at the step on screen, and that page opens the same step', async ({ page, problems }) => {
      await page.goto('/#/learn/history-and-fundamentals/history-mechanical-engines/step/3');
      await appReady(page);
      await page.getByRole('button', { name: 'Share this lesson' }).click();
      const dialog = page.getByRole('dialog', { name: 'Share this lesson' });
      await expect(dialog).toContainText('step 3 of');
      const link = await dialog.getByTestId('share-link').inputValue();
      expect(link).toMatch(/\/s\/learn\/history-and-fundamentals\/history-mechanical-engines\/\?step=3$/);
      await expectNoHorizontalOverflow(page);
      await page.goto(link);
      await expect(page).toHaveURL(/#\/learn\/history-and-fundamentals\/history-mechanical-engines\/step\/3$/);
      problems.assertNone();
    });

    test('a course shares its share page, which opens the course', async ({ page, problems }) => {
      await page.goto('/#/learn/fundamentals-and-classification');
      await appReady(page);
      await page.getByRole('button', { name: 'Share this course' }).click();
      const link = await page.getByRole('dialog', { name: 'Share this course' }).getByTestId('share-link').inputValue();
      expect(link).toMatch(/\/s\/learn\/fundamentals-and-classification\/$/);
      await page.goto(link);
      await expect(page).toHaveURL(/#\/learn\/fundamentals-and-classification$/);
      problems.assertNone();
    });

    test('a share page carries the preview a chat app shows', async ({ request }, testInfo) => {
      test.skip(testInfo.project.name !== 'tablet-768', 'one width is enough');
      // What a link-preview crawler reads: the page as served, with no script run.
      const html = await (await request.get('/s/model/lycoming-io320-b1a/')).text();
      expect(html).toContain('<meta property="og:title" content="Lycoming IO-320-B1A engine" />');
      expect(html).toMatch(/<meta property="og:image" content="https:\/\/[^"]+\/share-cards\/model-lycoming-io320-b1a\.jpg" \/>/);
      expect(html).toContain('<meta name="twitter:card" content="summary_large_image" />');
    });
  });
});
