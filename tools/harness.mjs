// Drives the installed Chrome on the real GPU for visual checks and interaction tests.
import puppeteer from 'puppeteer-core';
import { existsSync, mkdirSync } from 'node:fs';

const CANDIDATES = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
].filter(Boolean);

export async function launch({ width = 1600, height = 900, dpr = 1, url = 'http://localhost:5178/?test', out = 'shots' } = {}) {
  const executablePath = CANDIDATES.find((p) => existsSync(p));
  if (!executablePath) throw new Error('Chrome not found; set CHROME_PATH');
  const browser = await puppeteer.launch({
    executablePath, headless: true,
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', '--mute-audio'],
    defaultViewport: { width, height, deviceScaleFactor: dpr },
  });
  const page = await browser.newPage();
  const logs = [];
  page.on('console', (m) => { const t = m.type(); if (t === 'error' || t === 'warn' || t === 'warning') logs.push(t + ': ' + m.text().slice(0, 1500)); });
  page.on('pageerror', (e) => logs.push('pageerror: ' + (e.stack || e.message).slice(0, 1500)));
  await page.goto(url, { waitUntil: 'load' });
  mkdirSync(out, { recursive: true });
  return {
    browser, page, logs,
    ready: (ms = 60000) => page.waitForFunction('window.__micro && window.__micro.ready', { timeout: ms }),
    call: (fn, ...a) => page.evaluate(fn, ...a),
    shot: (name) => page.screenshot({ path: `${out}/${name}.jpg`, type: 'jpeg', quality: 88 }),
    wait: (ms) => new Promise((r) => setTimeout(r, ms)),
    close: () => browser.close(),
  };
}
