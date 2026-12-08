import { mkdirSync, existsSync, lstatSync, realpathSync, symlinkSync } from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

// Scope external storage to this launcher and its VibePDF child processes only.
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const root=path.resolve(process.env.VIBEPDF_STORAGE_ROOT || (process.platform==="win32"?"D:/VibePDF":path.join(repo,".vibepdf-local")));
mkdirSync(root,{recursive:true});
if(lstatSync(root).isSymbolicLink()) throw new Error("VibePDF storage root must be a real directory");
const mode=process.argv[2]||"dev";
if(!["dev","build","start","test"].includes(mode)) throw new Error("Use dev, build, start or test");
if(mode==="build"||mode==="start") {
  const {runIsolatedPdf}=await import("./vibepdf-build.mjs");
  process.exitCode=await runIsolatedPdf({repo,root,mode,args:process.argv.slice(3)});
} else {
const tmp=path.join(root,"tmp");mkdirSync(tmp,{recursive:true});
mkdirSync(path.join(root,"tests"),{recursive:true});
const variant=mode==="dev"?"dev":"build";
const external=path.join(root,"caches",`kayaxstudio-${variant}`);
mkdirSync(external,{recursive:true});
const relative=`.next-vibepdf-d-${variant}`,link=path.join(repo,relative);
if(existsSync(link)) {
  if(!lstatSync(link).isSymbolicLink()||realpathSync(link).toLowerCase()!==realpathSync(external).toLowerCase()) throw new Error("VibePDF cache path already exists with another target");
} else symlinkSync(external,link,process.platform==="win32"?"junction":"dir");
// Generated Node transforms execute from D: and still resolve shared dependencies on C:.
const env={...process.env,NODE_PATH:[path.join(repo,"node_modules"),process.env.NODE_PATH].filter(Boolean).join(path.delimiter),TEMP:tmp,TMP:tmp,TMPDIR:tmp,VIBEPDF_ARTIFACT_DIR:path.join(root,"tests"),KAYAX_NEXT_DIST_DIR:relative};
const args=mode==="test"?process.argv.slice(3):[path.join(repo,"node_modules/next/dist/bin/next"),mode,...(mode==="build"?[]:["--hostname","127.0.0.1","--port","3029"]),...process.argv.slice(3)];
if(!args.length) throw new Error("Supply a VibePDF test script");
console.log(`VibePDF ${mode}: cache=${external}, temporary files=${tmp}`);
const child=spawn(process.execPath,args,{cwd:repo,env,stdio:"inherit",windowsHide:true});
child.on("error",error=>{console.error(error.message);process.exitCode=1;});
child.on("exit",code=>{process.exitCode=code??1;});
process.on("SIGINT",()=>child.kill("SIGINT"));
}
