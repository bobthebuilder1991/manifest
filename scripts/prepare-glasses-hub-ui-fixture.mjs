/** Development-only browser fixture. Never changes auth, data, application routes or paid services. */
import {mkdir,readFile,writeFile,readdir} from "node:fs/promises";
import {createRequire} from "node:module";
import {resolve,join} from "node:path";
const root=process.cwd(),out=join(root,"generated-artifacts/glasses-hub-ui");
const {build}=createRequire(join(root,"artifacts/api-server/package.json"))("esbuild");
await mkdir(out,{recursive:true});
const sdk=createRequire(join(root,"artifacts/manifest/package.json")).resolve("@evenrealities/even_hub_sdk");
const api=`
const q=window.__hubQa;
export async function listApps(){return q.saved?[structuredClone(q.app)]:[];}
export async function getApp(){return structuredClone(q.app);}
export async function planHubCommand(input){q.calls.push(["route",input]);return structuredClone(q.decision);}
export async function composeApp(input){q.calls.push(["compose",input]);q.saved=true;return {kind:input.appId?"edited":"created",message:"Validated and saved privately",app:structuredClone(q.app)};}
export async function validateApp(){return {valid:true,errors:[],warnings:[]};}
export async function exportApp(){q.calls.push(["export"]);return {sourceUrl:"fixture",ehpkUrl:"fixture"};}
export async function runAppAction(id,input){q.calls.push(["action",input]);q.app.records.samples++;return structuredClone(q.app);}
export async function planHostedRuntimeCommand(){return {status:"ready",message:"Add two samples",requiresConfirmation:true,confirmationReasons:["Review"],steps:[{kind:"action",label:"Add two samples",action:{blockId:"samples",action:"increment"}}],planToken:"synthetic-one-use",finalScreenId:"observe",navigateToHub:false};}
export async function executeHostedRuntimeCommand(id,input){q.calls.push(["execute",input]);if(input.confirmed)q.app.records.samples+=2;return {app:structuredClone(q.app),finalScreenId:"observe",navigateToHub:false,querySummaries:["There are "+q.app.records.samples+" samples."],duplicate:false};}
export async function getAppCalendar(){return {events:[],timeZone:"UTC"};}
export const getGetAppQueryKey=()=>[],getGetManifestSummaryQueryKey=()=>[],getGetVersionsQueryKey=()=>[],getListAppsQueryKey=()=>[];
export const manifestRequest=(...args)=>fetch(...args);
`;
await build({stdin:{contents:`
import React from "react";import {createRoot} from "react-dom/client";
import Page from "./src/pages/glasses-hub";
import {evenHubEventFromJson} from "@evenrealities/even_hub_sdk";
window.__hubQa.emit=raw=>{for(const fn of window.__hubQa.listeners)fn(evenHubEventFromJson(raw));};
createRoot(document.getElementById("root")).render(<Page/>);
`,resolveDir:join(root,"artifacts/manifest"),loader:"tsx"},outfile:join(out,"fixture.js"),bundle:true,format:"esm",platform:"browser",jsx:"automatic",
  tsconfig:join(root,"artifacts/manifest/tsconfig.json"),alias:{"@":join(root,"artifacts/manifest/src")},
  define:{"import.meta.env.BASE_URL":'"/"',"import.meta.env.DEV":"false"},
  plugins:[{name:"isolated-fixtures",setup(b){
    b.onResolve({filter:/^@workspace\/api-client-react$/},()=>({path:"fixture-api",namespace:"fixture"}));
    b.onResolve({filter:/^@\/components\/manifest\/app-shell$/},()=>({path:"fixture-shell",namespace:"fixture"}));
    b.onResolve({filter:/^@evenrealities\/even_hub_sdk$/},()=>({path:"fixture-sdk",namespace:"fixture"}));
    b.onLoad({filter:/.*/,namespace:"fixture"},args=>({contents:args.path==="fixture-api"?api:args.path==="fixture-shell"?
      "export function AppShell(p){return p.children;}":
      `export * from ${JSON.stringify(sdk)};export async function waitForEvenAppBridge(){return window.__hubQa.bridge;}`,
      loader:"js",resolveDir:root}));
  }}]});
const assets=join(root,"artifacts/manifest/dist/public/assets"),cssName=(await readdir(assets)).find(f=>f.endsWith(".css"));
const css=await readFile(join(assets,cssName),"utf8");
await writeFile(join(out,"index.html"),`<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"/><style>${css}</style></head>
<body class="bg-background text-foreground p-4"><div style="padding:8px;border:1px solid #777">ISOLATED FIXTURES ONLY — simulated SDK/audio/provider; no account data or external writes.
<button style="padding:8px" onclick="__hubQa.emit({type:'menuItemClickEvent',jsonData:{itemID:50001}})">Glasses Speak</button>
<button style="padding:8px" onclick="__hubQa.emit({sysEvent:{eventType:0}})">Glasses Click</button>
<button style="padding:8px" onclick="__hubQa.emit({sysEvent:{eventType:2}})">Glasses Down</button>
<button style="padding:8px" onclick="__hubQa.emit({type:'menuItemClickEvent',jsonData:{itemID:50003}})">Glasses Hub</button></div>
<div id="root"></div><script>
const q=window.__hubQa={listeners:new Set(),calls:[],saved:false,recording:false,
 transcript:"Could ya make me a field observation counter?",
 decision:{kind:"create",message:"Build privately",prompt:"Create a field observation counter."},
 app:{id:"synthetic-private-app",name:"Field observations",version:1,permissions:[],conversation:[],records:{samples:0},
 spec:{schemaVersion:1,name:"Field observations",description:"Count environmental observations",category:"Utilities",permissions:[],
 screens:[{id:"observe",title:"Observe",blocks:[{id:"samples",type:"counter",label:"Samples",initial:0}]}]}}};
q.bridge={onEvenHubEvent:fn=>{q.listeners.add(fn);return()=>q.listeners.delete(fn);},
 createStartUpPageContainer:async p=>{q.calls.push(["startup",p]);return 0;},rebuildPageContainer:async p=>{q.calls.push(["rebuild",p]);return true;},
 textContainerUpgrade:async()=>true,updateImageRawData:async()=>"success",shutDownPageContainer:async()=>true,
 audioControl:async(open,source)=>{q.calls.push(["audio",open,source]);q.recording=open;if(open)setTimeout(()=>q.emit({type:"audioEvent",jsonData:{audioPcm:Array.from({length:6400},(_,i)=>[232,3,24,252][i%4]),source:"glasses"}}),10);return true;}};
window.flutter_inappwebview={callHandler:async()=>true};
const nativeFetch=window.fetch.bind(window);window.fetch=async(url,init)=>{
 if(String(url).includes("/manifest/transcribe")){q.calls.push(["transcription",{source:init.body.get("source"),consent:init.body.get("consent"),bytes:init.body.get("audio").size}]);return new Response(JSON.stringify({text:q.transcript}),{status:200,headers:{"content-type":"application/json"}});}
 return nativeFetch(url,init);};
</script><script type="module" src="./fixture.js"></script></body></html>`);
console.log("Generated isolated browser fixture:",out+"/index.html");
