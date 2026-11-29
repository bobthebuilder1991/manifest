import {
  waitForEvenAppBridge, TextContainerProperty, TextContainerUpgrade,
  CreateStartUpPageContainer, RebuildPageContainer, MenuContainerProperty, MenuItemProperty,
  AudioInputSource,
  ImageContainerProperty,ImageRawDataUpdate,ImageRawDataUpdateResult,
} from "@evenrealities/even_hub_sdk";
import type { AudioBridge } from "./even-audio-capture";
import {createHudPainter,queueHudBridge} from "./hud-raster";
import { AppSpecSchema, createScreenMenu, decodeEvenGesture, renderScreen,visualFromText,buildHudVisual, openCaptureSession, observeEvenTransport, projectEvenInput, safeTraceError, type HudTraceSink, type CaptureHost, type CaptureDiagnostic, type CaptureSession, type Records } from "@workspace/manifest-runtime";

function sdkMenu(menu?: {menuItems:Array<{itemName:string;itemID:number}>}) {
  return menu?new MenuContainerProperty({menuItems:menu.menuItems.map(item=>new MenuItemProperty(item))}):undefined;
}

function captureHost(bridge: Awaited<ReturnType<typeof waitForEvenAppBridge>>, trace?: HudTraceSink): CaptureHost & {diagnose(): void} {
  const scope = typeof window === "undefined" ? {} : window;
  let transport: ReturnType<typeof observeEvenTransport> | undefined;
  let subscribed = false;
  const paint=typeof bridge.updateImageRawData==="function"?createHudPainter(async tile=>{
    const result=await queueHudBridge(bridge,()=>bridge.updateImageRawData(new ImageRawDataUpdate(tile)));
    const accepted=ImageRawDataUpdateResult.isSuccess(result);
    trace?.("hud.image",{containerID:tile.containerID,bytes:tile.imageData.length,result:String(result)});
    return accepted;
  }):undefined;
  return {
    create: page =>
      queueHudBridge(bridge,()=>bridge.createStartUpPageContainer(new CreateStartUpPageContainer({...page, textObject: page.textObject.map(t => new TextContainerProperty(t)),imageObject:page.imageObject?.map(t=>new ImageContainerProperty(t)),menuObject:sdkMenu(page.menuObject)}))),
    rebuild: page =>
      queueHudBridge(bridge,()=>bridge.rebuildPageContainer(new RebuildPageContainer({...page, textObject: page.textObject.map(t => new TextContainerProperty(t)),imageObject:page.imageObject?.map(t=>new ImageContainerProperty(t)),menuObject:sdkMenu(page.menuObject)}))),
    async upgrade(update) {
      trace?.("hud.request", {containerID: update.containerID, characters: update.content.length, result: "pending"});
      try {
        const result = await queueHudBridge(bridge,()=>bridge.textContainerUpgrade(new TextContainerUpgrade(update)));
        trace?.("hud.result", {containerID: update.containerID, result}); return result;
      } catch (error) {trace?.("hud.error", safeTraceError(error)); throw error;}
    },
    subscribe(listener) {
      transport = trace ? observeEvenTransport(scope, trace) : undefined;
      const off = bridge.onEvenHubEvent(listener); subscribed = true;
      trace?.("subscription.sdk", {result: "attached"});
      return () => {off(); subscribed = false; transport?.stop(); trace?.("subscription.sdk", {result: "detached"});};
    },
    diagnose() {
      trace?.("subscription.check", {sdkSubscription: subscribed, rawHookCurrent: transport?.current() ?? false,
        bridgeMatches: (scope as {EvenAppBridge?: unknown}).EvenAppBridge === bridge});
    },
    exit: () => queueHudBridge(bridge,()=>bridge.shutDownPageContainer(1)),
    ...(paint?{paint:(content:string,svg?:string,isCurrent?:()=>boolean)=>paint(content,svg??visualFromText(content).svg,isCurrent)}:{}),
  };
}

