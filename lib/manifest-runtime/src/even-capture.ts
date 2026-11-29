/**
 * Host-independent page lifecycle. The SDK adapters construct official SDK
 * models; this module never reads app records, credentials, or event contents.
 */
export const INPUT_CONTAINER_ID = 1;
export const DISPLAY_CONTAINER_ID = 2;
export type CapturePage = {
  containerTotalNum: number;
  menuObject?: {menuItems: Array<{itemName: string; itemID: number}>};
  imageObject?:Array<{containerID:number;containerName:string;xPosition:number;yPosition:number;width:number;height:number;zOrderIndex:number}>;
  textObject: Array<{
    containerID: number; containerName: string; xPosition: number; yPosition: number;
    width: number; height: number; borderWidth: number; paddingLength: number;
    isEventCapture: number; content: string;zOrderIndex?:number;textColor?:number;
  }>;
};
export type CaptureDiagnostic = {
  phase: "registering" | "registered" | "receiving" | "error" | "disconnected";
  operation: "startup" | "rebuild" | "update" | "exit" | null;
  result: number | boolean | null;
  registration: number;
  registrationMethod: "startup" | "rebuild" | null;
  registrationResult: number | boolean | null;
  events: number;
  lastEvent: string;
  captureId: number;
  displayId: number;
  renderMode?:"graphics"|"text";
  graphicsResult?:boolean;
};
export type CaptureHost = {
  create(page: CapturePage): Promise<number>;
  rebuild(page: CapturePage): Promise<boolean>;
  upgrade(update: {containerID: number; containerName: string; content: string}): Promise<boolean>;
  subscribe(listener: (event: unknown) => void): () => void;
  exit(): Promise<boolean>;
  paint?(content:string,svg?:string,isCurrent?:()=>boolean):Promise<boolean>;
};
export type CaptureSession = {
  update(content: string,svg?:string): Promise<void>;
  register(): Promise<void>;
  exit(): Promise<boolean>;
  disconnect(): void;
};
type Owner = { stop(): void };
type HostState = { created: boolean; queue: Promise<unknown>; owner?: Owner };
const hosts = new WeakMap<object, HostState>();
function fitText(content: string) {
  return content.split("\n").slice(0, 9).map(line => line.length > 44 ? line.slice(0, 41) + "..." : line).join("\n");
}

export function capturePage(content: string): CapturePage {
  return capturePageWithMenu(content);
}
export function capturePageWithMenu(content: string, menuObject?: CapturePage["menuObject"],graphics=false): CapturePage {
  return {
    containerTotalNum: graphics?6:2,
    ...(graphics?{imageObject:Array.from({length:4},(_,i)=>({
      containerID:3+i,containerName:`manifest-v${i}`,xPosition:(i%2)*288,yPosition:Math.floor(i/2)*144,
      width:288,height:144,zOrderIndex:i+2,
    }))}:{}),
    ...(menuObject?{menuObject:{menuItems:menuObject.menuItems.map(item=>({...item}))}}:{}),
    textObject: [
      // Deliberately static, nonempty and never a textContainerUpgrade target.
      // Declare first (behind display); no partial z-order configuration.
      {containerID: INPUT_CONTAINER_ID, containerName: "manifest-input", xPosition: 0, yPosition: 0,
        width: 576, height: 288, borderWidth: 0, paddingLength: 0, isEventCapture: 1, content: " ",...(graphics?{zOrderIndex:0}:{})},
      {containerID: DISPLAY_CONTAINER_ID, containerName: "manifest-hud", xPosition: 0, yPosition: 0,
        width: 576, height: 288, borderWidth: 0, paddingLength: 4, isEventCapture: 0, content: graphics?" ":fitText(content),...(graphics?{zOrderIndex:1}:{})},
    ],
  };
}

