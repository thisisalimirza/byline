// @ts-check
const { test, expect } = require('@playwright/test');

// Regression: Generate, Revise and Remix read the removed #apiKey input and threw
// "Cannot read properties of null (reading 'value')" before any request went out.
// Since Oct 29 the intended behavior is no own key: the run uses credits through
// /api/start-run and a run token. Every API call here is stubbed, so no credits
// or real generation are used.

const ARTICLE = [
  'TITLE: Heart health tips for busy adults',
  'META: Practical heart health tips for busy adults, from daily walks to better sleep and smarter meals.',
  '',
  '---',
  '',
  '## Start small',
  '',
  'A short daily walk helps your heart.',
].join('\n');

function sse(text) {
  return 'data: ' + JSON.stringify({ type: 'content_block_delta', delta: { text } }) + '\n\ndata: [DONE]\n\n';
}

async function stubApi(page, calls) {
  await page.route('**/api/start-run', (route) => {
    calls.push({ path: 'start-run', body: route.request().postDataJSON() });
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ runToken: 'test-run-token', remaining: 5 }) });
  });
  await page.route('**/api/chat', (route) => {
    calls.push({ path: 'chat', body: route.request().postDataJSON() });
    route.fulfill({ status: 200, contentType: 'text/event-stream', body: sse(ARTICLE) });
  });
  await page.route('**/api/seo-score', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ overall: 80, badges: [] }) }));
  await page.route('**/api/credits**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ valid: true, remaining: 5 }) }));
  await page.route('**/api/track', (route) => route.fulfill({ status: 200, body: '{}' }));
  await page.route('**/api/abort-run', (route) => route.fulfill({ status: 200, body: '{}' }));
}

async function showResultsOnMobile(page) {
  const tab = page.locator('#tabResults');
  if (await tab.isVisible()) await tab.click();
}

async function openPreviewWithArticle(page) {
  await page.evaluate((article) => {
    document.getElementById('out6').textContent = article;
    document.querySelectorAll('.agent-panel.hidden-until-active').forEach((p) => p.classList.remove('hidden-until-active'));
    document.getElementById('previewBtn').classList.add('visible');
  }, ARTICLE);
  await showResultsOnMobile(page);
  await page.locator('#previewBtn').click();
  await expect(page.locator('#previewOverlay')).toHaveClass(/open/);
}

function expectNoOwnKey(calls) {
  for (const c of calls) {
    expect(c.body && c.body.apiKey ? c.body.apiKey : '', c.path + ' sent an own key').toBe('');
  }
}

test.describe('Generate, Revise and Remix without the removed own-key input', () => {
  let pageErrors;
  let calls;

  test.beforeEach(async ({ page }) => {
    pageErrors = [];
    calls = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));
    await page.addInitScript(() => {
      localStorage.setItem('byline_credit_token', 'test-credit-token');
      // A key saved before the own-key input was removed must not break page load.
      localStorage.setItem('byline_own_key', 'sk-ant-legacy-saved-key');
    });
    await stubApi(page, calls);
  });

  test('Generate starts a credit run and sends no own key', async ({ page }) => {
    await page.goto('/app');
    await page.waitForLoadState('networkidle');
    await page.fill('#topic', 'Heart health tips for busy adults');
    await page.fill('#keyword', 'heart health tips');

    await page.locator('#runBtn').click();

    await expect.poll(() => calls.filter((c) => c.path === 'start-run').length).toBeGreaterThan(0);
    await expect.poll(() => calls.filter((c) => c.path === 'chat').length).toBeGreaterThan(0);
    expect(calls.find((c) => c.path === 'start-run').body.creditToken).toBe('test-credit-token');
    for (const c of calls.filter((c) => c.path === 'chat')) expect(c.body.runToken).toBe('test-run-token');
    expectNoOwnKey(calls);
    expect(pageErrors, 'Page errors: ' + pageErrors.join(', ')).toHaveLength(0);
  });

  test('Revise starts a credit run and sends no own key', async ({ page }) => {
    await page.goto('/app');
    await page.waitForLoadState('networkidle');
    await openPreviewWithArticle(page);

    await page.locator('#revisionInput').fill('Make it shorter');
    await page.locator('#revisionBtn').click();

    await expect.poll(() => calls.filter((c) => c.path === 'chat').length).toBeGreaterThan(0);
    expect(calls.some((c) => c.path === 'start-run')).toBe(true);
    expectNoOwnKey(calls);
    expect(pageErrors, 'Page errors: ' + pageErrors.join(', ')).toHaveLength(0);
  });

  test('Remix starts a credit run and sends no own key', async ({ page }) => {
    await page.goto('/app');
    await page.waitForLoadState('networkidle');
    await openPreviewWithArticle(page);

    await page.locator('#remixChip-linkedin').click();

    await expect.poll(() => calls.filter((c) => c.path === 'chat').length).toBeGreaterThan(0);
    expect(calls.some((c) => c.path === 'start-run')).toBe(true);
    expectNoOwnKey(calls);
    expect(pageErrors, 'Page errors: ' + pageErrors.join(', ')).toHaveLength(0);
  });
});
