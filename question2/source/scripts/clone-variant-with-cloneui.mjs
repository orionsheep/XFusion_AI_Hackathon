import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const TARGET_URL =
  process.argv[2] ||
  'https://variant.com/shared/aba2edc2-3aa7-47e3-a04e-d55d3c0b3210?t=1779031255993';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const workspaceRoot = path.resolve(scriptDir, '..');
const cloneuiRoot = path.join(workspaceRoot, 'vendor', 'cloneui.app');
const outputDir = path.join(workspaceRoot, 'variant_clone');
const extractionDir = path.join(outputDir, 'extraction');
const workerDir = path.join(cloneuiRoot, 'dist', 'worker');
const chromePath = findChrome();

const cloneuiRequire = createRequire(path.join(cloneuiRoot, 'package.json'));
const { chromium } = cloneuiRequire('playwright');

const extractOptionsBase = {
  includeMediaQueries: true,
  tailwindSnapTolerances: {
    lengths: { '%': 0.05, default: 0.2 },
    colors: 1,
    mediaQuery: 0.5,
    timingFunction: 0.2,
    boxShadow: { default: 0.2 },
  },
  tailwindConfig: { content: [] },
  svgUseHandling: 'replace',
  targetScopeId: 'component',
  globalRuleThreshold: 0.95,
  logLevel: 3,
  tailwindMirrorCssVariables: true,
  tailwindFreezeCssVariables: true,
  tailwindApplyBrowserDefaults: true,
  engineVersion: 'v1',
  minifyCss: false,
  removeComments: true,
  removeInlineStyles: false,
  removeEmptyClasses: false,
  removeAriaAttributes: false,
  removeDataAttributes: false,
  removeEmptyAttributes: false,
  removeUnknownAttributes: false,
};

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

