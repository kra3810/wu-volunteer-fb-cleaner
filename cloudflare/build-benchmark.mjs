import {readFile,writeFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const dir=dirname(fileURLToPath(import.meta.url)),root=resolve(dir,'..');
const read=f=>readFile(resolve(root,f),'utf8');
const [bench,lite,agent,search,sidebar,ui]=await Promise.all(['ai/benchmark.cjs','ai/lite.js','ai/agent.js','ai/search.js','ai/sidebar.js','ai/benchmark-ui.js'].map(read));
function between(s,a,b){
 const start=s.indexOf(a),end=s.indexOf(b,start+1);
 if(start<0||end<start)throw Error('Benchmark source boundary changed: '+a);
 return s.slice(start,end);
}
let fixture=between(bench,'const json=','function authConfig(');
const actionStart=' vm.createContext(ctx);vm.runInContext(read(\'ai/search.js\'),ctx);';
const actionEnd=' const response=ctx.applyView(action,\'same\');';
fixture=fixture.replace(between(fixture,actionStart,actionEnd),' installView(ctx);\n');
let runner=between(bench,'function setup(c,options){','async function main(){');
runner=runner.replace(between(runner," vm.createContext(ctx);vm.runInContext(read('ai/lite.js'),ctx);"," return {agent:ctx.window.WUAIAgent,requests};"),' installAgent(ctx);\n');
runner=runner.replace('await sleep(wait)','await sleep(wait,options.config?.signal)');
const glue=[
'function installAgent(ctx){const window=ctx.window,globalThis=ctx;\n'+lite+'\nwindow.WUAILite=ctx.WUAILite;\n'+agent+'\n}',
'function installView(ctx){const window=ctx.window,context=ctx.context,viewState=ctx.viewState,byId=ctx.byId,renderTable=()=>{ctx.activeCategoryFilters=activeCategoryFilters;ctx.renderTable()};let activeCategoryFilters=ctx.activeCategoryFilters;\n'+search+'\n'+between(sidebar,'function applyView(','function sourceVersion(')+'\nctx.applyView=applyView;}'
].join('\n');
const bundle=[ui.split('/* CORE */')[0],glue,fixture,runner,ui.split('/* CORE */')[1]].join('\n');
const version=createHash('sha256').update(bundle).digest('hex').slice(0,12);
await writeFile(resolve(dir,'public/ai/benchmark-browser.js'),bundle);
await writeFile(resolve(dir,'public/benchmark.html'),(await read('ai/benchmark.html')).replace('benchmark-browser.js"','benchmark-browser.js?v='+version+'"'));
