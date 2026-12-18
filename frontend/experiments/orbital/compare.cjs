// Execute a partir de frontend. O plugin só modifica o bundle de laboratório em memória.
const { build } = require('esbuild');
const { chromium } = require('playwright');
const { readFileSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const { resolve } = require('node:path');
const { tmpdir } = require('node:os');

async function compare() {
  const wasm = resolve(tmpdir(), 'lambert-' + process.pid + '.wasm');
  execFileSync('rustc', ['--target', 'wasm32-unknown-unknown', '--crate-type', 'cdylib',
    '-O', '-C', 'strip=symbols', __dirname + '/core.rs', '-o', wasm]);
  const bytes = [...readFileSync(wasm)];
  require('node:fs').unlinkSync(wasm);
  const browser = await chromium.launch({ executablePath: process.env.E2E_CHROMIUM_PATH || undefined });
  try {
    const page = await browser.newPage();
    for (const mode of ['ts', 'rust']) {
      const { outputFiles } = await build({
        bundle: true, write: false, minify: true, alias: { '@data': resolve('../data') },
        stdin: { resolveDir: process.cwd(), contents: `
          import {getMission} from './src/engine/catalog';
          import {defaultPlan} from './src/engine/rules/mission-profile';
          import {referenceConfig,REFERENCE_ARCHITECTURES as refs} from './src/engine/rules/presets';
          import {validateMission} from './src/engine/rules/validation';
          import {timelineInput} from './src/features/mission-planning/orbitView';
          import {buildTimeline} from './src/engine/orbital-mechanics/missionTrajectory';
          import {jupiterWindow} from './src/engine/orbital-mechanics/orbits';
          const id='jupiter-system', mission=getMission(id), plan=defaultPlan(mission);
          plan.departureDate=jupiterWindow(new Date(plan.departureDate+'T00:00:00Z'),2).nearestWindow.toISOString().slice(0,10);
          const {context}=validateMission({mission,config:referenceConfig(id),plan,vehicleId:refs[id].vehicleId,assistance:'iniciante'});
          const input=timelineInput(mission,plan,context.profile);
          window.${mode}=trajectory=>buildTimeline({...input,trajectory});
        ` },
        plugins: mode === 'ts' ? [] : [{ name: 'rust-root', setup(api) {
          api.onLoad({filter: /[/]kepler\.ts$/}, ({path}) => {
            const code = readFileSync(path, 'utf8');
            const start = code.indexOf('  const y = (z:', code.indexOf('export function lambert('));
            const end = code.indexOf('  const f = 1 - yz', start);
            if (start < 0 || end <= start) throw Error('Verifique a assinatura de Lambert');
            return {loader: 'ts', contents: code.slice(0,start) + `
              const yz = window.solve(n1+n2,A,Math.sqrt(mu)*tof);
              if (!Number.isFinite(yz)) throw Error('Lambert');
            ` + code.slice(end)};
          });
        }}],
      });
      await page.addScriptTag({content: outputFiles[0].text});
    }
    console.log(browser.version(), bytes.length, 'bytes');
    const results = await page.evaluate(async bytes => {
      const {instance} = await WebAssembly.instantiate(new Uint8Array(bytes));
      window.solve = instance.exports.lambert_y;
      const results = {};
      for (const trajectory of ['direct','dveega']) {
        const samples = {ts:[],rust:[]}, last = {};
        for (let i=-6;i<21;i++) {
          for (const mode of i%2 ? ['ts','rust'] : ['rust','ts']) {
            const start=performance.now();
            last[mode]=window[mode](trajectory);
            if (i>=0) samples[mode].push(performance.now()-start);
          }
        }
        const delta = {};
        for (const key of ['ts','rust']) samples[key].sort((a,b)=>a-b);
        const a=last.ts, b=last.rust;
        if (!a.arrival || !b.arrival || a.segments.map(s=>s.id).join()!==b.segments.map(s=>s.id).join()) throw Error('Segmentos divergentes');
        for (const k of Object.keys(a.arrival)) delta[k]=Math.abs(a.arrival[k]-b.arrival[k]);
        delta.departureDv=Math.abs(a.departure.dvMS-b.departure.dvMS);
        results[trajectory]={ts:[samples.ts[10],samples.ts[19]],rust:[samples.rust[10],samples.rust[19]],delta};
      }
      return results;
    },bytes);
    console.log(JSON.stringify(results,null,2));
    for (const {delta:d} of Object.values(results)) {
      if (!(d.t<0.001 && d.periapsisAltM<1 && d.inclinationDeg<1e-5 && d.vInfMS<0.001 && d.departureDv<0.001)) throw Error('Diferença fora da tolerância');
    }
  } finally { await browser.close(); }
}
compare().catch(error => { console.error(error); process.exitCode=1; });
