const {build}=require('esbuild');
const {resolve}=require('node:path');
(async()=>{const {outputFiles}=await build({bundle:true,write:false,minify:false,alias:{'@data':resolve('../data')},stdin:{resolveDir:process.cwd(),contents:`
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
globalThis.run=trajectory=>buildTimeline({...input,trajectory});`}}); require('node:vm').runInThisContext(outputFiles[0].text, {filename: 'sma-bundle.js'}); let result={}; for(const trajectory of ['direct','dveega']){let samples=[];for(let i=-6;i<21;i++){let t=performance.now();run(trajectory);if(i>=0)samples.push(performance.now()-t)}samples.sort((a,b)=>a-b);result[trajectory]={samples,mean:samples.reduce((a,b)=>a+b)/samples.length,median:samples[10],p95:samples[19],p99:samples[20]}}console.log(JSON.stringify({version:process.version,results:result},null,2));})().catch(e=>{console.error(e);process.exitCode=1});
