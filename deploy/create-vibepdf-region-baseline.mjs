import {readFileSync,writeFileSync,mkdtempSync} from 'node:fs';
import path from 'node:path';
// Isolate the previously reproduced region defects; never modify the live app.
const directory=mkdtempSync('D:/VibePDF/tmp/vibepdf-region-baseline-'),source=path.resolve('app_store/vibepdf');
const imports=(text,special)=>text.replace(/from ["'](\.\/[^"']+)["']/g,(_match,name)=>`from ${JSON.stringify((name==='./design-layout'&&special?path.join(directory,'design-layout.ts'):path.join(source,`${name.slice(2)}.ts`)).replaceAll('\\','/'))}`);
let layout=readFileSync(path.join(source,'design-layout.ts'),'utf8');layout=layout.replace('    changes.push({ action: "add", kind: "rectangle", x: area.x','    if (manifest.scope !== "region") changes.push({ action: "add", kind: "rectangle", x: area.x');
writeFileSync(path.join(directory,'design-layout.ts'),imports(layout));
let engine=readFileSync(path.join(source,'native-engine.ts'),'utf8');assertMatch(engine.includes('      const regionDecorations=new Set<number>();'));
engine=engine.replace(/      const regionDecorations=new Set<number>\(\);[\s\S]*?(?=      \/\/ Capture the current page)/,'').replace('||regionDecorations.has(o.obj)','');
writeFileSync(path.join(directory,'native-engine.ts'),imports(engine,true));writeFileSync(path.join(directory,'README.txt'),'Controlled reproduction of region bugs: omitted region backdrop and absent crossing-object/link guards. All other code and the test plan stay current. This snapshot is not the live application.');
console.log(path.join(directory,'native-engine.ts'));
function assertMatch(value){if(!value)throw new Error('Expected region guard was not found');}
