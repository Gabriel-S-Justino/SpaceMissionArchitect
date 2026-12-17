import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const base = new URL(process.env.E2E_URL ?? 'http://127.0.0.1:4173');
base.searchParams.set('webgl2', '');
const out = process.env.CAPTURE_DIR;
if (out) mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 740, height: 270 }, reducedMotion: 'reduce' });
const errors = [];
page.on('pageerror', error => errors.push(error.message));
page.setDefaultTimeout(60000);
const shot = async name => { if (out) await page.screenshot({ path: join(out, name + '.png') }); };
try {
  await page.route('**/api/**', route => route.fulfill({ status: 503 }));
  await page.goto(base.href);
  await page.waitForFunction(() => globalThis.__sceneManager?.status.backend === 'webgl2');
  const scroll = page.getByRole('region', { name: 'Identificação do diretor de missão' });
  await scroll.focus();
  await page.keyboard.press('End');
  await page.waitForFunction(() => document.querySelector('.start-scroll').scrollTop > 0);
  await shot('inicio-rolado');
  await page.setViewportSize({ width: 1150, height: 700 });
  await page.getByTestId('player-name').fill('Equipe de teste');
  await page.getByTestId('start-button').click();
  await page.getByTestId('mission-jupiter-system').click();
  await page.getByTestId('assist-avancado').click();
  await page.getByTestId('confirm-mission').click();
  const advisor = page.getByRole('button', { name: 'Mission Advisor' });
  assert.equal(await advisor.getAttribute('aria-expanded'), 'false');
  await advisor.click();
  await page.waitForFunction(() => document.querySelector('.advisor-speaker img')?.naturalWidth > 0);
  for (const [level, label] of [['avancado', 'Avançado'], ['intermediario', 'Intermediário'], ['iniciante', 'Novato']]) {
    const selector = page.locator('.advisor-panel select').first();
    await selector.selectOption({ label });
    assert.equal(await selector.inputValue(), level);
    await page.getByRole('button', { name: 'Nova pergunta' }).click();
    assert.match(await page.locator('.advisor-panel p').innerText(), /\?$/);
  }
  await page.getByRole('button', { name: 'Histórico' }).click();
  assert.ok(await page.locator('.advisor-history li').count() > 1);
  await shot('mission-advisor');
  await page.getByRole('button', { name: 'Fechar', exact: true }).click();
  await page.waitForFunction(() => globalThis.__sceneManager?.key === 'probe-hangar-jupiter-system' && globalThis.__sceneManager?.controller?.scene.isReady());
  await page.waitForFunction(() => globalThis.__probeHangar?.referenceInfo().loaded);
  await page.waitForFunction(() => globalThis.__probeHangar?.scene.transformNodes
    .filter(node => node.name.endsWith('-fitted-suit')).length === 11);
  await shot('hangar-referencia-juno');
  await page.getByRole('button', { name: 'Visão geral', exact: true }).click();
  await shot('hangar-atual');
  await page.getByTestId('catalog-search').fill('barramento');
  await page.getByTestId('comp-bus-aluminum').click();
  await page.getByTestId('install-btn').click();
  await page.getByTestId('to-vehicle').click();
  const rockets = [['falcon-9', 70], ['falcon-heavy', 70], ['starship', 121], ['soyuz', 46.2], ['new-glenn', 98], ['sls', 98]];
  for (const [id, height] of rockets) {
    await page.getByTestId('vehicle-' + id).click();
    await page.waitForFunction(([id, height]) => {
      const ctrl = globalThis.__sceneManager?.controller;
      return ctrl?.scene.getTransformNodeByName('rocket-' + id) && Math.abs(ctrl.currentHeight() - height) < 0.02;
    }, [id, height]);
    await shot('lancador-' + id);
  }
  assert.deepEqual(errors, []);
  console.log('WebGL 2, rolagem, Lia nos três níveis, 11 NPCs articulados, Juno e seis lançadores: OK.');
} finally {
  await browser.close();
}