async function main() {
  assertFile(path.join(workerDir, 'index.js'), 'cloneui worker bundle');
  assertFile(path.join(workerDir, 'lightningcss_node.wasm'), 'cloneui lightningcss wasm');
  assertFile(chromePath, 'Chrome executable');

  await fs.rm(outputDir, { recursive: true, force: true });
  await fs.mkdir(extractionDir, { recursive: true });

  const workerServer = await createWorkerServer(workerDir);
  const browser = await chromium.launch({
    executablePath: chromePath,
    headless: true,
    args: ['--disable-dev-shm-usage'],
  });

  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 1200 },
      deviceScaleFactor: 1,
    });
    page.setDefaultTimeout(120_000);
    page.on('console', (message) => {
      const type = message.type();
      if (type === 'error' || type === 'warning') {
        console.log(`[browser:${type}] ${message.text()}`);
      }
    });

    console.log(`Opening ${TARGET_URL}`);
    await page.goto(TARGET_URL, { waitUntil: 'domcontentloaded', timeout: 120_000 });
    await page.waitForLoadState('networkidle', { timeout: 120_000 }).catch(() => {});
    const captureTarget = await findCaptureTarget(page);
    await captureTarget.waitForFunction(() => document.body && document.body.innerText.trim().length > 20);
    await captureTarget.evaluate(() => document.fonts?.ready).catch(() => {});
    await page.waitForTimeout(1500);

    const snapshot = await capturePageSnapshot(captureTarget);
    smoke(snapshot.html.includes(snapshot.uniqueTargetId), 'snapshot contains cloneui target id');
    smoke(snapshot.cssText.length > 1000, 'snapshot collected stylesheet text');
    smoke(snapshot.bodyTextLength > 20, 'snapshot contains visible page text');

    await fs.writeFile(
      path.join(extractionDir, 'snapshot.json'),
      JSON.stringify(
        {
          url: TARGET_URL,
          title: snapshot.title,
          bodyTextLength: snapshot.bodyTextLength,
          cssTextLength: snapshot.cssText.length,
          stylesheetCount: snapshot.stylesheetCount,
          stylesheetFailures: snapshot.stylesheetFailures,
        },
        null,
        2,
      ),
    );

    console.log(`Snapshot: ${snapshot.stylesheetCount} stylesheets, ${snapshot.cssText.length} CSS chars`);
    await captureSourceScreenshots(browser, page, snapshot.url);

    const extractionPage = await browser.newPage();
    await extractionPage.goto(`${workerServer.baseUrl}/index.js`, { waitUntil: 'domcontentloaded' });

    const defaultExtraction = await runCloneUiExtraction(extractionPage, {
      snapshot,
      workerUrl: `${workerServer.baseUrl}/index.js`,
      wasmUrl: `${workerServer.baseUrl}/lightningcss_node.wasm`,
      output: 'default',
    });
    smoke(defaultExtraction.result.html.trim().length > 100, 'cloneui default output has HTML');
    smoke(defaultExtraction.result.css.trim().length > 100, 'cloneui default output has CSS');

    await fs.writeFile(
      path.join(extractionDir, 'cloneui-default.json'),
      JSON.stringify(defaultExtraction, null, 2),
    );

    let tailwindExtraction = null;
    try {
      tailwindExtraction = await runCloneUiExtraction(extractionPage, {
        snapshot,
        workerUrl: `${workerServer.baseUrl}/index.js`,
        wasmUrl: `${workerServer.baseUrl}/lightningcss_node.wasm`,
        output: 'tailwind',
      });
      await fs.writeFile(
        path.join(extractionDir, 'cloneui-tailwind.json'),
        JSON.stringify(tailwindExtraction, null, 2),
      );
      await fs.writeFile(
        path.join(extractionDir, 'tailwind.html'),
        standaloneHtml(tailwindExtraction.result.html, 'tailwind.css', snapshot.url),
      );
      await fs.writeFile(path.join(extractionDir, 'tailwind.css'), tailwindExtraction.result.css);
    } catch (error) {
      await fs.writeFile(
        path.join(extractionDir, 'tailwind-error.txt'),
        error instanceof Error ? `${error.stack || error.message}\n` : `${error}\n`,
      );
      console.warn(`Tailwind extraction failed; default CSS clone is still available: ${error.message}`);
    }
    await extractionPage.close().catch(() => {});

    let html = standaloneHtml(defaultExtraction.result.html, 'styles.css', snapshot.url);
    let css = defaultExtraction.result.css;
    const assetRewrite = await downloadAndRewriteAssets({ html, css, baseUrl: snapshot.url });
    html = assetRewrite.html;
    css = assetRewrite.css;

    await fs.writeFile(path.join(outputDir, 'index.html'), html);
    await fs.writeFile(path.join(outputDir, 'styles.css'), css);
    await fs.writeFile(
      path.join(outputDir, 'metadata.json'),
      JSON.stringify(
        {
          sourceUrl: TARGET_URL,
          generatedAt: new Date().toISOString(),
          tool: 'foreveryh/cloneui.app',
          cloneuiPath: cloneuiRoot,
          capturedUrl: snapshot.url,
          mode: 'Full Page',
          output: 'default CSS',
          downloadedAssets: assetRewrite.downloaded.length,
          failedAssets: assetRewrite.failed,
          tailwindExtraction: tailwindExtraction ? 'ok' : 'failed',
        },
        null,
        2,
      ),
    );

    const verify = await verifyClone(browser, outputDir);
    await fs.writeFile(path.join(outputDir, 'verify.json'), JSON.stringify(verify, null, 2));
    smoke(verify.bodyTextLength > 20, 'local clone has visible text');
    smoke(verify.nodeCount > 20, 'local clone has DOM structure');

    console.log(JSON.stringify(
      {
        outputDir,
        index: path.join(outputDir, 'index.html'),
        sourceScreenshot: path.join(outputDir, 'source-fullpage.png'),
        sourceDesignScreenshot: path.join(outputDir, 'source-design-fullpage.png'),
        cloneScreenshot: path.join(outputDir, 'clone-fullpage.png'),
        cssBytes: Buffer.byteLength(css),
        htmlBytes: Buffer.byteLength(html),
        downloadedAssets: assetRewrite.downloaded.length,
        failedAssets: assetRewrite.failed.length,
        verify,
      },
      null,
      2,
    ));
  } finally {
    await browser.close().catch(() => {});
    await workerServer.close();
  }
}

