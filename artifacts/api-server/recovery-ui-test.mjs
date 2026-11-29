// DOM interaction tests, not a native browser or physical Android test.
import {build} from "esbuild";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
const frontend=fileURLToPath(new URL("../manifest/",import.meta.url));
const outfile=fileURLToPath(new URL("./dist/recovery-ui-test.mjs",import.meta.url));
const contents=`
import test from "node:test";
import assert from "node:assert/strict";
import {parseHTML} from "linkedom";
import {act,createElement as h} from "react";
import {ErrorBoundary} from "./src/components/error-boundary";
import {RecoveryActions} from "./src/components/manifest/recovery-actions";

test("real React recovery handlers reload once, explain persistent failures and support a route reset",async t=>{
 const {window}=parseHTML("<html><body><div id='root'></div></body></html>");
 const values=new Map([["offline-copy","retained"]]);
 const store={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};
 let reloads=0,requests=0;
 window.location={pathname:"/manifest/studio/fixture",reload(){reloads++;}};
 window.sessionStorage=store;
 globalThis.window=window;globalThis.document=window.document;
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 Object.defineProperty(globalThis,"navigator",{configurable:true,value:{userAgent:"DOM QA"}});
 const previousFetch=globalThis.fetch;
 globalThis.fetch=async()=>{requests++;throw Error("Unexpected network request");};
 const previousConsole=console.error;console.error=()=>{};
 const {createRoot}=await import("react-dom/client");
 const target=document.getElementById("root");
 let root=createRoot(target);
 const records=Object.freeze({quantity:15,reorderPoint:5});
 const Fault=()=>{throw Error("Controlled persistent render fault");};
 try {
  await t.test("the old flag-only retry immediately throws again on unchanged inputs",async()=>{
    let attempts=0;
    const CachedFault=()=>{attempts++;throw Error("Unchanged cached definition");};
    const Legacy=({resetError})=>h("button",{onClick:resetError,"data-testid":"legacy-retry"},"Try again");
    await act(async()=>root.render(h(ErrorBoundary,{resetKey:"app",FallbackComponent:Legacy},h(CachedFault))));
    const before=attempts;
    await act(async()=>target.querySelector('[data-testid="legacy-retry"]').dispatchEvent(new window.Event("click",{bubbles:true})));
    assert.ok(attempts>before);
    assert.ok(target.querySelector('[data-testid="legacy-retry"]'));
    assert.equal(reloads,0);
    assert.equal(requests,0);
  });
  await t.test("Try again invokes reload once and does not replay changes or clear stored data",async()=>{
    await act(async()=>root.render(h(ErrorBoundary,{resetKey:"app"},h(Fault))));
    assert.match(target.textContent,/Something went wrong/);
    const button=target.querySelector('[data-testid="retry-saved-page"]');
    await act(async()=>{
      for(let i=0;i<5;i++)button.dispatchEvent(new window.Event("click",{bubbles:true}));
    });
    assert.equal(reloads,1);
    assert.equal(button.disabled,true);
    assert.match(target.textContent,/Reloading saved state/);
    assert.equal(requests,0);
    assert.equal(values.get("offline-copy"),"retained");
    assert.deepEqual(records,{quantity:15,reorderPoint:5});
  });
  await t.test("a persistent failure after a fresh mount has a native Library escape; changed route resets the boundary",async()=>{
    await act(async()=>root.unmount());
    root=createRoot(target);
    await act(async()=>root.render(h(ErrorBoundary,{resetKey:"app"},h(Fault))));
    assert.ok(target.querySelector('[data-testid="recovery-persistent"]'));
    const link=target.querySelector('[data-testid="recovery-library"]');
    assert.equal(link.tagName,"A");
    assert.equal(link.getAttribute("href"),"/manifest/library");
    await act(async()=>root.render(h(ErrorBoundary,{resetKey:"library"},h("h1",null,"Library"))));
    assert.equal(target.textContent,"Library");
    assert.equal(requests,0);
  });
  await t.test("a blocked reload leaves Library reachable and does not submit a mutation",async()=>{
    window.location.reload=()=>{throw Error("Navigation blocked");};
    await act(async()=>root.render(h(RecoveryActions)));
    await act(async()=>target.querySelector('[data-testid="retry-saved-page"]').dispatchEvent(new window.Event("click",{bubbles:true})));
    assert.match(target.textContent,/browser blocked reload/);
    assert.equal(target.querySelector('[data-testid="retry-saved-page"]').disabled,false);
    assert.equal(target.querySelector('[data-testid="recovery-library"]').getAttribute("href"),"/manifest/library");
    assert.equal(requests,0);
  });
 } finally {
   await act(async()=>root.unmount());
   globalThis.fetch=previousFetch;console.error=previousConsole;
 }
});
`;
await build({stdin:{contents,resolveDir:frontend,loader:"tsx"},outfile,bundle:true,platform:"node",format:"esm",
  jsx:"automatic",tsconfig:frontend+"tsconfig.json",external:["linkedom"],
  define:{"import.meta.env.DEV":"false","import.meta.env.BASE_URL":JSON.stringify("/manifest/")},
  banner:{js:'import {createRequire} from "node:module";var require=createRequire(import.meta.url);'}});
// React's browser scheduler retains a MessagePort in this DOM shim. Exit only
// after the test runner completes all tests; preserve the runner's failure code.
const result=spawnSync(process.execPath,["--test","--test-force-exit",outfile],{stdio:"inherit"});
process.exitCode=result.status??1;
