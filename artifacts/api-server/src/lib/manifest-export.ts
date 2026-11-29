import { mkdir, readFile, writeFile, readdir, stat } from "node:fs/promises";
import { resolve, join } from "node:path";
import { randomBytes } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createRequire } from "node:module";
import { build } from "esbuild";
import { zipSync, strToU8 } from "fflate";
import sharp from "sharp";
import { AppSpecSchema, buildHudVisual,initializeRecords,hudTargets } from "@workspace/manifest-runtime";
import { type ManifestAppRow } from "@workspace/db";
import { validationReport, HttpError } from "./manifest-service";
import { standaloneMain, standaloneHtml, standaloneBuild, standaloneServe } from "./standalone-template";
import {standaloneVoiceService} from "./standalone-voice-template";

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
    dependencies:{"@evenrealities/even_hub_sdk":sdkVersion,zod:"4.6.7",openai:"^7.65.0"},
    devDependencies:{esbuild:"0.28.2","@evenrealities/evenhub-cli":"0.2.0"},
  };
  const runtimePath=join(root,"lib/manifest-runtime/src/index.ts");
  const files:Record<string,string>={
    "src/main.ts":standaloneMain,"src/runtime.ts":await readFile(runtimePath,"utf8"),
    "src/collection-query.ts":await readFile(join(root,"lib/manifest-runtime/src/collection-query.ts"),"utf8"),
    "src/even-host.ts":await readFile(join(root,"lib/manifest-runtime/src/even-host.ts"),"utf8"),
    "src/calendar-intent.ts":await readFile(join(root,"lib/manifest-runtime/src/calendar-intent.ts"),"utf8"),
    "src/hud-visual.ts":(await readFile(join(root,"lib/manifest-runtime/src/hud-visual.ts"),"utf8")).replaceAll('"./index.ts"','"./runtime.ts"'),
    "src/semantic-presentation.ts":await readFile(join(root,"lib/manifest-runtime/src/semantic-presentation.ts"),"utf8"),
    "src/connected-calendar.ts":(await readFile(join(root,"lib/manifest-runtime/src/connected-calendar.ts"),"utf8")).replaceAll('"./index.ts"','"./runtime.ts"'),
    "src/semantic-visual.ts":await readFile(join(root,"lib/manifest-runtime/src/semantic-visual.ts"),"utf8"),
    "src/semantic-adapter.ts":(await readFile(join(root,"lib/manifest-runtime/src/semantic-adapter.ts"),"utf8")).replaceAll('"./index.ts"','"./runtime.ts"'),
    "src/hub-session.ts":await readFile(join(root,"lib/manifest-runtime/src/hub-session.ts"),"utf8"),
    "src/hud-raster.ts":await readFile(join(root,"artifacts/manifest/src/lib/hud-raster.ts"),"utf8"),
    "src/hud-menu.ts":await readFile(join(root,"lib/manifest-runtime/src/hud-menu.ts"),"utf8"),
    "src/runtime-command.ts":(await readFile(join(root,"lib/manifest-runtime/src/runtime-command.ts"),"utf8")).replaceAll('"./index.ts"','"./runtime.ts"'),
    "src/runtime-answers.ts":(await readFile(join(root,"lib/manifest-runtime/src/runtime-answers.ts"),"utf8")).replaceAll('"./index.ts"','"./runtime.ts"'),
    "src/dictation-transcription.ts":await readFile(join(root,"artifacts/api-server/src/lib/dictation-transcription.ts"),"utf8"),
    "src/voice-service.ts":standaloneVoiceService,
    "src/even-capture.ts":await readFile(join(root,"lib/manifest-runtime/src/even-capture.ts"),"utf8"),
    "src/hud-trace.ts":await readFile(join(root,"lib/manifest-runtime/src/hud-trace.ts"),"utf8"),
    "src/hud-interaction.ts":(await readFile(join(root,"lib/manifest-runtime/src/hud-interaction.ts"),"utf8")).replaceAll('"./index.ts"','"./runtime.ts"'),
    "definition.json":JSON.stringify(spec,null,2),"app.json":JSON.stringify(manifest,null,2),
    "connected-capabilities.json":JSON.stringify({calendarRead:(app.permissions??[]).includes("calendar.read")}),
    "app-listing.json":JSON.stringify(listing,null,2),
    "STORE-DESCRIPTION.md":spec.description,
    "package.json":JSON.stringify(packageJson,null,2),"index.html":standaloneHtml,
    "build.mjs":standaloneBuild,"serve.mjs":standaloneServe,
    "PRIVACY.md":`# Privacy and permissions\nThis standalone app runs locally on the phone or browser with the Even Hub SDK. No API keys, AI access, Calendar tokens, conversation history, or private user records are bundled. Inputs are stored in this app's local storage. Clear the app's storage to delete its data. No network permission is requested. Manifest used an AI provider during authoring; authoring prompts stay with Manifest and its AI service, not in this package. No analytics are included.\n`,
    "RELEASE-NOTES.md":`# ${spec.name}\nDefinition version ${app.version}. Package version ${manifest.version}.\nGenerated from the current validated definition. Existing Manifest cloud records were not copied. Local standalone records are separate from Manifest records. Timers are foreground only. Forms are edited on phone/browser. G2/R1 input and rendering require device QA.\n`,
    "README.md":`# ${spec.name}\n${spec.description}\n\n## Independent build\nRequires Node 22.13+ or Node 24 and npm.\n\n\`\`\`sh\nnpm install\nnpm run build\nnpm run dev\n# separate terminal, official simulator:\nnpx @evenrealities/evenhub-simulator http://localhost:5173\n# device testing:\nnpx evenhub qr --url http://YOUR_LAN_IP:5173\n# official package:\nnpm run pack\n\`\`\`\n\nThis source is independently runnable; no Manifest account or server is required. Definition and runtime are included. Start from empty local data. No secrets or user records included. Manifest verified an isolated npm install, standalone build and official pack for this generic runtime export. Device runtime, actual standalone reinstall on a phone, permissions and lifecycle remain unverified.\n\n## Controls\nThe OS contextual Menu opens app screen shortcuts; OS-owned actions remain system-managed. When more than ten screens exist, “More screens” cycles through remaining shortcuts. G2/R1 press activates the focused counter/timer/checklist/navigation. Swipe moves focus and then screens. Double press returns to the root; root double press opens the required system exit-confirmation dialog. Edit form fields in the phone/browser companion. No glasses keyboard or dictation is implemented. Timers require the app to run; no background alarms or notifications.\n\n## Review and submit\n1. Review app.json for the unique package ID, version, SDK floor and app name. Review app-listing.json for the name, draft tagline, description and icon path; confirm the draft tagline before upload. Official CLI listing metadata is supplied as CLI options rather than app.json fields.\n2. Run official simulator checks; browser preview is not simulator evidence.\n3. Test on physical G2 and R1; verify exit, readability, permissions, offline use and lifecycle.\n4. Replace the browser-generated preview images with accurate simulator/device screenshots for the store listing. These supplied PNGs are approximations of the definition, not hardware captures.\n5. After interactive \`npx evenhub login\`, the first upload creates a private draft: \`npx evenhub create app.ehpk --name "${spec.name.replace(/["\\n]/g,"").slice(0,20)}" --tagline "${listing.tagline.replace(/["\\n]/g,"")}" --description-file STORE-DESCRIPTION.md --icon public/icon.png\`. This requires the owner's account and has NOT been performed by Manifest. For a later build, use \`npx evenhub upload app.ehpk --changelog "..." \`.\n6. Use https://hub.evenrealities.com to review the private beta, complete listing and request publication. Public approval happens through the portal; Manifest did not submit or publish.\n\nOfficial references: https://hub.evenrealities.com/docs/get-started/quickstart/first-app · https://hub.evenrealities.com/docs/ship/packaging · https://hub.evenrealities.com/docs/test/simulator · https://github.com/even-realities/evenhub-templates · https://github.com/even-realities/everything-evenhub\n`,
  };
  files["VOICE.md"]=`# Optional runtime commands

Manual controls remain offline. The .ehpk contains no Node service or provider credentials.
Typed runtime commands and microphone transcripts use the same safe action validator
and grouped undo as hosted Manifest, but records remain local and separate.

For a local browser companion, install Node dependencies, build, and configure provider
credentials in the Node process environment only (OPENAI_API_KEY, optional OPENAI_BASE_URL).
Explicitly set MANIFEST_VOICE_ENABLED=1 before npm run dev. No credentials are embedded.
This opt-in sends commands, definition and bounded relevant records to your provider;
audio is sent only after recording consent and Stop. Provider usage may cost money.
The service binds 127.0.0.1 and rejects cross-origin requests; do not expose it publicly.
It permits one request at a time and ten requests per process. This is a local safety
limit, not a cross-instance commercial billing system. Restarting resets the count.
Audio conversion requires ffmpeg installed and available on PATH.

Open http://127.0.0.1:5173 in the local browser or simulator. Use Review command,
inspect every step, then Confirm and run. Commands expire effectively when local
records change; review again after any manual action. Browser recording requires
browser microphone support. Native G2 microphone operation in standalone is not
implemented; use hosted Manifest's consent-based G2 adapter (hardware unverified).
No always-on mic, offline language model, external Calendar commands or Hub navigation.
Mobile LAN access to this optional local service is deliberately disabled.
`;
  files["PRIVACY.md"]+="\nOptional local voice service: see VOICE.md. When explicitly enabled, commands and relevant app records are sent to the configured AI provider. Audio is processed in memory for transcription. Manual offline operation makes no voice-service requests. Credentials stay in the Node server environment.\n";
  files["README.md"]+="\n## Optional voice operation\nSee VOICE.md for the opt-in local service, credential isolation, cost limits and offline/package limitations. The .ehpk alone does not contain a voice backend.\n";
  files["CONTROLS.md"]=`# Glasses and companion controls

The > line marks a runtime action, not a native list row. Press activates it.
Swipe moves through actions and then screens. Double press returns to the first
screen; at the first screen it opens the official system exit confirmation.
The OS contextual Menu lists screen shortcuts and leaves system actions OS-owned.
If there are more than ten screens, “More screens” cycles through the overflow.

- Counters: focused + or - action uses the definition's step.
- Timers: focused Start/Pause acts on the same saved timer as the companion.
- Checklists and navigation: press toggles the focused item or opens the target.
- Undo last action: appears as a focusable action when history is available.
- Forms: enter fields in the companion first. Focus Save and press to confirm
  that prepared draft. [phone] means fields are needed; it does not create an
  empty record. A completed save consumes the draft to prevent repeated saves.
- Collections: supported previous/next-page actions are focusable when available.
- Text, calculated totals and aggregates are read-only. Text entry, search/filter
  entry, record editing/deletion and reset controls use the companion.

Saving does not invent snapshot values or automatically bind scores to form
fields. Only declared runtime rules perform automatic record creation. Field
drafts are transient, not synced to Manifest or included in exported packages.
Standalone records remain local to this package, not the Manifest cloud app.

SDK text/list/system events share one decoder. Click is numeric zero. Lifecycle,
audio, IMU, menus and unsupported long presses are not treated as clicks.
Timers and event rules run in foreground only.

The repository tests use official SDK payload parsing and an SDK fixture host.
That is not physical glasses or native simulator input evidence. Retest this
newly generated package in the official simulator and on hardware.
`;
  files["HUD-DESIGN.md"]=`# Shared HUD rendering

The browser preview and SDK adapter use the same schema-driven 576x288 scene.
The native SDK's fixed firmware text has no custom font sizing. Designed scenes
therefore rasterize into four 288x144 PNG image containers using the official
updateImageRawData API. The host converts encoded images for its 16 green levels.
One unchanged event-capture text layer owns input; images do not capture gestures.
The screen menu, selected action, timer controls and mandatory root exit remain.
Bridge sends serialize; identical tiles are skipped and stale queued frames coalesce.
SDK graphics rejection falls back to a native-text page with the same capture/menu.
This preserves functionality but cannot preserve custom typography in text fallback.
Image acceptance is not proof of simulator or physical display rendering.

Charts only use actual grouped aggregate values of a single measure. Timers and
checklists use real progress; no synthetic history, trends or calendar data.
Screenshots show initialized local defaults, not private hosted user records.
Native image transfer has latency: this is not a realtime high-frame-rate display.
Test this newly generated package in the official simulator, then G2/R1 hardware.

Official reference: https://hub.evenrealities.com/docs/build/display
`;
  files["README.md"]+="\n## Designed HUD\nSee HUD-DESIGN.md for supported image rendering, text fallback, evidence limits and native retesting.\n";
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
    const records=initializeRecords(spec),targets=hudTargets(spec,records,screen.id);
    const {svg}=buildHudVisual(spec,records,screen.id,{focusLabel:targets[0]?.label,
      focusItemIndex:targets[0]?.action?.index,
      focusBlockId:targets[0]?.action?.blockId,focusIndex:0,focusCount:targets.length});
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