async function capturePageSnapshot(page) {
  return page.evaluate(async () => {
    const idAttribute = '__cloneui_target_id';
    const uniqueTargetId = `target-${crypto.randomUUID()}`;
    const target = document.documentElement || document.body;
    target.setAttribute(idAttribute, uniqueTargetId);
    const clone = document.documentElement.cloneNode(true);
    target.removeAttribute(idAttribute);

    clone.querySelectorAll('script, style, link').forEach((el) => el.remove());
    clone.querySelector('#worker-proxy-frame')?.remove();
    clone.querySelector('#refactoring-root')?.remove();
    clone.querySelector('#cloneui-canvas')?.remove();

    const stylesheetFailures = [];
    const cssTexts = [];

    function skipUrl(url) {
      return /^(#|data:|mailto:|tel:|javascript:|blob:)/i.test(url.trim());
    }

    function absolutize(url, base) {
      const trimmed = url.trim();
      if (!trimmed || skipUrl(trimmed)) return trimmed;
      if (/^\/\//.test(trimmed)) return `${location.protocol}${trimmed}`;
      try {
        return new URL(trimmed, base || location.href).toString();
      } catch {
        return trimmed;
      }
    }

    function rebaseCssUrls(css, base) {
      return css
        .replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi, (match, quote, rawUrl) => {
          const rebased = absolutize(rawUrl, base);
          if (!rebased || rebased === rawUrl) return match;
          const q = quote || "'";
          return `url(${q}${rebased}${q})`;
        })
        .replace(/@import\s+(url\()?\s*(["'])([^"']+)\2\s*\)?/gi, (match, urlPrefix, quote, rawUrl) => {
          const rebased = absolutize(rawUrl, base);
          if (!rebased || rebased === rawUrl) return match;
          return urlPrefix ? `@import url(${quote}${rebased}${quote})` : `@import ${quote}${rebased}${quote}`;
        });
    }

    function serializeRuleList(ruleList) {
      return Array.from(ruleList)
        .map((rule) => {
          try {
            return rule.cssText || '';
          } catch {
            return '';
          }
        })
        .filter(Boolean)
        .join('\n');
    }

    for (const sheet of Array.from(document.styleSheets)) {
      try {
        if (sheet.href) {
          const response = await fetch(sheet.href);
          if (!response.ok) {
            stylesheetFailures.push({ href: sheet.href, error: `HTTP ${response.status}` });
            continue;
          }
          const text = await response.text();
          cssTexts.push(`/* ${sheet.href} */\n${rebaseCssUrls(text, sheet.href)}`);
        } else if (sheet.cssRules) {
          const owner = sheet.ownerNode;
          const base = owner?.baseURI || location.href;
          const text = serializeRuleList(sheet.cssRules);
          if (text.trim()) cssTexts.push(`/* inline stylesheet */\n${rebaseCssUrls(text, base)}`);
        }
      } catch (error) {
        stylesheetFailures.push({ href: sheet.href || 'inline', error: String(error?.message || error) });
      }
    }

    return {
      html: `<!doctype html>\n${clone.outerHTML}`,
      cssText: cssTexts.join('\n\n'),
      stylesheetCount: cssTexts.length,
      uniqueTargetId,
      title: document.title,
      url: location.href,
      bodyTextLength: document.body?.innerText?.trim().length || 0,
      stylesheetFailures,
    };
  });
}

async function findCaptureTarget(page) {
  const designFrame = await page
    .waitForSelector('iframe[src*="/design/"]', { timeout: 15_000 })
    .then((handle) => handle.contentFrame())
    .catch(() => null);
  if (designFrame) {
    await designFrame.waitForLoadState('domcontentloaded', { timeout: 120_000 }).catch(() => {});
    await designFrame.waitForLoadState('networkidle', { timeout: 120_000 }).catch(() => {});
    console.log(`Capturing iframe ${designFrame.url()}`);
    return designFrame;
  }
  console.log('Capturing top-level document');
  return page;
}

async function captureSourceScreenshots(browser, wrapperPage, designUrl) {
  await wrapperPage.screenshot({
    path: path.join(outputDir, 'source-fullpage.png'),
    fullPage: true,
  });

  const designPage = await browser.newPage({
    viewport: { width: 1440, height: 1200 },
    deviceScaleFactor: 1,
  });
  try {
    await designPage.goto(designUrl, { waitUntil: 'domcontentloaded', timeout: 120_000 });
    await designPage.waitForLoadState('networkidle', { timeout: 120_000 }).catch(() => {});
    await designPage.waitForTimeout(800);
    await designPage.screenshot({
      path: path.join(outputDir, 'source-design-fullpage.png'),
      fullPage: true,
    });
  } finally {
    await designPage.close().catch(() => {});
  }
}

async function runCloneUiExtraction(page, params) {
  const { snapshot, workerUrl, wasmUrl, output } = params;
  console.log(`Running cloneui.app worker in ${output} mode`);
  return page.evaluate(
    async ({ snapshot, workerUrl, wasmUrl, output, extractOptionsBase }) => {
      const workerText = await fetch(workerUrl).then((response) => {
        if (!response.ok) throw new Error(`Could not fetch worker: HTTP ${response.status}`);
        return response.text();
      });
      const worker = new Worker(URL.createObjectURL(new Blob([workerText], { type: 'application/javascript' })));
      const statuses = [];
      const payload = {
        ...extractOptionsBase,
        output,
        html: snapshot.html,
        uniqueTargetId: snapshot.uniqueTargetId,
        cssText: snapshot.cssText,
        stylesheetCount: snapshot.stylesheetCount,
        lightningcssWasmFileUrl: wasmUrl,
        context: 'web',
      };

      return await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          worker.terminate();
          reject(new Error(`cloneui ${output} extraction timed out`));
        }, 180000);

        worker.onmessage = async (event) => {
          const message = event.data;
          if (message.type === 'status-update') {
            statuses.push(message.payload);
            return;
          }
          if (message.type === 'sprite-fetch') {
            const { requestId, url } = message.payload;
            try {
              const text = await fetch(new URL(url, location.href)).then((response) => response.text());
              worker.postMessage({ type: 'sprite-fetch-response', payload: { requestId, text } });
            } catch (error) {
              worker.postMessage({
                type: 'sprite-fetch-response',
                payload: { requestId, error: String(error?.message || error) },
              });
            }
            return;
          }
          if (message.type === 'result') {
            clearTimeout(timeout);
            worker.terminate();
            resolve({ result: message.payload, statuses });
            return;
          }
          if (message.type === 'error') {
            clearTimeout(timeout);
            worker.terminate();
            reject(new Error(message.error?.message || 'cloneui worker error'));
          }
        };

        worker.onerror = (error) => {
          clearTimeout(timeout);
          worker.terminate();
          reject(new Error(error.message || 'cloneui worker script error'));
        };

        worker.postMessage({ type: 'extract-code', payload });
      });
    },
    { snapshot, workerUrl, wasmUrl, output, extractOptionsBase },
  );
}

