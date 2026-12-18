/** Teste visual em Chromium: movimento 3D, cancelamento, descarte e preferência de movimento reduzido.
 * Execute após npm run build (Playwright instalado no ambiente de testes). */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { dirname,join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url);
const {chromium}=require('playwright');
const cwd=join(dirname(fileURLToPath(import.meta.url)),'..');
const evidence=join(cwd,'e2e','artifacts','transitions');
mkdirSync(evidence,{recursive:true});
const base=process.env.E2E_URL ?? 'http://127.0.0.1:4181/?webgl2';
const server=process.env.E2E_URL ? null : spawn('npx',['vite','preview','--host','127.0.0.1','--port','4181','--strictPort'],{cwd,stdio:'ignore'});
let browser;
try {
  for(let i=0;i<90;i++) {
    try { if((await fetch(base)).ok) break; } catch { /* servidor iniciando */ }
    if(i===89) throw Error('Servidor de teste indisponível');
    await new Promise(r=>setTimeout(r,500));
  }
  browser=await chromium.launch({
    executablePath:process.env.E2E_CHROMIUM_PATH||undefined,
    args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'],
  });
  const page=await browser.newPage({viewport:{width:1200,height:760},reducedMotion:'no-preference'});
  page.setDefaultTimeout(90000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error' && !/Failed to load resource|\/api\//.test(m.text())) errors.push(m.text());});
  const stable=async key=>{
    await page.waitForFunction(k=>globalThis.__sceneManager?.key===k&&!globalThis.__sceneManager.status.loading,key,{timeout:90000});
    assert.equal(await page.evaluate(()=>globalThis.__sceneManager.engine.scenes.length),1,'cena temporária ou antiga vazou');
  };
  const checkBounds=async(name,bounds,stress=false)=>{
    const result=await page.evaluate(async ({bounds,stress})=>{
      const scene=globalThis.__sceneManager.controller.scene;
      const camera=scene.activeCamera;
      const safe=()=>{const [x,y,z]=camera.position.asArray();return x>=bounds[0]&&x<=bounds[1]&&y>=bounds[2]&&y<=bounds[3]&&z>=bounds[4]&&z<=bounds[5];};
      const original={alpha:camera.alpha,beta:camera.beta,radius:camera.radius};
      const positions=[camera.position.asArray()];
      let ok=safe();
      const nextFrame=()=>new Promise(resolve=>scene.onAfterRenderObservable.addOnce(resolve));
      if(stress){
        for(const [alpha,beta] of [[0,1.32],[Math.PI,1.4],[-Math.PI/2,1.4],[Math.PI/2,0.15]]){
          camera.alpha=alpha;camera.beta=beta;camera.radius=10000;
          await nextFrame();positions.push(camera.position.asArray());ok=ok&&safe();
        }
        Object.assign(camera,original);await nextFrame();ok=ok&&safe();
      }
      return {ok,positions};
    },{bounds,stress});
    assert(result.ok,`${name}: câmera fora dos limites ${JSON.stringify(result.positions)}`);
    console.log(`✓ ${name}: câmera confinada${stress?' após zoom e rotação extremos':''}`);
  };
  const observe=async(kind,name)=>{
    await page.waitForFunction(k=>globalThis.__sceneManager?.transitionInfo?.kind===k,kind);
    await page.waitForFunction(()=>globalThis.__sceneManager.transitionInfo?.phase==='transit');
    const position=()=>page.evaluate(()=>globalThis.__sceneManager.director?.transit.scene.activeCamera.position.asArray());
    const a=await position();
    assert(a?.every(Number.isFinite));
    await page.waitForFunction(a=>{
      const p=globalThis.__sceneManager.director?.transit.scene.activeCamera.position;
      return p && Math.hypot(p.x-a[0],p.y-a[1],p.z-a[2])>1;
    },a);
    await page.screenshot({path:join(evidence,`${name}.png`)});
    console.log(`✓ ${kind}: deslocamento real da câmera em 3D`);
  };
  await page.goto(base);
  await stable('start');
  await page.getByTestId('player-name').fill('Teste Transições');
  await page.getByTestId('start-button').click();
  await page.getByTestId('mission-leo-climate').click();
  await page.getByTestId('assist-iniciante').click();
  await page.getByTestId('confirm-mission').click();
  await observe('arrival','01-chegada');
  await stable('probe-hangar-leo-climate');
  await checkBounds('Hangar da sonda',[-20,20,0,18,-25,25],true);
  await page.getByTestId('apply-suggestion').click();
  await page.getByTestId('to-vehicle').click();
  await observe('corridor','02-corredor');
  await stable('rocket-hangar');
  await checkBounds('Hangar do lançador',[-60,60,0,143,-70,70],true);
  await page.getByTestId('vehicle-starship').click();
  await page.waitForFunction(()=>globalThis.__sceneManager.controller.currentHeight()>100);
  await checkBounds('Starship',[-60,60,0,143,-70,70],true);
  await page.screenshot({path:join(evidence,'02b-starship.png')});
  await page.getByTestId('vehicle-falcon-9').click();
  await page.getByTestId('select-vehicle').click();
  await page.getByTestId('to-planning').click();
  await observe('console','03-controle');
  await stable('orbit-planning');
  await page.getByTestId('to-briefing').click();
  await page.getByTestId('skip-transition').click();
  await stable('briefing-leo-climate');
  await checkBounds('Briefing',[-100,100,0,155,-100,100],true);
  assert.equal(await page.getByTestId('scene-transition').count(),0);
  console.log('✓ Pular percurso limpa a transição e mantém o destino');
  await page.getByTestId('to-launch').click();
  await observe('rollout','04-transporte');
  await page.waitForFunction(()=>globalThis.__sceneManager.key.startsWith('launch-pad-')&&!globalThis.__sceneManager.status.loading);
  assert.equal(await page.evaluate(()=>globalThis.__sceneManager.engine.scenes.length),1);
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.locator('.topbar .stage',{hasText:'Briefing'}).click();
  await stable('briefing-leo-climate');
  assert.equal(await page.getByTestId('scene-transition').count(),0);
  console.log('✓ Movimento reduzido não cria percurso intermediário');
  assert.deepEqual(errors,[]);
  console.log('✓ Nenhum erro de execução ou vazamento de cenas nos percursos verificados');
} finally {
  await browser?.close();
  server?.kill();
}
