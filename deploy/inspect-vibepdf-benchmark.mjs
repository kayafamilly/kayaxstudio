import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{createCanvas,DOMMatrix,Path2D,ImageData}=require('@napi-rs/canvas');
Object.assign(globalThis,{DOMMatrix,Path2D,ImageData});
const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');
const root=JSON.parse(readFileSync('D:/VibePDF/benchmarks/latest-review.json')).directory,protocol=JSON.parse(readFileSync(path.join(root,'protocol.json'))),results=[];
const norm=s=>s.toLowerCase().replace(/\s+/g,'');
const render=process.argv.includes('--render'),args=process.argv.slice(2).filter(arg=>arg!=='--render');
const files=args.length?args:readdirSync(root).filter(f=>f.endsWith('.pdf')).map(f=>path.join(root,f));
for(const file of files){const pdf=await getDocument({data:new Uint8Array(readFileSync(file)),isEvalSupported:false,standardFontDataUrl:path.resolve('node_modules/pdfjs-dist/standard_fonts').replaceAll('\\','/')+'/'}).promise,items=[];try{for(let page=1;page<=pdf.numPages;page++){const p=await pdf.getPage(page);for(const i of(await p.getTextContent()).items)if(i.str)items.push({page,text:i.str,x:i.transform[4],y:i.transform[5],width:i.width,height:i.height});if(render){const viewport=p.getViewport({scale:1.5}),canvas=createCanvas(Math.ceil(viewport.width),Math.ceil(viewport.height));await p.render({canvasContext:canvas.getContext('2d'),viewport}).promise;writeFileSync(file+`.pdfjs-${page}.png`,canvas.toBuffer('image/png'));}}const text=items.map(i=>i.text).join(' ');writeFileSync(file+'.txt',text);results.push({file,pages:pdf.numPages,retained:protocol.facts.filter(f=>norm(text).includes(norm(f.text))).map(f=>f.id),missing:protocol.facts.filter(f=>!norm(text).includes(norm(f.text))).map(f=>({id:f.id,text:f.text})),siretPresent:/SIRET|12345678900011/i.test(text),items});}finally{await pdf.destroy();}}
writeFileSync(path.join(root,'independent-text-inspection.json'),JSON.stringify(results,null,2));console.log(JSON.stringify(results.map(({items,...r})=>r),null,2));

