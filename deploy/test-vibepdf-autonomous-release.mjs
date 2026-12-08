import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdtempSync,writeFileSync} from "node:fs";
import path from "node:path";
import os from "node:os";
const directory=mkdtempSync(path.join(os.tmpdir(),"vibepdf-autonomous-release-")),results=[];
const source=name=>["--conditions=react-server","--import","tsx",`deploy/${name}.ts`];
const suites=[
 {name:"typescript",args:["node_modules/typescript/bin/tsc","--project","tsconfig.vibepdf.json","--noEmit"]},
 {name:"eslint",executable:process.env.VIBEPDF_LINT_NODE,args:["node_modules/eslint/bin/eslint.js","app_store/vibepdf","app/api/vibepdf"]},
 ...["test-vibepdf","test-vibepdf-elements","test-vibepdf-agent","test-vibepdf-keys","test-vibepdf-agent-context","test-vibepdf-ocr","test-vibepdf-design","test-vibepdf-canvas","test-vibepdf-artwork","test-vibepdf-design-provider","test-vibepdf-review","test-vibepdf-ocr-lifecycle"].map(name=>({name,args:source(name)})),
 ...["test-vibepdf-browser","test-vibepdf-local-browser","test-vibepdf-signature-browser","test-vibepdf-agent-browser","test-vibepdf-elements-browser"].map(name=>({name,args:[`deploy/${name}.mjs`]})),
 {name:"test-vibepdf-review-browser",args:["--conditions=react-server","--import","tsx","deploy/test-vibepdf-review-browser.mjs"]},
 {name:"autonomous-browser",args:["--conditions=react-server","--import","tsx","deploy/test-vibepdf-autonomous-browser.mjs"]},
 {name:"autonomous-live",args:["--conditions=react-server","--import","tsx","deploy/test-vibepdf-autonomous-browser.mjs","--live"]},
];
assert((await fetch(`${process.env.VIBEPDF_TEST_URL||"http://localhost:3029"}/fr/labs/vibepdf`)).ok,"Start the local VibePDF server first");
console.log("Artifacts",directory);
for(const suite of suites){const started=Date.now(),result=spawnSync(suite.executable||process.execPath,suite.args,{env:process.env,encoding:"utf8",timeout:450000,maxBuffer:16*1024*1024,windowsHide:true});const log=(result.stdout||"")+(result.stderr||"")+(result.error?.message||"");writeFileSync(path.join(directory,`${suite.name}.log`),log);const status=result.status===0&&!result.error?"PASS":"FAIL";results.push({name:suite.name,status,durationMs:Date.now()-started});writeFileSync(path.join(directory,"report.json"),JSON.stringify({total:suites.length,passed:results.filter(r=>r.status==="PASS").length,results,buildScope:"VibePDF only; independent production build reported separately",competitorBenchmark:process.env.VIBEPDF_BENCHMARK_REPORT||"Separate comparative benchmark; internal checks do not establish competitive superiority"},null,2));console.log(`${status} ${results.length}/${suites.length} ${suite.name}`);if(status==="FAIL"){console.error(log);process.exitCode=1;break;}}