function standaloneHtml(sourceHtml, cssHref, baseUrl) {
  let html = sourceHtml.trim();
  html = html.replace(/\s*__cloneui_target_id=(["']).*?\1/g, '');
  html = html.replace(/\s*data-__ref=(["']).*?\1/g, '');
  html = absolutizeHtmlAttributes(html, baseUrl);

  const headTags = [
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<link rel="stylesheet" href="./${cssHref}">`,
  ].join('\n    ');

  if (/^<!doctype/i.test(html) || /^<html[\s>]/i.test(html)) {
    if (!/^<!doctype/i.test(html)) html = `<!doctype html>\n${html}`;
    if (/<head[\s>]/i.test(html)) {
      return html.replace(/<head([^>]*)>/i, `<head$1>\n    ${headTags}`);
    }
    return html.replace(/<html([^>]*)>/i, `<html$1>\n<head>\n    ${headTags}\n</head>`);
  }

  return `<!doctype html>
<html lang="en">
<head>
    ${headTags}
    <title>Variant Clone</title>
</head>
<body>
${html}
</body>
</html>
`;
}

function absolutizeHtmlAttributes(html, baseUrl) {
  return html
    .replace(/\s(src|poster)=(")([^"]*)"/gi, (_match, attr, quote, value) => {
      return ` ${attr}=${quote}${safeAbsoluteUrl(value, baseUrl)}${quote}`;
    })
    .replace(/\s(src|poster)=(')([^']*)'/gi, (_match, attr, quote, value) => {
      return ` ${attr}=${quote}${safeAbsoluteUrl(value, baseUrl)}${quote}`;
    })
    .replace(/\ssrcset=(")([^"]*)"/gi, (_match, quote, value) => {
      return ` srcset=${quote}${absolutizeSrcset(value, baseUrl)}${quote}`;
    })
    .replace(/\ssrcset=(')([^']*)'/gi, (_match, quote, value) => {
      return ` srcset=${quote}${absolutizeSrcset(value, baseUrl)}${quote}`;
    });
}

function absolutizeSrcset(value, baseUrl) {
  return value
    .split(',')
    .map((entry) => {
      const trimmed = entry.trim();
      if (!trimmed) return '';
      const [url, ...rest] = trimmed.split(/\s+/);
      return [safeAbsoluteUrl(url, baseUrl), ...rest].join(' ');
    })
    .filter(Boolean)
    .join(', ');
}

async function downloadAndRewriteAssets({ html, css, baseUrl }) {
  const assetDir = path.join(outputDir, 'assets');
  await fs.mkdir(assetDir, { recursive: true });
  const urls = new Set([...collectCssUrls(css, baseUrl), ...collectHtmlAssetUrls(html, baseUrl)]);
  const mapping = new Map();
  const downloaded = [];
  const failed = [];

  for (const url of urls) {
    try {
      const response = await fetch(url, {
        headers: {
          'user-agent': 'Mozilla/5.0 cloneui.app local scraper',
          referer: baseUrl,
        },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const contentType = response.headers.get('content-type') || '';
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.length === 0 || bytes.length > 25 * 1024 * 1024) {
        throw new Error(`Unexpected asset size ${bytes.length}`);
      }
      const filename = assetFilename(url, contentType);
      await fs.writeFile(path.join(assetDir, filename), bytes);
      mapping.set(url, `assets/${filename}`);
      downloaded.push({ url, file: `assets/${filename}`, bytes: bytes.length, contentType });
    } catch (error) {
      failed.push({ url, error: String(error?.message || error) });
    }
  }

  css = css.replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi, (match, quote, rawUrl) => {
    const absolute = safeAbsoluteUrl(rawUrl, baseUrl);
    const local = mapping.get(absolute);
    if (!local) return match;
    const q = quote || "'";
    return `url(${q}${local}${q})`;
  });

  html = html
    .replace(/\s(src|poster)=(")([^"]*)"/gi, (_match, attr, quote, value) => {
      const local = mapping.get(safeAbsoluteUrl(value, baseUrl));
      return ` ${attr}=${quote}${local || value}${quote}`;
    })
    .replace(/\s(src|poster)=(')([^']*)'/gi, (_match, attr, quote, value) => {
      const local = mapping.get(safeAbsoluteUrl(value, baseUrl));
      return ` ${attr}=${quote}${local || value}${quote}`;
    })
    .replace(/\ssrcset=(")([^"]*)"/gi, (_match, quote, value) => {
      return ` srcset=${quote}${rewriteSrcset(value, baseUrl, mapping)}${quote}`;
    })
    .replace(/\ssrcset=(')([^']*)'/gi, (_match, quote, value) => {
      return ` srcset=${quote}${rewriteSrcset(value, baseUrl, mapping)}${quote}`;
    });

  await fs.writeFile(path.join(outputDir, 'assets-manifest.json'), JSON.stringify({ downloaded, failed }, null, 2));
  return { html, css, downloaded, failed };
}

function collectCssUrls(css, baseUrl) {
  const urls = [];
  for (const match of css.matchAll(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi)) {
    const absolute = safeAbsoluteUrl(match[2], baseUrl);
    if (shouldDownloadUrl(absolute)) urls.push(absolute);
  }
  return urls;
}

function collectHtmlAssetUrls(html, baseUrl) {
  const urls = [];
  for (const match of html.matchAll(/\s(?:src|poster)=["']([^"']+)["']/gi)) {
    const absolute = safeAbsoluteUrl(match[1], baseUrl);
    if (shouldDownloadUrl(absolute)) urls.push(absolute);
  }
  for (const match of html.matchAll(/\ssrcset=["']([^"']+)["']/gi)) {
    for (const entry of match[1].split(',')) {
      const [rawUrl] = entry.trim().split(/\s+/);
      const absolute = safeAbsoluteUrl(rawUrl, baseUrl);
      if (shouldDownloadUrl(absolute)) urls.push(absolute);
    }
  }
  return urls;
}

function rewriteSrcset(value, baseUrl, mapping) {
  return value
    .split(',')
    .map((entry) => {
      const trimmed = entry.trim();
      if (!trimmed) return '';
      const [rawUrl, ...rest] = trimmed.split(/\s+/);
      const local = mapping.get(safeAbsoluteUrl(rawUrl, baseUrl));
      return [local || rawUrl, ...rest].join(' ');
    })
    .filter(Boolean)
    .join(', ');
}

function shouldDownloadUrl(url) {
  if (!url || /^(#|data:|mailto:|tel:|javascript:|blob:)/i.test(url)) return false;
  return /^https?:\/\//i.test(url);
}

function safeAbsoluteUrl(rawUrl, baseUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || /^(#|data:|mailto:|tel:|javascript:|blob:)/i.test(trimmed)) return trimmed;
  if (/^\/\//.test(trimmed)) {
    return `https:${trimmed}`;
  }
  try {
    return new URL(trimmed, baseUrl).toString();
  } catch {
    return trimmed;
  }
}

function assetFilename(url, contentType) {
  const parsed = new URL(url);
  const hash = crypto.createHash('sha1').update(url).digest('hex').slice(0, 12);
  const rawBase = path.basename(parsed.pathname).replace(/\.[a-z0-9]+$/i, '') || 'asset';
  const base = rawBase.replace(/[^a-z0-9._-]+/gi, '-').slice(0, 48) || 'asset';
  const ext = extensionFor(url, contentType);
  return `${hash}-${base}${ext}`;
}

function extensionFor(url, contentType) {
  const pathname = new URL(url).pathname;
  const ext = path.extname(pathname);
  if (ext && ext.length <= 8) return ext;
  if (contentType.includes('image/png')) return '.png';
  if (contentType.includes('image/jpeg')) return '.jpg';
  if (contentType.includes('image/webp')) return '.webp';
  if (contentType.includes('image/svg')) return '.svg';
  if (contentType.includes('font/woff2')) return '.woff2';
  if (contentType.includes('font/woff')) return '.woff';
  if (contentType.includes('text/css')) return '.css';
  return '.bin';
}

async function verifyClone(browser, dir) {
  const server = await createStaticServer(dir);
  const page = await browser.newPage({ viewport: { width: 1440, height: 1200 }, deviceScaleFactor: 1 });
  try {
    await page.goto(server.baseUrl, { waitUntil: 'domcontentloaded', timeout: 120_000 });
    await page.waitForLoadState('networkidle', { timeout: 120_000 }).catch(() => {});
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(outputDir, 'clone-fullpage.png'), fullPage: true });
    return await page.evaluate(() => ({
      title: document.title,
      bodyTextLength: document.body?.innerText?.trim().length || 0,
      nodeCount: document.querySelectorAll('*').length,
      completeImages: Array.from(document.images).filter((img) => img.complete && img.naturalWidth > 0).length,
      totalImages: document.images.length,
      bodyBackground: getComputedStyle(document.body).backgroundColor,
    }));
  } finally {
    await page.close().catch(() => {});
    await server.close();
  }
}

async function createWorkerServer(dir) {
  return createStaticServer(dir, '/worker');
}

async function createStaticServer(rootDir, prefix = '') {
  const server = http.createServer(async (req, res) => {
    try {
      const requestUrl = new URL(req.url || '/', 'http://127.0.0.1');
      let pathname = decodeURIComponent(requestUrl.pathname);
      if (prefix) {
        if (!pathname.startsWith(prefix)) {
          res.writeHead(404).end('not found');
          return;
        }
        pathname = pathname.slice(prefix.length) || '/';
      }
      if (pathname === '/') pathname = '/index.html';
      const filePath = path.resolve(rootDir, `.${pathname}`);
      if (!filePath.startsWith(path.resolve(rootDir))) {
        res.writeHead(403).end('forbidden');
        return;
      }
      const body = await fs.readFile(filePath);
      res.writeHead(200, {
        'content-type': contentType(filePath),
        'access-control-allow-origin': '*',
        'cache-control': 'no-store',
      });
      res.end(body);
    } catch {
      res.writeHead(404, { 'access-control-allow-origin': '*' });
      res.end('not found');
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  return {
    baseUrl: `http://127.0.0.1:${address.port}${prefix}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

function contentType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.html') return 'text/html; charset=utf-8';
  if (ext === '.js') return 'application/javascript; charset=utf-8';
  if (ext === '.css') return 'text/css; charset=utf-8';
  if (ext === '.wasm') return 'application/wasm';
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.svg') return 'image/svg+xml';
  if (ext === '.woff2') return 'font/woff2';
  if (ext === '.woff') return 'font/woff';
  if (ext === '.json') return 'application/json; charset=utf-8';
  return 'application/octet-stream';
}

function assertFile(filePath, label) {
  if (!filePath || !fsSync.existsSync(filePath)) {
    throw new Error(`Missing ${label}: ${filePath}`);
  }
}

function smoke(value, message) {
  if (!value) throw new Error(`Smoke check failed: ${message}`);
}

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ].filter(Boolean);
  return candidates.find((candidate) => fsSync.existsSync(candidate));
}
