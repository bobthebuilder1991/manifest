// Development-only render replay. Inputs must be sanitized, disposable fixtures.
// Not an authenticated Studio test, device test, or public production route.
import {build} from "esbuild";
import {readFile,readdir,mkdir,writeFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
if(process.env.RUN_DISPOSABLE_EDIT_QA!=="1"||process.env.NODE_ENV==="production")
  throw Error("Development-only RUN_DISPOSABLE_EDIT_QA=1 required.");
const workspace=fileURLToPath(new URL("../../",import.meta.url));
const frontend=workspace+"artifacts/manifest/";
const fixture=process.argv[2]??"stockcheck";
if(!["stockcheck","court"].includes(fixture))throw Error("Unknown disposable fixture.");
const output=workspace+"generated-artifacts/"+(fixture==="court"?"court-render-qa":"runtime-render-qa")+"/";
const current=JSON.parse(await readFile(workspace+"generated-artifacts/"+fixture+"-disposable-view.json","utf8")).app;
const legacy=JSON.parse(await readFile(workspace+"generated-artifacts/"+fixture+"-disposable-legacy.json","utf8"));
for(const app of [current,legacy]) {
  if(app.description!=="Disposable edit boundary QA")throw Error("Disposable fixtures only.");
}
await mkdir(output,{recursive:true});
const entry=`
import React from "react";
import {createRoot} from "react-dom/client";
import {RuntimePlayer} from "./src/components/manifest/runtime-player";
import {ErrorBoundary} from "./src/components/error-boundary";
import {TooltipProvider} from "./src/components/ui/tooltip";
const legacy=new URLSearchParams(location.search).has("legacy");
const app=legacy?${JSON.stringify(legacy)}:${JSON.stringify(current)};
createRoot(document.getElementById("root")).render(
 <TooltipProvider><main className="mx-auto max-w-5xl p-4">
  <p className="mb-3 rounded border p-3">DISPOSABLE FIXTURE — {legacy?"OLD RESPONSE REPLAY":"CURRENT SOURCE"}.
   Browser render check only, not your saved app or glasses. Controls do not save.</p>
  <h1 className="mb-3 text-xl">{app.name} · saved-definition v{app.version}</h1>
  <ErrorBoundary><RuntimePlayer spec={app.spec} records={app.records}
    allowHardware={false} modeTone="session" modeLabel="QA fixture"
    modeDetail="Synthetic records; no account or provider requests."
    onAction={()=>{throw Error("Read-only render fixture: actions are disabled.");}}/></ErrorBoundary>
 </main></TooltipProvider>);
`;
await build({stdin:{contents:entry,resolveDir:frontend,loader:"tsx"},outfile:output+"fixture.js",bundle:true,
 platform:"browser",format:"esm",jsx:"automatic",tsconfig:frontend+"tsconfig.json",
 define:{"import.meta.env":JSON.stringify({DEV:true,PROD:false,BASE_URL:"/"})}});
const css=(await readdir(frontend+"dist/public/assets")).find(name=>/^index-.*\.css$/.test(name));
if(!css)throw Error("Build the frontend before replaying render fixtures.");
await writeFile(output+"index.html",`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/@fs/${frontend}dist/public/assets/${css}"></head><body><div id="root"></div><script type="module" src="./fixture.js"></script></body></html>`);
console.log(JSON.stringify({path:"/@fs/"+output+"index.html",legacyQuery:"?legacy=1",status:"generated; not browser-tested yet"}));
