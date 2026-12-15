import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from '@playwright/test';

const root = new URL('../', import.meta.url).pathname.replace(/^\/([A-Z]:)/i, '$1').replaceAll('/', '\\');

async function waitForHealth(url, child, logs) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode != null) throw new Error(`Server exited ${child.exitCode}: ${logs.join('')}`);
    try {
      const response = await fetch(`${url}/health`);
      if (response.ok) return response;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(`Server did not become ready: ${logs.join('')}`);
}

test('Playwright: two browser contexts create, join, and finish a hand without console errors', { timeout: 60_000 }, async t => {
  const port = 33_000 + Math.floor(Math.random() * 20_000);
  const url = `http://127.0.0.1:${port}`;
  const logs = [];
  const child = spawn(process.execPath, ['server/server.js'], {
    cwd: root,
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  child.stdout.on('data', data => logs.push(data.toString()));
  child.stderr.on('data', data => logs.push(data.toString()));
  let browser;
  t.after(async () => {
    await browser?.close();
    child.kill();
  });

  const health = await waitForHealth(url, child, logs);
  assert.equal(health.status, 200);
  browser = await chromium.launch({ headless: true });
  const contextA = await browser.newContext();
  const contextB = await browser.newContext();
  const pageA = await contextA.newPage();
  const pageB = await contextB.newPage();
  const consoleErrors = [];
  const badAssets = [];
  for (const page of [pageA, pageB]) {
    page.on('pageerror', error => consoleErrors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    });
    page.on('response', response => {
      if (response.url().includes('/assets/') && response.status() >= 400) {
        badAssets.push(`${response.status()} ${response.url()}`);
      }
    });
    await page.goto(url);
  }

  await pageA.locator('#playerName').fill('Browser A');
  await pageA.locator('#createRoom').click();
  await pageA.locator('#roomPlayers').selectOption('2');
  await pageA.locator('#confirmCreate').click();
  await pageA.locator('#gameScreen').waitFor({ state: 'visible' });
  const code = await pageA.locator('#roomCode').textContent();
  const playerAId = await pageA.evaluate(() => JSON.parse(localStorage.getItem('royalFeltSession')).playerId);

  await pageB.locator('#playerName').fill('Browser B');
  await pageB.locator('#joinRoom').click();
  await pageB.locator('#joinCode').fill(code);
  await pageB.locator('#confirmJoin').click();
  await pageB.locator('#gameScreen').waitFor({ state: 'visible' });
  const playerBId = await pageB.evaluate(() => JSON.parse(localStorage.getItem('royalFeltSession')).playerId);
  await pageB.locator('#readyButton').click();
  await pageA.locator('#startButton').waitFor({ state: 'visible' });
  await pageA.waitForFunction(() => !document.querySelector('#startButton').disabled);
  await pageA.locator('#startButton').click();
  await pageA.waitForFunction(() => document.querySelector('#stageLabel').textContent === 'PRE-FLOP');
  await pageB.waitForFunction(() => document.querySelector('#stageLabel').textContent === 'PRE-FLOP');
  await pageA.waitForTimeout(1500);

  assert.equal(await pageA.locator(`.seat[data-player-id="${playerAId}"] .seat-card`).count(), 2);
  assert.equal(await pageA.locator(`.seat[data-player-id="${playerBId}"] .seat-card`).first().getAttribute('src'), '/assets/cards/back.svg');
  assert.equal(await pageB.locator(`.seat[data-player-id="${playerBId}"] .seat-card`).count(), 2);
  assert.equal(await pageB.locator(`.seat[data-player-id="${playerAId}"] .seat-card`).first().getAttribute('src'), '/assets/cards/back.svg');

  for (let action = 0; action < 16; action++) {
    const stage = await pageA.locator('#stageLabel').textContent();
    if (stage === 'SHOWDOWN') break;
    const actingPage = await pageA.locator('#foldButton').isEnabled() ? pageA : pageB;
    const version = await pageA.locator('#gameScreen').getAttribute('data-state-version');
    await actingPage.locator('#checkCallButton').click();
    await pageA.waitForFunction(previous => {
      return Number(document.querySelector('#gameScreen').dataset.stateVersion) > Number(previous);
    }, version, { timeout: 5000 });
  }
  await pageA.waitForFunction(() => document.querySelector('#stageLabel').textContent === 'SHOWDOWN', { timeout: 5000 });
  await pageB.waitForFunction(() => document.querySelector('#stageLabel').textContent === 'SHOWDOWN');
  assert.equal((await pageA.locator('#communityCards img:visible').count()), 5);
  await pageA.waitForFunction(id => {
    const image = document.querySelector(`.seat[data-player-id="${id}"] .seat-card`);
    return image && !image.src.endsWith('/assets/cards/back.svg');
  }, playerBId, { timeout: 5000 });
  assert.equal(await pageA.locator(`.seat[data-player-id="${playerBId}"] .seat-card`).first().getAttribute('src') === '/assets/cards/back.svg', false);
  assert.deepEqual(badAssets, []);
  assert.deepEqual(consoleErrors, []);
  await contextA.close();
  await contextB.close();
});
