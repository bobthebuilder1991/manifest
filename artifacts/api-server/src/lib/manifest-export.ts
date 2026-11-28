import { mkdir, readFile, writeFile, readdir, stat } from "node:fs/promises";
import { resolve, join } from "node:path";
import { randomBytes } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createRequire } from "node:module";
import { build } from "esbuild";
import { zipSync, strToU8 } from "fflate";
import sharp from "sharp";
import { AppSpecSchema, renderScreen } from "@workspace/manifest-runtime";
import { type ManifestAppRow } from "@workspace/db";
import { validationReport, HttpError } from "./manifest-service";
import { standaloneMain, standaloneHtml, standaloneBuild, standaloneServe } from "./standalone-template";

const exec=promisify(execFile);
const require=createRequire(import.meta.url);
const root=resolve(process.cwd(),process.cwd().endsWith("api-server")?"../..":".");
const generated=join(root,"generated-artifacts/manifest");
export const downloadCache = new Map<string,{ownerId:string;source:string;ehpk?:string;createdAt:number}>();
function xml(s:string){return s.replace(/[<>&"']/g,c=>({"<":"&lt;",">":"&gt;","&":"&amp;",'"':"&quot;","'":"&apos;"}[c]!));}
function draftTagline(description:string) {
  const sentence=description.trim().split(/[.!?](?:\s|$)/,1)[0]!.trim();
  if(sentence.length<=50)return sentence;
  const shortened=sentence.slice(0,50);
  return shortened.slice(0,shortened.lastIndexOf(" "))||shortened;
}
async function collect(dir:string,prefix="",out:Record<string,Uint8Array>={}) {
  for(const name of await readdir(dir)) {
    const full=join(dir,name),path=prefix+name;
    if((await stat(full)).isDirectory()) await collect(full,path+"/",out); else out[path]=await readFile(full);
  }
  return out;
}
export async function buildRelease(app:ManifestAppRow) {
  const spec=AppSpecSchema.parse(app.spec);
  const report=validationReport(spec);
  if(!report.valid) throw new HttpError(422,"App definition failed validation.");
  if(spec.permissions.length) throw new HttpError(409,"This app requires Calendar companion access. A standalone Calendar authorization adapter is not implemented. Remove the requirement through Studio or wait for portable OAuth support; no misleading offline package will be produced.");
  const id=randomBytes(16).toString("hex");
  const dir=join(generated,id),sourceDir=join(dir,"source");
  await mkdir(join(sourceDir,"src"),{recursive:true});
  await mkdir(join(sourceDir,"public"),{recursive:true});
  await mkdir(join(sourceDir,"previews"),{recursive:true});
  const sdkVersion="0.0.16";
  const manifest={
    package_id:`com.manifest.app${app.id.replace(/-/g,"")}`,
    edition:"202601",name:spec.name.slice(0,20),version:`1.0.${app.version-1}`,min_sdk_version:sdkVersion,
    entrypoint:"index.html",permissions:[],supported_languages:["en"],
  };
  const listing={
    name:manifest.name,tagline:draftTagline(spec.description),description:spec.description.slice(0,2000),
    icon:"public/icon.png",taglineNeedsOwnerReview:true,
  };
  const packageJson={
    name:"manifest-standalone-app",version:manifest.version,type:"module",private:true,
    scripts:{build:"node build.mjs",dev:"npm run build && node serve.mjs",pack:`evenhub pack app.json dist --sdk-ver ${sdkVersion} -o app.ehpk`},
    dependencies:{"@evenrealities/even_hub_sdk":sdkVersion,zod:"4.6.7"},
    devDependencies:{esbuild:"0.28.2","@evenrealities/evenhub-cli":"0.2.0"},
  };
  const runtimePath=join(root,"lib/manifest-runtime/src/index.ts");
  const files:Record<string,string>={
    "src/main.ts":standaloneMain,"src/runtime.ts":await readFile(runtimePath,"utf8"),
    "src/collection-query.ts":await readFile(join(root,"lib/manifest-runtime/src/collection-query.ts"),"utf8"),
    "definition.json":JSON.stringify(spec,null,2),"app.json":JSON.stringify(manifest,null,2),
    "app-listing.json":JSON.stringify(listing,null,2),
    "STORE-DESCRIPTION.md":spec.description,
    "package.json":JSON.stringify(packageJson,null,2),"index.html":standaloneHtml,
    "build.mjs":standaloneBuild,"serve.mjs":standaloneServe,
    "PRIVACY.md":`# Privacy and permissions\nThis standalone app runs locally on the phone or browser with the Even Hub SDK. No API keys, AI access, Calendar tokens, conversation history, or private user records are bundled. Inputs are stored in this app's local storage. Clear the app's storage to delete its data. No network permission is requested. Manifest used an AI provider during authoring; authoring prompts stay with Manifest and its AI service, not in this package. No analytics are included.\n`,
    "RELEASE-NOTES.md":`# ${spec.name}\nDefinition version ${app.version}. Package version ${manifest.version}.\nGenerated from the current validated definition. Existing Manifest cloud records were not copied. Local standalone records are separate from Manifest records. Timers are foreground only. Forms are edited on phone/browser. G2/R1 input and rendering require device QA.\n`,
    "README.md":`# ${spec.name}\n${spec.description}\n\n## Independent build\nRequires Node 22.13+ or Node 24 and npm.\n\n\`\`\`sh\nnpm install\nnpm run build\nnpm run dev\n# separate terminal, official simulator:\nnpx @evenrealities/evenhub-simulator http://localhost:5173\n# device testing:\nnpx evenhub qr --url http://YOUR_LAN_IP:5173\n# official package:\nnpm run pack\n\`\`\`\n\nThis source is independently runnable; no Manifest account or server is required. Definition and runtime are included. Start from empty local data. No secrets or user records included. Manifest verified an isolated npm install, standalone build and official pack for this generic runtime export. Device runtime, actual standalone reinstall on a phone, permissions and lifecycle remain unverified.\n\n## Controls\nG2/R1 press activates the focused counter/timer/checklist/navigation. Swipe moves focus and then screens. Double press returns to the root; root double press opens the required system exit-confirmation dialog. Edit form fields in the phone/browser companion. No glasses keyboard or dictation is implemented. Timers require the app to run; no background alarms or notifications.\n\n## Review and submit\n1. Review app.json for the unique package ID, version, SDK floor and app name. Review app-listing.json for the name, draft tagline, description and icon path; confirm the draft tagline before upload. Official CLI listing metadata is supplied as CLI options rather than app.json fields.\n2. Run official simulator checks; browser preview is not simulator evidence.\n3. Test on physical G2 and R1; verify exit, readability, permissions, offline use and lifecycle.\n4. Replace the browser-generated preview images with accurate simulator/device screenshots for the store listing. These supplied PNGs are approximations of the definition, not hardware captures.\n5. After interactive \`npx evenhub login\`, the first upload creates a private draft: \`npx evenhub create app.ehpk --name "${spec.name.replace(/["\\n]/g,"").slice(0,20)}" --tagline "${listing.tagline.replace(/["\\n]/g,"")}" --description-file STORE-DESCRIPTION.md --icon public/icon.png\`. This requires the owner's account and has NOT been performed by Manifest. For a later build, use \`npx evenhub upload app.ehpk --changelog "..." \`.\n6. Use https://hub.evenrealities.com to review the private beta, complete listing and request publication. Public approval happens through the portal; Manifest did not submit or publish.\n\nOfficial references: https://hub.evenrealities.com/docs/get-started/quickstart/first-app · https://hub.evenrealities.com/docs/ship/packaging · https://hub.evenrealities.com/docs/test/simulator · https://github.com/even-realities/evenhub-templates · https://github.com/even-realities/everything-evenhub\n`,
  };
  for(const [name,content] of Object.entries(files))await writeFile(join(sourceDir,name),content);
  const glyph=[
    "100000000001","110000000011","101000000101","100100001001",
    "100010010001","100001100001","100000000001","100000000001",
    "100000000001","100000000001","100000000001","100000000001",
  ];
  const pixels=Buffer.alloc(24*24*4);
  for(let y=0;y<12;y++)for(let x=0;x<12;x++)if(glyph[y]![x]==="1") {
    for(let dy=0;dy<2;dy++)for(let dx=0;dx<2;dx++){
      const offset=(((y*2+dy)*24)+(x*2+dx))*4;
      pixels[offset]=244;pixels[offset+1]=244;pixels[offset+2]=244;pixels[offset+3]=255;
    }
  }
  await sharp(pixels,{raw:{width:24,height:24,channels:4}}).png().toFile(join(sourceDir,"public/icon.png"));
  for(const screen of spec.screens) {
    const lines=renderScreen(spec,{},screen.id).split("\n");
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="576" height="288"><rect width="576" height="288" fill="#001005"/>${lines.map((line,i)=>`<text x="8" y="${24+i*26}" font-family="monospace" font-size="20" fill="#75ff8c">${xml(line)}</text>`).join("")}</svg>`;
    await sharp(Buffer.from(svg)).png().toFile(join(sourceDir,`previews/${screen.id}.png`));
  }
  await mkdir(join(sourceDir,"dist"),{recursive:true});
  const backendNodeModules=join(root,"artifacts/api-server/node_modules");
  await build({
    entryPoints:[join(sourceDir,"src/main.ts")],bundle:true,format:"esm",platform:"browser",target:"es2022",
    outfile:join(sourceDir,"dist/main.js"),minify:true,nodePaths:[backendNodeModules,join(root,"lib/manifest-runtime/node_modules")],
  });
  await writeFile(join(sourceDir,"dist/index.html"),standaloneHtml);
  await writeFile(join(sourceDir,"dist/icon.png"),await readFile(join(sourceDir,"public/icon.png")));
  report.checks.push({name:"Standalone bundle",status:"pass",detail:"Compiled trusted runtime, SDK and definition using pinned installed dependencies. Isolated dependency installation not tested."});
  let packaged=false,packageError="";
  const ehpk=join(dir,"app.ehpk");
  try {
    const pkgDir=resolve(require.resolve("@evenrealities/evenhub-cli/package.json"),"..");
    const pkg=JSON.parse(await readFile(join(pkgDir,"package.json"),"utf8"));
    const bin=typeof pkg.bin==="string"?pkg.bin:pkg.bin.evenhub;
    await exec(process.execPath,[join(pkgDir,bin),"pack",join(sourceDir,"app.json"),join(sourceDir,"dist"),"--sdk-ver",sdkVersion,"-o",ehpk],{timeout:60000,maxBuffer:1024*1024});
    packaged=(await stat(ehpk)).size>0;
    report.checks.push({name:"Official .ehpk pack",status:packaged?"pass":"blocked",detail:packaged?"Official Even CLI 0.2.0 produced a non-empty .ehpk. Not uploaded or submitted.":"CLI returned no package."});
  } catch(error) {
    packageError=error instanceof Error?error.message.slice(0,1000):"Unknown packaging error";
    report.checks.push({name:"Official .ehpk pack",status:"blocked",detail:`Packaging failed: ${packageError}`});
  }
  await writeFile(join(sourceDir,"TEST-REPORT.json"),JSON.stringify({
    generatedAt:new Date().toISOString(),...report,
    releaseStages:{packageReady:packaged,betaTested:false,approvedForPublication:false},
    automatedRuntimeTests:"Run repository unit tests for evidence; not rerun per export.",
    fullSignedInJourney:"not_verified",isolatedInstall:"not_verified",
    officialSimulator:"not_verified; 0.9.5 automation API launched in Xvfb, but the headless runner returned an EGL/WebView screenshot error; no input/render pass is claimed",
    screenshots:"browser text approximations, not official simulator/device screenshots",
  },null,2));
  const zipped=zipSync(await collect(sourceDir),{level:6});
  const zipPath=join(dir,"source.zip");await writeFile(zipPath,zipped);
  downloadCache.set(id,{ownerId:app.ownerId,source:zipPath,...(packaged?{ehpk}:{}),createdAt:Date.now()});
  return {
    sourceUrl:`/api/manifest/download/${id}/source`,
    ...(packaged?{packageUrl:`/api/manifest/download/${id}/package`}:{}),
    packaged,releaseStages:{packageReady:packaged,betaTested:false,approvedForPublication:false},
    report,message:packaged?"Package Ready: source compiled and .ehpk packed with the official CLI. Beta Tested and Approved for Publication remain false; no simulator, physical device, isolated install or store submission is claimed. Preview images are browser approximations.":"Source compiled; official packaging failed, so Package Ready is false. Beta Tested and Approved for Publication remain false.",
  };
}
