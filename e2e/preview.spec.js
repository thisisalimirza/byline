// @ts-check
const { test, expect } = require('@playwright/test');

// Regression: openPreview() used to read the removed #apiKey input and throw
// "Cannot read properties of null (reading 'value')", so the preview never opened.

const ARTICLE = [
  'TITLE: Heart health tips for busy adults',
  'META: Practical heart health tips for busy adults, from daily walks to better sleep and smarter meals.',
  '',
  '---',
  '',
  '## Start small',
  '',
  'A short daily walk helps your heart.',
  '',
  '## Sleep well',
  '',
  'Good sleep supports healthy blood pressure.',
].join('\n');

const DRAFTS = [{
  id: 1700000000001,
  title: 'Saved draft: sleep and heart health',
  meta: 'How sleep supports heart health.',
  body: '## Why sleep matters\n\nSleep helps regulate blood pressure.',
  topic: 'sleep',
  keyword: 'sleep heart health',
  savedAt: '2026-12-01T12:00:00.000Z',
}];

async function showResultsOnMobile(page) {
  const tab = page.locator('#tabResults');
  if (await tab.isVisible()) await tab.click();
}

test.describe('Article preview', () => {
  let pageErrors;

  test.beforeEach(async ({ page }) => {
    pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));
    // Keep the SEO scoring call local and deterministic.
    await page.route('**/api/seo-score', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ overall: 80, badges: [] }) }));
  });

  test('opens from the Preview button', async ({ page }) => {
    await page.goto('/app');
    await page.waitForLoadState('networkidle');

    // Put a finished article in the final stage and reveal it the way a completed run does.
    await page.evaluate((article) => {
      document.getElementById('out6').textContent = article;
      document.querySelectorAll('.agent-panel.hidden-until-active').forEach((p) => p.classList.remove('hidden-until-active'));
      document.getElementById('previewBtn').classList.add('visible');
    }, ARTICLE);
    await showResultsOnMobile(page);

    await page.locator('#previewBtn').click();

    await expect(page.locator('#previewOverlay')).toHaveClass(/open/);
    await expect(page.locator('#previewTitle')).toHaveText('Heart health tips for busy adults');
    await expect(page.locator('#previewContent')).toContainText('A short daily walk helps your heart.');
    expect(pageErrors, 'Page errors: ' + pageErrors.join(', ')).toHaveLength(0);
  });

  test('opens from a saved draft', async ({ page }) => {
    await page.addInitScript((drafts) => {
      localStorage.setItem('byline_drafts', JSON.stringify(drafts));
    }, DRAFTS);
    await page.goto('/app');
    await page.waitForLoadState('networkidle');
    await showResultsOnMobile(page);

    await page.locator('#draftsDash .draft-card').first().click();

    await expect(page.locator('#previewOverlay')).toHaveClass(/open/);
    await expect(page.locator('#previewTitle')).toHaveText('Saved draft: sleep and heart health');
    await expect(page.locator('#previewContent')).toContainText('Sleep helps regulate blood pressure.');
    expect(pageErrors, 'Page errors: ' + pageErrors.join(', ')).toHaveLength(0);
  });
});
