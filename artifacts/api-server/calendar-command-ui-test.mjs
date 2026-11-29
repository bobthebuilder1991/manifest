// Real React DOM handlers with mocked HTTP hooks, not a native browser or Google test.
import {build} from "esbuild";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
const frontend=fileURLToPath(new URL("../manifest/",import.meta.url));
const outfile=fileURLToPath(new URL("./dist/calendar-command-ui-test.mjs",import.meta.url));
const mocks={
  "@workspace/api-client-react":`
    export const getGetAppCalendarQueryKey=id=>["calendar",id];
    export const getGetCalendarConnectionQueryKey=()=>["connection"];
    export const useGetCalendarConnection=()=>({data:{connected:true,configured:true}});
    export const usePlanHostedRuntimeCommand=()=>({isPending:false,mutateAsync:async input=>{
      globalThis.qa.plans.push(input);return globalThis.qa.review;
    }});
    export const useExecuteHostedRuntimeCommand=()=>({isPending:false,mutateAsync:async input=>{
      globalThis.qa.executions.push(input);return {app:{id:"qa"},finalScreenId:"home",navigateToHub:false,
        querySummaries:input.data.cancelled?[]:["Event created in Google Calendar."],message:"Complete",
        ...(!input.data.cancelled?{calendarPresentation:{kind:"eventCreated",timeZone:"America/New_York",verifiedSaved:true,
          events:[{id:"event-fixture",summary:"Manifest Demo Test",start:"2026-11-30T15:00:00Z",end:"2026-11-30T15:15:00Z"}]}}:{})};
    }});
  `,
  "@tanstack/react-query":`export const useQueryClient=()=>({invalidateQueries:async input=>{globalThis.qa.invalidations.push(input);}});`,
  "wouter":`export const useLocation=()=>["/studio/qa",()=>{}];`,
  "@/components/ui/button":`import {createElement as h} from "react";export const Button=({variant,size,...props})=>h("button",props);`,
  "@/lib/api":`export const errMsg=e=>e.message;`,
  "./voice-prompt":`import {createElement as h} from "react";export const VoicePrompt=({onSubmit})=>h("button",{"data-testid":"qa-submit",onClick:onSubmit},"Review command");`,
};
const contents=`
import test from "node:test";
import assert from "node:assert/strict";
import {parseHTML} from "linkedom";
import {act,createElement as h} from "react";
import {RuntimeCommandPanel} from "./src/components/manifest/runtime-command-panel";
test("Calendar review shows exact details, connected status, explicit confirmation/cancel and opt-in HUD",async t=>{
  const {window}=parseHTML("<html><body><div id='root'></div></body></html>");
  globalThis.window=window;globalThis.document=window.document;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  Object.defineProperty(globalThis,"navigator",{configurable:true,value:{userAgent:"DOM Calendar QA"}});
  const {createRoot}=await import("react-dom/client");
  const target=document.getElementById("root");let root;
  globalThis.qa={plans:[],executions:[],invalidations:[],review:{status:"ready",message:"Review only",planToken:"fixture-confirmation-token",
    requiresConfirmation:true,confirmationReasons:["Create Calendar event"],finalScreenId:"home",navigateToHub:false,
    steps:[{kind:"calendarCreate",label:"Create on primary Calendar",summary:"Manifest Demo Test",
      startLocal:"2026-11-30T10:00:00",endLocal:"2026-11-30T10:15:00",timeZone:"America/New_York"}]}};
  let hud=[];const onHud=text=>hud.push(text);
  const mount=async()=>{
    root=createRoot(target);
    await act(async()=>root.render(h(RuntimeCommandPanel,{appId:"qa",screenId:"home",disabled:false,onSaved:()=>{},onNavigate:()=>{},onCalendarHud:onHud})));
    await act(async()=>target.querySelector('[data-testid="qa-submit"]').click());
  };
  try{
    await t.test("review discloses title, date, zone, interval and calendar; planning never executes",async()=>{
      await mount();
      assert.match(target.querySelector('[data-testid="runtime-calendar-status"]').textContent,/connected/);
      const details=target.querySelector('[data-testid="calendar-command-details"]').textContent;
      for(const text of ["Manifest Demo Test","2026-11-30 10:00:00","2026-11-30 10:15:00","America/New_York","primary Google Calendar"])assert.ok(details.includes(text));
      assert.equal(qa.executions.length,0);assert.equal(hud.filter(Boolean).length,0);
      assert.ok(qa.plans[0].data.timeZone);
    });
    await t.test("rapid double confirmation invokes execution once, refreshes queries, and keeps HUD private until clicked",async()=>{
      const button=target.querySelector('[data-testid="confirm-runtime-command"]');
      await act(async()=>{button.click();button.click();});
      assert.equal(qa.executions.length,1);assert.equal(qa.executions[0].data.confirmed,true);
      assert.equal(qa.invalidations.length,2);assert.match(target.textContent,/Event created/);
      assert.equal(hud.filter(Boolean).length,0);
      await act(async()=>target.querySelector('[data-testid="show-calendar-hud"]').click());
      assert.equal(hud.filter(Boolean).length,1);
      assert.equal(hud.filter(Boolean)[0].kind,"confirmation");
      assert.equal(hud.filter(Boolean)[0].verifiedSaved,true);
      assert.equal(hud.filter(Boolean)[0].events[0].id,"event-fixture");
      await act(async()=>root.unmount());
    });
    await t.test("Cancel consumes server plan with confirmed false, never starts a write or shares data on HUD",async()=>{
      qa.executions=[];hud=[];await mount();
      const cancel=[...target.querySelectorAll("button")].find(b=>b.textContent==="Cancel");
      await act(async()=>cancel.click());
      assert.equal(qa.executions.length,1);
      assert.deepEqual(qa.executions[0].data,{planToken:"fixture-confirmation-token",confirmed:false,cancelled:true});
      assert.equal(hud.filter(Boolean).length,0);assert.match(target.textContent,/cancelled/);
    });
  }finally{await act(async()=>root.unmount());delete globalThis.qa;}
});
`;
await build({absWorkingDir:frontend,stdin:{contents,resolveDir:frontend,sourcefile:"calendar-ui-qa.tsx",loader:"tsx"},
  outfile,bundle:true,platform:"node",format:"esm",jsx:"automatic",nodePaths:[fileURLToPath(new URL("./node_modules",import.meta.url))],
  plugins:[{name:"mock-http-not-react",setup(b){
    b.onResolve({filter:/.*/},args=>Object.hasOwn(mocks,args.path)?{path:args.path,namespace:"qa-mock"}:null);
    b.onLoad({filter:/.*/,namespace:"qa-mock"},args=>({contents:mocks[args.path],loader:"tsx",resolveDir:frontend}));
  }}]});
const result=spawnSync(process.execPath,["--test","--test-force-exit",outfile],{stdio:"inherit",env:process.env,timeout:15000});
process.exitCode=result.status??1;
