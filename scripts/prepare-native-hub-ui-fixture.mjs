/** Browser-only SDK/audio/provider fixtures; real development pairing API. Never deployed. */
import { createRequire } from "node:module";
import { mkdir, readFile, writeFile, copyFile } from "node:fs/promises";
import { resolve, join } from "node:path";
const root = process.cwd(), origin = process.argv[2], out = join(root, "generated-artifacts/native-hub-ui");
if (!origin || new URL(origin).protocol !== "https:") throw Error("Pass the exact HTTPS development preview origin.");
const frontend = join(root, "artifacts/manifest"), api = join(root, "artifacts/api-server");
const { build } = createRequire(join(api, "package.json"))("esbuild");
const sdk = createRequire(join(frontend, "package.json")).resolve("@evenrealities/even_hub_sdk");
await mkdir(out, { recursive: true });
await build({ entryPoints: [join(frontend, "src/native-hub/main.tsx")], outfile: join(out, "fixture.js"), bundle: true,
  platform: "browser", format: "esm", jsx: "automatic", tsconfig: join(frontend, "tsconfig.json"),
  alias: { "@": join(frontend, "src") }, define: { "import.meta.env.BASE_URL": '"/"', "import.meta.env.DEV": "false", "process.env.NODE_ENV": '"production"' },
  plugins: [{ name: "explicit-native-fixtures", setup(b) {
    b.onLoad({ filter: /\.css$/ }, () => ({ contents: "", loader: "js" }));
    b.onResolve({ filter: /native-hub\.config\.json$/ }, () => ({ path: "config", namespace: "native-fixture" }));
    b.onResolve({ filter: /^@evenrealities\/even_hub_sdk$/ }, () => ({ path: "sdk", namespace: "native-fixture" }));
    b.onLoad({ filter: /.*/, namespace: "native-fixture" }, arg => ({ contents: arg.path === "config"
      ? `export default ${JSON.stringify({ origin })};`
      : `export * from ${JSON.stringify(sdk)};export async function waitForEvenAppBridge(){return window.__nativeQa.bridge;}`,
      loader: "js", resolveDir: root }));
  } }] });
await copyFile(join(root, "generated-artifacts/manifest-native-hub/dist/hub.css"), join(out, "hub.css"));
await writeFile(join(out, "index.html"), `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="./hub.css">
<script type="module">import RefreshRuntime from "/@react-refresh";RefreshRuntime.injectIntoGlobalHook(window);window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;</script></head>
<body><aside style="padding:12px;border:2px solid #d78">BROWSER FIXTURE ONLY: SDK/audio/provider simulated; pairing and session API are real development requests.
<button data-testid="fixture-speak" onclick="__nativeQa.emit({type:'menuItemClickEvent',jsonData:{itemID:50001}})">Fixture Speak</button>
<button data-testid="fixture-click" onclick="__nativeQa.emit({sysEvent:{eventType:0}})">Fixture Click</button>
<button data-testid="fixture-library" onclick="__nativeQa.emit({type:'menuItemClickEvent',jsonData:{itemID:50005}})">Fixture Library</button></aside>
<div id="root"></div><script>
const q=window.__nativeQa={listeners:new Set(),calls:[],recording:false};
q.bridge={onEvenHubEvent:fn=>{q.listeners.add(fn);return()=>q.listeners.delete(fn);},
createStartUpPageContainer:async()=>0,rebuildPageContainer:async()=>true,textContainerUpgrade:async()=>true,updateImageRawData:async()=>"success",
shutDownPageContainer:async()=>true,audioControl:async(open,source)=>{q.recording=open;q.calls.push(["audio",open,source]);if(open)setTimeout(()=>q.emit({type:"audioEvent",jsonData:{audioPcm:Array.from({length:6400},(_,i)=>[232,3,24,252][i%4]),source:"glasses"}}),20);return true;}};
window.flutter_inappwebview={callHandler:async()=>true};
const baseFetch=window.fetch.bind(window);
window.fetch=async(input,init)=>{
const url=new URL(String(input),location.href);
if(url.origin===${JSON.stringify(origin)}){
 if(url.pathname.endsWith("/runtime/transcribe")){q.calls.push(["transcription",{source:init.body.get("source"),bytes:init.body.get("audio").size}]);return Response.json({text:"Fixture-only request, no live provider."});}
 if(url.pathname.endsWith("/runtime/hub/plan")){q.calls.push(["routing-fixture"]);return Response.json({kind:"clarification",message:"Fixture voice reached the Hub. No live provider or app mutation was used."});}
 return baseFetch(url.pathname+url.search,init);
}return baseFetch(input,init);
};
</script><script type="module" src="./fixture.js"></script></body></html>`);
// Use the installed official event parser even in this explicit transport fixture.
const entry = await readFile(join(out, "fixture.js"), "utf8");
const parser = `import {evenHubEventFromJson} from ${JSON.stringify(sdk)};window.__nativeQa.emit=raw=>{const event=evenHubEventFromJson(raw);for(const fn of window.__nativeQa.listeners)fn(event);};`;
await build({ stdin: { contents: parser, resolveDir: frontend }, outfile: join(out, "parser.js"), bundle: true, format: "iife", platform: "browser" });
await writeFile(join(out, "fixture.js"), (await readFile(join(out, "parser.js"), "utf8")) + "\n" + entry);
console.log("Native browser fixture (not simulator evidence): /@fs" + resolve(out, "index.html"));