/** Called only after a user's explicit per-recording consent. */
export async function loadEvenAudioBridge(options:{reuseActivePage?:boolean}={},loadBridge:typeof waitForEvenAppBridge=waitForEvenAppBridge) {
  const bridge = await loadBridge();
  let page: CaptureSession | undefined;
  const audioBridge: AudioBridge = {
    async audioControl(open, source) {
      try { return await queueHudBridge(bridge,()=>bridge.audioControl(open, source === "phone" ? AudioInputSource.Phone : AudioInputSource.Glasses)); }
      finally { if (!open) { page?.disconnect(); page = undefined; } }
    },
    onEvenHubEvent: listener => bridge.onEvenHubEvent(listener),
  };
  return {
    bridge: audioBridge,
    async prepare() {
      if(options.reuseActivePage)return;
      page = await openCaptureSession({key: bridge, host: captureHost(bridge), onEvent: () => {},
        content: "Manifest dictation\n\nMicrophone requested.\nStop or cancel on your phone."});
    },
  };
}

export async function connectEven(
  input:unknown, getRecords:()=>Records, onGesture:(gesture:"click"|"up"|"down"|"double")=>void,
  loadBridge:typeof waitForEvenAppBridge=waitForEvenAppBridge,
  options: {onDiagnostic?: (diagnostic: CaptureDiagnostic) => void; signal?: AbortSignal; trace?: HudTraceSink; onMenuItem?:(itemID:number)=>void;
    menuOverride?:{menuItems:Array<{itemID:number;itemName:string}>}} = {},
):Promise<{update:(screenId?:string,focusLabel?:string,text?:string,svg?:string)=>Promise<void>;register:()=>Promise<void>;diagnose:()=>void;exit:()=>Promise<unknown>;disconnect:()=>void}> {
  const spec=AppSpecSchema.parse(input);
  const menu=createScreenMenu(spec);
  let timer:ReturnType<typeof setTimeout>;
  const bridge=await Promise.race([
    loadBridge(),
    new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error("No Even bridge detected. Open this app inside the official simulator or Even app. Browser preview does not connect directly over Bluetooth.")),6000);}),
  ]).finally(()=>clearTimeout(timer));
  let activeScreen=spec.screens[0]!.id;
  const host = captureHost(bridge, options.trace);
  const session=await openCaptureSession({key: bridge,host,
    content: renderScreen(spec,getRecords(),activeScreen),graphics:true,svg:buildHudVisual(spec,getRecords(),activeScreen).svg,
    menuObject:options.menuOverride??menu.menuObject,signal: options.signal,onDiagnostic: options.onDiagnostic,
    onEvent(event) {
    const projection = projectEvenInput(event);
    if (projection) options.trace?.("sdk.received", projection);
    const menuItem=(event as {menuItemClickEvent?:{itemID?:unknown}})?.menuItemClickEvent?.itemID;
    if(typeof menuItem==="number"){options.trace?.("menu.received",{itemID:menuItem});options.onMenuItem?.(menuItem);return;}
    const gesture=decodeEvenGesture(event);
    if(gesture)onGesture(gesture);
    else if (projection) options.trace?.("input.ignored", {reason:"unknown_event"});
  }});
  return {
    update(screenId,focusLabel,text,svg) {
      if(screenId) activeScreen=screenId;
      const lines=renderScreen(spec,getRecords(),activeScreen).split("\n");
      if(focusLabel) lines[1]=`> ${focusLabel.slice(0,44)}`;
      const content=text??lines.join("\n");
      return session.update(content,svg??(text?visualFromText(text).svg:buildHudVisual(spec,getRecords(),activeScreen,{focusLabel}).svg));
    },
    register: session.register,
    diagnose: host.diagnose,
    exit:session.exit,
    disconnect:session.disconnect,
  };
}
