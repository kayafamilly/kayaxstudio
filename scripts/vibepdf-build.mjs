import {createRequire} from "node:module";
import {spawn} from "node:child_process";
import {createHash} from "node:crypto";
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync,existsSync,cpSync,readdirSync,symlinkSync,createWriteStream} from "node:fs";
import path from "node:path";

// Build the real VibePDF routes and their shared imports, never other lab routes.
// The snapshot and output stay on D:, without changing the running development app.
export async function runIsolatedPdf({repo,root,mode,args}) {
  for(const file of [".env.local",".env"])if(existsSync(path.join(repo,file)))process.loadEnvFile(path.join(repo,file));
  const tmp=path.join(root,"tmp"),builds=path.join(root,"builds"),current=path.join(builds,"current.json");
  mkdirSync(tmp,{recursive:true});mkdirSync(builds,{recursive:true});
  const env={...process.env,TEMP:tmp,TMP:tmp,TMPDIR:tmp,NODE_PATH:[path.join(repo,"node_modules"),process.env.NODE_PATH].filter(Boolean).join(path.delimiter)};
  delete env.KAYAX_NEXT_DIST_DIR;
  // Keep standalone VibePDF account/quota data off the source checkout.
  env.KAYAX_ACCOUNT_DB_PATH=env.KAYAX_ACCOUNT_DB_PATH?path.resolve(repo,env.KAYAX_ACCOUNT_DB_PATH):path.join(root,"data","accounts.sqlite");
  const next=path.join(repo,"node_modules/next/dist/bin/next");
  async function run(argv,cwd,logPath){
    const log=logPath?createWriteStream(logPath):null;
    return await new Promise((resolve,reject)=>{
      const child=spawn(process.execPath,argv,{cwd,env,stdio:["inherit","pipe","pipe"],windowsHide:true});
      child.stdout.on("data",data=>{process.stdout.write(data);log?.write(data);});
      child.stderr.on("data",data=>{process.stderr.write(data);log?.write(data);});
      const stop=()=>child.kill("SIGINT");process.once("SIGINT",stop);
      child.once("error",error=>{process.removeListener("SIGINT",stop);log?.end();reject(error);});
      child.once("close",code=>{process.removeListener("SIGINT",stop);if(log)log.end(()=>resolve(code??1));else resolve(code??1);});
    });
  }
  if(mode==="start"){
    if(!existsSync(current))throw new Error("Run npm run build:vibepdf first");
    const {directory}=JSON.parse(readFileSync(current,"utf8"));
    if(!path.resolve(directory).startsWith(builds+path.sep)||!existsSync(path.join(directory,".next/BUILD_ID")))throw new Error("Invalid VibePDF production build");
    console.log(`VibePDF production: ${directory}`);
    return run([next,"start","--hostname","127.0.0.1",...(!args.includes("--port")&&!args.includes("-p")?["--port","3029"]:[]),...args],directory);
  }
  const assets=await run([path.join(repo,"scripts/vibepdf-assets.mjs")],repo);
  if(assets!==0)return assets;
  const directory=mkdtempSync(path.join(builds,"production-"));
  // Route collection evaluates shared auth modules. Build against disposable,
  // private databases, never the running site's databases from .env.local.
  for(const [key,name]of Object.entries({KAYAX_ACCOUNT_DB_PATH:"accounts",VIBETEST_DB_PATH:"quota",PUBLIC_REVIEWS_DB_PATH:"reviews",KAYAX_ANALYTICS_DB_PATH:"analytics",KAYAX_MANAGEMENT_DB_PATH:"management"}))env[key]=path.join(directory,"build-data",`${name}.sqlite`);
  const require=createRequire(path.join(repo,"package.json")),ts=require("typescript"),files=new Map();
  function include(relative){
    const absolute=path.resolve(repo,relative);relative=path.relative(repo,absolute);
    if(relative.startsWith("..")||path.isAbsolute(relative))throw new Error(`Import outside source workspace: ${relative}`);
    if(files.has(relative))return;
    const bytes=readFileSync(absolute);files.set(relative,createHash("sha256").update(bytes).digest("hex"));
    const target=path.join(directory,relative);mkdirSync(path.dirname(target),{recursive:true});writeFileSync(target,bytes);
    if(!/\.[cm]?[jt]sx?$/.test(relative))return;
    for(const item of ts.preProcessFile(bytes.toString("utf8"),true,true).importedFiles){
      const spec=item.fileName;if(!spec.startsWith(".")&&!spec.startsWith("@/"))continue;
      const base=spec.startsWith("@/")?path.join(repo,spec.slice(2)):path.resolve(path.dirname(absolute),spec);
      const resolved=[base,...[".ts",".tsx",".js",".mjs",".json","/index.ts","/index.tsx"].map(ext=>base+ext)].find(file=>existsSync(file)&&!readdirSafe(file));
      if(!resolved)throw new Error(`Unresolved local import ${spec} in ${relative}`);
      include(path.relative(repo,resolved));
    }
  }
  function readdirSafe(file){try{readdirSync(file);return true;}catch{return false;}}
  function includeTree(relative){for(const item of readdirSync(path.join(repo,relative),{withFileTypes:true})){const file=path.join(relative,item.name);if(item.isDirectory())includeTree(file);else include(file);}}
  includeTree("app_store/vibepdf");includeTree("app/api/vibepdf");includeTree("app/[locale]/labs/vibepdf");
  include("desktop/engine/anythingpdf/operations.mjs");include("desktop/engine/anythingpdf/operations.d.mts");
  for(const file of ["app/[locale]/layout.tsx","next.config.ts","postcss.config.mjs","tailwind.config.ts"])include(file);
  // Next 16 prefixes path.relative(D:, C:) with './' for its client entries.
  // On different Windows drives that produces './C:/...', not a valid request.
  // Repair only that generated prefix in this snapshot, without changing Next or the site config.
  const configPath=path.join(directory,"next.config.ts");
  const sourceConfig=readFileSync(configPath,"utf8");
  if(!sourceConfig.includes("export default nextConfig;"))throw new Error("VibePDF build config export changed");
  writeFileSync(configPath,sourceConfig.replace("export default nextConfig;",`
nextConfig.experimental = {...nextConfig.experimental, cpus: 1};
nextConfig.webpack = (config) => {
  const originalEntry = config.entry;
  const fix = (value: unknown): unknown => {
    if (typeof value === "string") return value.replace(/^\\.\\/([A-Za-z]:\\/)/, "$1");
    if (Array.isArray(value)) return value.map(fix);
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, fix(entry)]));
    return value;
  };
  config.entry = async () => fix(typeof originalEntry === "function" ? await originalEntry() : originalEntry);
  return config;
};
export default nextConfig;
`));
  cpSync(path.join(repo,"public/vibepdf"),path.join(directory,"public/vibepdf"),{recursive:true});
  if(existsSync(path.join(repo,"public/og.png")))cpSync(path.join(repo,"public/og.png"),path.join(directory,"public/og.png"));
  const pkg=JSON.parse(readFileSync(path.join(repo,"package.json"),"utf8"));
  writeFileSync(path.join(directory,"package.json"),JSON.stringify({name:"vibepdf-production",private:true,version:pkg.version,dependencies:pkg.dependencies,devDependencies:pkg.devDependencies},null,2));
  const config=JSON.parse(readFileSync(path.join(repo,"tsconfig.json"),"utf8"));
  config.include=["next-env.d.ts","**/*.ts","**/*.tsx",".next/types/**/*.ts"];config.exclude=["node_modules"];config.compilerOptions.incremental=false;
  writeFileSync(path.join(directory,"tsconfig.json"),JSON.stringify(config,null,2));
  symlinkSync(path.join(repo,"node_modules"),path.join(directory,"node_modules"),process.platform==="win32"?"junction":"dir");
  // Webpack resolves the shared dependencies across Windows drives; no type errors are skipped.
  console.log(`VibePDF isolated build: ${directory} (${files.size} source files)`);
  const status=await run([next,"build","--webpack",...args],directory,path.join(directory,"build.log"));
  const report={status:status===0?"PASS":"FAIL",directory,createdAt:new Date().toISOString(),exitCode:status,scope:"VibePDF routes and actual transitive shared dependencies; no other lab routes",sourceFiles:Object.fromEntries(files)};
  writeFileSync(path.join(directory,"build-report.json"),JSON.stringify(report,null,2));
  if(status===0)writeFileSync(current,JSON.stringify({directory,createdAt:report.createdAt},null,2));
  return status;
}
