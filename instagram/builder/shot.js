const { chromium } = require('playwright');
const ids = require(process.argv[2]);
const out = process.argv[3];
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1200, height: 2000 } });
  await p.goto('file://' + process.argv[4]);
  await p.evaluate(() => document.fonts.ready);
  for (const id of ids) await p.locator(`[id="${id}"]`).screenshot({ path: `${out}/${id}.png` });
  await b.close();
})();
