import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { cp, mkdir, mkdtemp, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { spawn } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { oneForAllVideoAssetPath } from '../engine/oneforallvideo.mjs';

const testRoot = await realpath(tmpdir());
const temp = await mkdtemp(join(testRoot, 'oneforallvideo-asar-'));
const electronApp=join(temp,'fixture');
await mkdir(electronApp);
await writeFile(join(electronApp,'package.json'),JSON.stringify({name:'oneforallvideo-asar-fixture',type:'module',main:'main.mjs'}));
for(const name of ['oneforallvideo.mjs','voiceme-assets.mjs']) await cp(resolve('engine',name),join(electronApp,name));
await writeFile(join(electronApp,'main.mjs'), `
import { app } from 'electron';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { readdir } from 'node:fs/promises';
import { installOneForAllVideo, launchOneForAllVideo } from './oneforallvideo.mjs';
app.whenReady().then(async()=>{
  const root=process.env.ONEFORALL_ASAR_FOLDER;
  const bundle=JSON.parse(process.env.ONEFORALL_ASAR_BUNDLE);
  await installOneForAllVideo(root,bundle,process.env.ONEFORALL_ASAR_FEED,()=>{});
  const child=await launchOneForAllVideo(root,root,bundle,()=>{});
  await new Promise(resolve => child.on('exit', resolve));
  process.send?.('ASAR verified by Electron and executable spawned');
  const [version] = await readdir(root);
  const originalFs = createRequire(import.meta.url)('original-fs');
  const archive = await originalFs.promises.open(join(root, version, 'resources', 'app.asar'), 'r+');
  try {
    const byte = Buffer.alloc(1);
    await archive.read(byte, 0, 1, 0);
    byte[0] ^= 1;
    await archive.write(byte, 0, 1, 0);
  } finally { await archive.close(); }
  try {
    await launchOneForAllVideo(root,root,bundle,()=>{});
    throw new Error('Modified ASAR was launched');
  } catch (error) {
    if (error.message !== 'VIDEO_RUNTIME_INVALID') throw error;
  }
  process.send?.('Changing an already-verified ASAR invalidates the launch receipt');
  app.quit();
}).catch(error=>{process.send?.(String(error));app.exit(1);});
`);
const files={
  'OneForAllVideo.exe':process.execPath,
  'resources/app.asar':resolve('dist/win-unpacked/resources/app.asar'),
};
const descriptors={};
const paths=new Map();
const bundle={version:'1.0.0',files:{}};
for(const [name,file] of Object.entries(files)){
  const hash=createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  descriptors[name]={size:(await stat(file)).size,sha256:hash.digest('hex')};
  paths.set('/'+oneForAllVideoAssetPath(bundle,name,descriptors[name]),file);
}
bundle.files['runtime.json']=Buffer.from(JSON.stringify(descriptors)).toString('base64');
const server=createServer((req,res)=>{
  const path=paths.get(req.url);
  if(!path) return res.writeHead(404).end();
  createReadStream(path).pipe(res);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
try{
  const env={...process.env,ONEFORALL_ASAR_FOLDER:join(temp,'runtime'),
    ONEFORALL_ASAR_BUNDLE:JSON.stringify(bundle),ONEFORALL_ASAR_FEED:'http://127.0.0.1:'+server.address().port+'/'};
  delete env.ELECTRON_RUN_AS_NODE;
  const child=spawn(resolve('node_modules/electron/dist/electron.exe'),[electronApp,'--user-data-dir='+join(temp,'profile')],{
    env,stdio:['ignore','ignore','pipe','ipc'],windowsHide:true,
  });
  child.stderr.on('data',chunk=>process.stderr.write(chunk));
  const timer=setTimeout(()=>child.kill(),60000);
  const messages=[];
  child.on('message',value=>messages.push(value));
  const code=await new Promise((resolve,reject)=>{child.once('exit',resolve);child.once('error',reject);});
  clearTimeout(timer);
  assert.equal(code,0,messages.join('\n'));
  assert.deepEqual(messages,['ASAR verified by Electron and executable spawned','Changing an already-verified ASAR invalidates the launch receipt']);
  for (const message of messages) console.log(message);
}finally{
  server.closeAllConnections();
  await new Promise(resolve=>server.close(resolve));
  if (dirname(temp) === testRoot) await rm(temp, { recursive: true, force: true });
}
