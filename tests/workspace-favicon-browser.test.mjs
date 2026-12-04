import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const code = ts.transpileModule(readFileSync(new URL('../src/branding/workspaceFavicon.ts', import.meta.url), 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.ESNext },
}).outputText;
const server = createServer((req, res) => {
  if (req.url === '/src/branding/workspaceFavicon.ts') {
    res.setHeader('Content-Type', 'text/javascript'); res.end(code);
  } else {
    res.setHeader('Content-Type', 'text/html');
    res.end('<!doctype html><link rel="icon" type="image/svg+xml" href="/favicon.svg">');
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
let browser;
try {
  console.log('Launching browser for favicon pixel checks');
  browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true, timeout: 60000 });
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.evaluate(async () => {
    const { applyWorkspaceFavicon } = await import('/src/branding/workspaceFavicon.ts');
    window.applyIcon = applyWorkspaceFavicon;
    window.logo = (w, h) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#4b6b40"/></svg>`);
  });

  for (const [width, height, format] of [[240, 60, 'svg'], [60, 240, 'svg'], [80, 80, 'svg'], [240, 60, 'png']]) {
    await page.evaluate(async ({ width, height, format }) => {
      let source = window.logo(width, height);
      if (format === 'png') {
        const canvas = document.createElement('canvas');
        canvas.width = width; canvas.height = height;
        canvas.getContext('2d').fillRect(0, 0, width, height);
        source = canvas.toDataURL();
      }
      window.cleanupIcon = window.applyIcon(source);
    }, { width, height, format });
    await page.waitForFunction(() => document.querySelector('link').href.startsWith('data:image/png'));
    const result = await page.evaluate(async () => {
      const link = document.querySelector('link');
      const image = new Image(); image.src = link.href; await image.decode();
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
      const ctx = canvas.getContext('2d'); ctx.drawImage(image, 0, 0);
      const pixels = ctx.getImageData(0, 0, 64, 64).data;
      let left = 64, top = 64, right = -1, bottom = -1;
      for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
        if (pixels[(y * 64 + x) * 4 + 3]) {
          left = Math.min(left, x); right = Math.max(right, x);
          top = Math.min(top, y); bottom = Math.max(bottom, y);
        }
      }
      return { width: image.naturalWidth, height: image.naturalHeight, left, top, right, bottom, type: link.type, sizes: link.getAttribute('sizes') };
    });
    assert.equal(result.width, 64); assert.equal(result.height, 64);
    assert.equal(result.type, 'image/png'); assert.equal(result.sizes, '64x64');
    assert.equal((result.right - result.left + 1) / (result.bottom - result.top + 1), width / height);
    assert.equal(result.left, 63 - result.right); assert.equal(result.top, 63 - result.bottom);
    await page.evaluate(() => window.cleanupIcon());
    assert.equal(await page.locator('link').getAttribute('href'), '/favicon.svg');
    assert.equal(await page.locator('link').getAttribute('type'), 'image/svg+xml');
    assert.equal(await page.locator('link').getAttribute('sizes'), null);
    console.log(`PASS: ${format} ${width}x${height} preserves ratio, centering, transparency and cleanup`);
  }

  // A failed load retains the default, and a late load cannot overwrite a new brand.
  await page.route('**/missing-logo.png', route => route.abort());
  await page.evaluate(() => { window.cleanupIcon = window.applyIcon('/missing-logo.png'); });
  await page.waitForLoadState('networkidle');
  assert.equal(await page.locator('link').getAttribute('href'), '/favicon.svg');
  await page.evaluate(() => window.cleanupIcon());
  let releaseOldLogo;
  const requested = new Promise(resolve => { releaseOldLogo = resolve; });
  await page.route('**/delayed-logo.svg', route => { releaseOldLogo(route); });
  await page.evaluate(() => { window.cleanupIcon = window.applyIcon('/delayed-logo.svg'); });
  const delayedRoute = await requested;
  await page.evaluate(() => {
    window.cleanupIcon();
    window.cleanupIcon = window.applyIcon(window.logo(80, 80));
  });
  await page.waitForFunction(() => document.querySelector('link').href.startsWith('data:image/png'));
  const current = await page.locator('link').getAttribute('href');
  await delayedRoute.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="60"><rect width="240" height="60" fill="red"/></svg>' });
  await page.waitForLoadState('networkidle');
  assert.equal(await page.locator('link').getAttribute('href'), current);
  await page.evaluate(() => window.cleanupIcon());
  console.log('PASS: failed loads retain default; late previous brand cannot replace current icon');
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