/** Only allowlisted channel/kind/ID metadata, never raw event/audio/user data. */
function eventSummary(event: unknown): string | null {
  if (!event || typeof event !== "object") return null;
  const value = event as Record<string, unknown>;
  const menu=value.menuItemClickEvent;
  if(menu&&typeof menu==="object"){
    const id=(menu as {itemID?:unknown}).itemID;
    return `menuItemClickEvent${typeof id==="number"&&Number.isInteger(id)&&id>0&&id<=0xffffffff?` id=${id}`:""}`;
  }
  for (const channel of ["textEvent", "listEvent", "sysEvent"] as const) {
    const payload = value[channel];
    if (!payload || typeof payload !== "object") continue;
    const item = payload as Record<string, unknown>;
    const kind = typeof item.eventType === "number" && Number.isInteger(item.eventType)
      && item.eventType >= 0 && item.eventType <= 255 ? String(item.eventType) : "unspecified";
    const id = typeof item.containerID === "number" && Number.isSafeInteger(item.containerID)
      ? ` id=${item.containerID}` : "";
    return `${channel} type=${kind}${id}`;
  }
  return null;
}

export async function openCaptureSession(options: {
  key: object;
  host: CaptureHost;
  content: string;
  onEvent(event: unknown): void;
  menuObject?: CapturePage["menuObject"];
  onDiagnostic?(diagnostic: CaptureDiagnostic): void;
  signal?: AbortSignal;
  graphics?:boolean;
  svg?:string;
}): Promise<CaptureSession> {
  const { key, host, onEvent, onDiagnostic, signal } = options;
  let state = hosts.get(key);
  if (!state) { state = {created: false, queue: Promise.resolve()}; hosts.set(key, state); }
  const shared = state;
  if (signal?.aborted) throw new Error("Even connection cancelled.");
  shared.owner?.stop();
  let closed = false, registered = false, content = fitText(options.content), revision = 0;
  let graphics=!!options.graphics&&!!host.paint,svg=options.svg,frameRevision=0,lastPaint="";
  let exitPromise: Promise<boolean> | undefined;
  let unsubscribe: (() => void) | undefined;
  let diagnostic: CaptureDiagnostic = {
    phase: "registering", operation: null, result: null, registration: 0,
    registrationMethod: null, registrationResult: null,
    events: 0, lastEvent: "none", captureId: INPUT_CONTAINER_ID, displayId: DISPLAY_CONTAINER_ID,
    renderMode:graphics?"graphics":"text",
  };
  const emit = (patch: Partial<CaptureDiagnostic>) => {
    diagnostic = {...diagnostic, ...patch};
    try { onDiagnostic?.({...diagnostic}); } catch { /* Diagnostics cannot break input. */ }
  };
  const stop = () => {
    if (closed) return;
    closed = true; registered = false; revision++;
    unsubscribe?.(); unsubscribe = undefined;
    signal?.removeEventListener("abort", stop);
    if (shared.owner === owner) shared.owner = undefined;
    emit({phase: diagnostic.phase === "error" ? "error" : "disconnected"});
  };
  const owner: Owner = {stop};
  shared.owner = owner;
  signal?.addEventListener("abort", stop, {once: true});
  const check = () => {
    if (closed || shared.owner !== owner) throw new Error("Even session ended. Reconnect to register input.");
  };
  const enqueue = <T>(operation: () => Promise<T>): Promise<T> => {
    const next = shared.queue.catch(() => {}).then(async () => { check(); return operation(); });
    shared.queue = next;
    return next;
  };
  const paint=async(isCurrent:()=>boolean=()=>!closed&&shared.owner===owner)=>{
    if(graphics){
      let accepted=false;
      try{accepted=await host.paint!(content,svg,isCurrent);check();}catch{check();}
      if(!isCurrent())return;
      if(accepted){emit({operation:"update",result:true,renderMode:"graphics",graphicsResult:true});return;}
      // Native graphics is optional. Recover to text without retiring input or changing state.
      graphics=false;lastPaint="";
      const restored=await host.rebuild(capturePageWithMenu(content,options.menuObject,false));check();
      if(!restored)throw new Error("HUD graphics and text fallback were rejected. Reconnect to continue.");
      emit({operation:"rebuild",result:true,renderMode:"text",graphicsResult:false});
      return;
    }
    if(content===lastPaint)return;
    const result=await host.upgrade({containerID:DISPLAY_CONTAINER_ID,containerName:"manifest-hud",content});check();
    emit({operation:"update",result,renderMode:"text"});
    if(!result)throw new Error("Even display update rejected. Re-register input or reconnect.");
    lastPaint=content;
  };
  try {
    // Subscribe before registration, not after the host's first input window.
    unsubscribe = host.subscribe(event => {
      if (closed || shared.owner !== owner) return;
      const summary = eventSummary(event);
      if (summary) emit({events: diagnostic.events + 1, lastEvent: summary,
        ...(registered ? {phase: "receiving" as const} : {})});
      const system = (event as {sysEvent?: {eventType?: number}})?.sysEvent;
      if (system?.eventType === 7 || system?.eventType === 6) {
        // A host/system exit is not vetoable. Never render into its dead page.
        emit({operation: "exit", result: true}); stop(); return;
      }
      if (registered) onEvent(event);
    });
  } catch (error) { stop(); throw error; }
  const register = () => enqueue(async () => {
    registered = false;
    const operation = shared.created ? "rebuild" : "startup";
    emit({phase: "registering", operation, result: null, registrationMethod: operation, registrationResult: null});
    try {
      let result = operation === "startup"
        ? await host.create(capturePageWithMenu(content, options.menuObject,graphics))
        : await host.rebuild(capturePageWithMenu(content, options.menuObject,graphics));
      if(graphics&&!(operation==="startup"?result===0:result===true)){
        graphics=false;
        emit({renderMode:"text",graphicsResult:false});
        result=operation==="startup"?await host.create(capturePageWithMenu(content,options.menuObject))
          :await host.rebuild(capturePageWithMenu(content,options.menuObject));
      }
      // Remember successful startup even if an abort happened while native
      // was executing: a later owner must rebuild, not issue startup twice.
      if (operation === "startup" && result === 0) shared.created = true;
      check();
      emit({operation, result, registrationResult: result});
      if (!(operation === "startup" ? result === 0 : result === true)) {
        emit({phase: "error"});
        throw new Error(`Even ${operation} rejected (SDK result ${String(result)}). Reload the official host and reconnect; no app data was changed.`);
      }
      registered = true;
      lastPaint="";
      emit({phase: "registered", registration: diagnostic.registration + 1});
      if(graphics)await paint();
      console.info(`[manifest capture] ${operation} accepted; input=1 display=2; awaiting input`);
    } catch (error) {
      if (!closed) emit({phase: "error"});
      throw error;
    }
  });
  const session: CaptureSession = {
    register,
    update(nextContent,nextSvg) {
      const generation = revision;
      const frame=++frameRevision;
      return enqueue(async () => {
        if (generation !== revision||frame!==frameRevision) return;
        if (!registered) throw new Error("Input registration is unavailable. Re-register input or reconnect.");
        content = fitText(nextContent);
        svg=nextSvg;
        try {
          await paint(()=>generation===revision&&frame===frameRevision&&!closed);
        } catch (error) { registered = false; if (!closed) emit({phase: "error"}); throw error; }
      });
    },
    exit() {
      if (exitPromise) return exitPromise;
      // Invalidate queued display writes immediately; the actual exit command
      // remains serialized behind any already-in-flight native command.
      registered = false; revision++;
      exitPromise = enqueue(async () => {
        try {
          const result = await host.exit();
          if (closed && result === true) return true; // Host may emit SYSTEM_EXIT before its RPC resolves.
          check(); emit({operation: "exit", result});
          if (result !== true) throw new Error("System exit rejected. Reconnect.");
          stop();
          return result;
        } catch (error) { if (!closed) emit({phase: "error", operation: "exit", result: false}); throw error; }
      });
      return exitPromise;
    },
    disconnect: stop,
  };
  try { await register(); check(); return session; }
  catch (error) { stop(); throw error; }
}
