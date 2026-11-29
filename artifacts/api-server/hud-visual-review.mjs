// Disposable, entirely synthetic visual fixtures; never reads saved apps or user records.
// node --experimental-strip-types artifacts/api-server/hud-visual-review.mjs
import {mkdir,writeFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {join} from "node:path";
import {build} from "esbuild";
import sharp from "sharp";
import {AppSpecSchema,buildHudVisual,initializeRecords,hudTargets,createPresentationController,renderSemanticPresentation} from "../../lib/manifest-runtime/src/index.ts";
const root=fileURLToPath(new URL("../../",import.meta.url)),directory=join(root,"generated-artifacts/hud-review");
const base={schemaVersion:2,name:"Visual fixture",description:"Synthetic QA only",category:"Utilities",permissions:[]};
const measures=AppSpecSchema.parse({...base,screens:[{id:"overview",title:"Live measurements",blocks:[
  {id:"first",type:"counter",label:"Station west",initial:24},{id:"second",type:"counter",label:"Station east",initial:18},
  {id:"flags",type:"counter",label:"Review flags",initial:3},{id:"checks",type:"counter",label:"Open checks",initial:2}]}]});
const supplies=AppSpecSchema.parse({...base,collections:[{id:"items",label:"Items",fields:[
  {key:"kind",label:"Category",type:"text"},{key:"amount",label:"Units",type:"number"}]}],
  screens:[{id:"overview",title:"Supply summary",blocks:[
    {id:"sum",type:"aggregate",label:"Units available",collectionId:"items",aggregate:"sum",aggregateField:"amount"},
    {id:"groups",type:"aggregate",label:"Units by category",collectionId:"items",aggregate:"sum",aggregateField:"amount",groupBy:"kind"}]},
    {id:"list",title:"Supply list",blocks:[{id:"rows",type:"collectionList",label:"Current supplies",collectionId:"items",displayFields:["kind","amount"],pageSize:10}]}]});
const supplyRecords=initializeRecords(supplies,{__manifestCollections:{items:[
  {id:"a",kind:"Packaging",amount:64},{id:"b",kind:"Bottles",amount:44},{id:"c",kind:"Labels",amount:20}]}});
const timer=AppSpecSchema.parse({...base,screens:[{id:"timing",title:"Focus interval",blocks:[{id:"clock",type:"timer",label:"Remaining",duration:600}]}]});
const checklist=AppSpecSchema.parse({...base,screens:[{id:"review",title:"Pre-flight review",blocks:[
  {id:"steps",type:"checklist",label:"Safety checks",items:["Inspect fittings","Confirm isolation","Review readings","Log observations","Clean work area","Close session"]}]}]});
function scene(spec,records,screenId=spec.screens[0].id,options={}){
  const targets=hudTargets(spec,records,screenId);
  return buildHudVisual(spec,records,screenId,{now:100000,focusLabel:targets[0]?.label,focusIndex:0,focusCount:targets.length,focusBlockId:targets[0]?.action?.blockId,focusItemIndex:targets[0]?.action?.index,...options});
}
const scenes=[
  {name:"Paired measurements",...scene(measures,initializeRecords(measures,{}))},
  {name:"A total and a real categorical chart",...scene(supplies,supplyRecords)},
  {name:"A focused timer",...scene(timer,initializeRecords(timer,{clock:{remaining:522}}))},
  {name:"Checklist progress and overflow",...scene(checklist,initializeRecords(checklist,{steps:[true,false,true,false,false,false]}))},
  {name:"Aligned collection rows",...scene(supplies,supplyRecords,"list")},
  {name:"Warning, controls and actual values",...scene(measures,initializeRecords(measures,{}),"overview",{notice:"Review limit reached. Check companion."})},
];
const sampleEvents=[
  {id:"fixture-all-day",title:"All-day planning fixture",start:"2026-11-30",end:"2026-12-01",allDay:true,status:"confirmed"},
  {id:"fixture-session",title:"Sustainable materials review",start:"2026-11-30T15:00:00Z",end:"2026-11-30T15:15:00Z",status:"confirmed"},
  {id:"fixture-next",title:"Workshop preparation",start:"2026-11-30T17:30:00Z",end:"2026-11-30T18:30:00Z",status:"tentative"},
];
const agenda=createPresentationController({kind:"agenda",title:"Calendar",source:"Google Calendar",timeZone:"America/New_York",events:sampleEvents});
agenda.gesture("down");
scenes.unshift({name:"Synthetic interactive agenda · three real-shaped fixtures",...renderSemanticPresentation(agenda.view())});
scenes.splice(1,0,{name:"Synthetic saved confirmation · not a real Google write",...renderSemanticPresentation(createPresentationController({
  kind:"confirmation",title:"Meeting scheduled",timeZone:"America/New_York",events:[sampleEvents[1]],verifiedSaved:true,
}).view())});
const detail=createPresentationController({kind:"agenda",title:"Long-title fixture",timeZone:"UTC",events:[
  {...sampleEvents[1],title:"A deliberately long unfamiliar research session title demonstrating that every character is accessible by opening details and moving between pages."},
]});detail.gesture("click");
scenes.splice(2,0,{name:"Full details · use up/down for additional pages",...renderSemanticPresentation(detail.view())});
scenes.splice(3,0,{name:"Zero-event agenda · no fabricated items",...renderSemanticPresentation(createPresentationController({kind:"agenda",title:"Calendar",events:[],timeZone:"UTC"}).view())});
const many=createPresentationController({kind:"agenda",title:"Many-event fixture",timeZone:"America/New_York",nextPageToken:"fixture-page",
  events:Array.from({length:67},(_,i)=>({id:"many-"+i,title:"Structured fixture "+(i+1),start:new Date(Date.UTC(2026,10,30,13,i*15)).toISOString()})),
});for(let i=0;i<40;i++)many.gesture("down");
scenes.splice(2,0,{name:"67-event agenda · selected event remains in bounds",...renderSemanticPresentation(many.view())});
scenes.push({name:"Generic profile fixture",...renderSemanticPresentation(createPresentationController({kind:"profile",title:"Research contact",
  items:[{id:"contact-fixture",title:"Fictional contact",fields:[{label:"Organization",value:"Example laboratory"},{label:"Role",value:"Research coordinator"}]}],
  fields:[{label:"Organization",value:"Example laboratory"},{label:"Role",value:"Research coordinator"}],
}).view())});
scenes.push({name:"Actual proportional same-unit fixture values",...renderSemanticPresentation(createPresentationController({kind:"analytics",title:"Measured output",
  metrics:[{label:"Station one",value:64,unit:"units"},{label:"Station two",value:44,unit:"units"},{label:"Station three",value:20,unit:"units"}],
}).view())});
await mkdir(directory,{recursive:true});
for(let i=0;i<scenes.length;i++)await sharp(Buffer.from(scenes[i].svg)).png().toFile(join(directory,`layout-${i+1}.png`));
const raster=await build({entryPoints:[join(root,"artifacts/manifest/src/lib/hud-raster.ts")],bundle:true,write:false,format:"esm",platform:"browser"});
const css=`*{box-sizing:border-box}body{margin:0;padding:24px;background:#0B1010;color:#F4F7F5;font:16px system-ui}h1{font-size:28px;margin:0 0 8px}p{color:#a5bbb0}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,560px),1fr));gap:24px}figure{margin:0;min-width:0}figcaption{margin:0 0 8px}svg{display:block;width:100%;height:auto;border:1px solid #294232;border-radius:10px}#check{color:#83F6A3} .note{max-width:950px;line-height:1.5}`;
const browserCheck=`
const scenes=${JSON.stringify(scenes).replace(/</g,"\\u003c")};
try{
  const tiles=await rasterizeHudSvg(scenes[0].svg);
  if(tiles.length!==4||tiles.some(t=>t.imageData.slice(0,4).join(",")!=="137,80,78,71"))throw Error("Invalid PNG output");
  const levels=new Set();
  for(const tile of tiles){
    const im=new Image();im.src="data:image/png;base64,"+btoa(String.fromCharCode(...tile.imageData));
    await im.decode();if(im.width!==288||im.height!==144)throw Error("Invalid tile dimensions");
    const c=document.createElement("canvas");c.width=288;c.height=144;const ctx=c.getContext("2d");ctx.drawImage(im,0,0);
    const px=ctx.getImageData(0,0,288,144).data;
    for(let p=0;p<px.length;p+=4){if(px[p]!==px[p+1]||px[p]!==px[p+2]||px[p]%17!==0||px[p+3]!==255)throw Error("Invalid grayscale pixel");levels.add(px[p]);}
  }
  document.getElementById("check").textContent="PASS: real browser Canvas produced four 288×144 PNG tiles; "+levels.size+" of 16 grayscale levels. No SDK host or hardware is simulated.";
}catch(error){document.getElementById("check").textContent="FAIL: "+error.message;}
`;
await writeFile(join(directory,"index.html"),`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Manifest HUD visual QA</title><style>${css}</style><h1>Manifest HUD visual QA</h1><p class="note">Synthetic local fixtures, not saved user apps. Same shared scene renderer used by Studio and exports. Browser approximation only; native simulator and physical G2 image rendering remain unverified.</p><p id="check" role="status">Checking real browser Canvas → PNG tile pipeline…</p><main>${scenes.map(s=>`<figure><figcaption>${s.name}</figcaption>${s.svg}</figure>`).join("")}</main><script type="module">${raster.outputFiles[0].text}\n${browserCheck}</script></html>`);
console.log(`Wrote ${scenes.length} synthetic SVG→PNG render checks and browser Canvas verification page: ${directory}/index.html`);
