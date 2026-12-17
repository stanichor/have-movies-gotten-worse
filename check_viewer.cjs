// Optional interaction test and visual export of the generated charts.
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const data = require('./results/have-movies-gotten-worse.json');
const target = process.argv[2] || 'index.html';
const url = target.startsWith('http') ? target : pathToFileURL(target).href;
const number = x => x == null ? '—' : x.toFixed(3);

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    fs.mkdirSync('work', { recursive: true });
    for (const width of [1280, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 950 }, hasTouch: width === 390 });
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      page.setDefaultTimeout(6000);
      await page.route('**/*', r => /^https?:/.test(r.request().url()) &&
        !r.request().url().startsWith(new URL(url).origin + '/') ? r.abort() : r.continue());
      await page.goto(url);
      await page.locator('[data-media-loaded=true]').nth(3).waitFor();
      const plots = page.locator('.release-plot');
      assert.equal(await plots.count(), 4);
      for (const plot of await plots.all()) {
        const kind = await plot.getAttribute('data-media-taste');
        await plot.screenshot({ path: 'work/' + kind + '-' + width + '.png' });
        const summary = plot.locator('.chart-data summary');
        const save = plot.locator('.release-save');
        if (kind !== 'age-groups') {
          await plot.locator('svg[tabindex]').press('ArrowRight');
          await plot.locator('.release-tip').waitFor();
        }
        const pending = page.waitForEvent('download');
        await save.click();
        const file = await pending;
        assert.deepEqual(fs.readFileSync(await file.path()), fs.readFileSync('figures/' + file.suggestedFilename()));
        if (width === 390) await summary.tap();
        else await summary.press('Enter');
        await plot.locator('td').first().waitFor();
        assert.equal(await plot.locator('tbody tr').count(), 71);
        if (kind === 'age-groups') {
          for (const group of data.ageGroups) {
            const label = plot.locator('[data-age-label="' + group.id + '"]');
            if (width === 390) await label.tap();
            else await label.press('Enter');
            for (const relative of [false, true]) {
              await plot.locator('input').setChecked(relative);
              const headers = await plot.locator('th').allTextContents();
              assert.deepEqual(headers.slice(-2), [group.label + ' lower 90% CI', group.label + ' upper 90% CI']);
              const rows = await plot.locator('tbody tr').evaluateAll(rs =>
                rs.map(r => Array.from(r.cells, c => c.textContent)));
              for (const row of rows) {
                const i = +row[0] - 1930;
                assert.deepEqual(row.slice(-2), relative ?
                  [number(group.changeLower[i]), number(group.changeUpper[i])] :
                  [number(group.lower[i]), number(group.upper[i])]);
              }
            }
          }
          await plot.locator('th button').last().click();
          const pendingView = page.waitForEvent('download');
          await save.click();
          assert.equal(await (await pendingView).failure(), null);
          await plot.locator('[aria-pressed=true]').press('Enter');
          assert.equal(await plot.locator('th').count(), 8);
        }
        await summary.press('Space');
        await plot.locator('table').waitFor({ state: 'hidden' });
      }
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.deepEqual(errors, []);
      console.log(width, 'passed');
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
