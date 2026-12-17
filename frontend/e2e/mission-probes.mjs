import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const base = new URL(process.env.E2E_URL ?? 'http://127.0.0.1:4178/');
base.searchParams.set('webgl2', '');
const out = process.env.CAPTURE_DIR;
if (out) mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.E2E_BROWSER_CHANNEL || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 760 }, reducedMotion: 'reduce' });
page.setDefaultTimeout(60000);
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const shot = async name => { if (out) await page.screenshot({ path: join(out, name + '.png') }); };

try {
  await page.route('**/api/**', route => route.fulfill({ status: 503 }));
  await page.addInitScript(() => localStorage.setItem('sma.advisor.preferences', JSON.stringify({ level: 'avancado' })));
  await page.goto(base.href);
  await page.getByTestId('player-name').fill('Equipe de teste');
  await page.getByTestId('start-button').click();
  for (const [mission, hull, wings] of [
    ['leo-climate', 'landsat-chamfer', 1], ['lunar-he3', 'lro-rounded', 2], ['jupiter-system', 'juno-hex', 3],
  ].filter(([id]) => !process.env.E2E_HANGAR_MOTION || id === 'jupiter-system')) {
    await page.getByTestId('mission-' + mission).click();
    await page.getByTestId('assist-iniciante').click();
    await page.getByTestId('confirm-mission').click();
    await page.getByTestId('apply-suggestion').click();
    await page.waitForFunction(({ mission, hull, wings }) => {
      const manager = globalThis.__sceneManager;
      if (manager?.key !== 'probe-hangar-' + mission) return false;
      const scene = manager.controller?.scene;
      return scene?.meshes.some(mesh => mesh.name.endsWith(hull + '-body'))
        && scene.transformNodes.filter(node => /-wing\d+$/.test(node.name)).length === wings;
    }, { mission, hull, wings });
    await page.getByTestId('view-deployed').click();
    await page.waitForFunction(() => { const n = globalThis.__probeHangar?.scene.transformNodes.find(n => n.name.includes('-hinge1-0')); return n && Math.abs(n.rotation.z) < 0.01; });
    await shot(mission);
    console.log(mission + ': ' + hull + ', ' + wings + ' asa(s).');
    if (mission !== 'jupiter-system') await page.locator('.stages button').filter({ hasText: /^\s*01\s*Missão$/ }).click();
  }
  await page.waitForFunction(() => {
    const nodes = globalThis.__probeHangar?.scene.transformNodes.filter(node => node.name.endsWith('-fitted-suit'));
    return nodes?.length === 11 && new Set(nodes.map(node => node.metadata.model)).size === 3;
  });
  if (process.env.E2E_HANGAR_MOTION) {
    await page.getByRole('button', { name: 'Visão geral', exact: true }).click();
    await page.waitForFunction(() => globalThis.__probeHangar.wingProgress() === 0);
    const hoist = await page.evaluate(() => globalThis.__probeHangar.scene.getTransformNodeByName('bridge-crane-hoist').position.y);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const wings = page.getByTestId('view-deployed');
    await wings.click();
    await page.waitForFunction(() => globalThis.__probeHangar.wingProgress() > 0.24 && globalThis.__probeHangar.wingProgress() < 0.86);
    await shot('abertura-em-curso');
    await page.waitForFunction(() => globalThis.__probeHangar.wingProgress() === 1, null, { timeout: 90000 });
    await shot('asas-abertas');
    await wings.click();
    await page.waitForFunction(() => globalThis.__probeHangar.wingProgress() > 0.15 && globalThis.__probeHangar.wingProgress() < 0.85);
    await page.waitForFunction(() => globalThis.__probeHangar.wingProgress() === 0, null, { timeout: 90000 });
    assert.ok(await page.evaluate(start => globalThis.__probeHangar.scene.getTransformNodeByName('bridge-crane-hoist').position.y > start + 0.05, hoist));
    await page.evaluate(() => {
      const scene = globalThis.__probeHangar.scene;
      const camera = scene.activeCamera;
      const hook = scene.getTransformNodeByName('bridge-crane-hoist');
      const target = hook.position.clone();
      target.y -= 1.3;
      camera.setTarget(target);
      camera.radius = 12;
      camera.alpha = -0.48;
      camera.beta = 1.27;
    });
    await shot('ponte-rolante');
    console.log('Abertura e recolhimento graduais e içamento da carga confirmados.');
  }
  for (const seed of [11, 31, 59]) {
    await page.evaluate(seed => {
      const scene = globalThis.__probeHangar.scene;
      const crew = scene.transformNodes.find(node => node.metadata?.seed === seed);
      const camera = scene.activeCamera;
      const point = crew.parent.position.clone();
      point.y += 1.19;
      camera.setTarget(point);
      camera.radius = 3.45;
      camera.alpha = crew.parent.rotation.y * -1 + Math.PI / 2;
      camera.beta = 1.46;
    }, seed);
    await shot('tecnico-' + seed);
  }
  assert.deepEqual(errors, []);
  console.log('Equipe: 11 profissionais articulados, três malhas-base e nenhuma exceção na página.');
} finally { await browser.close(); }
