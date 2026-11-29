import type { AppSpec } from "@workspace/api-client-react";
import type { CaptureDiagnostic, HudTraceSink } from "@workspace/manifest-runtime";
import {hasEvenHost} from "@workspace/manifest-runtime";

export type Gesture = "click" | "up" | "down" | "double";
export type EvenSession = { update(screenId?: string,focusLabel?:string,text?:string,svg?:string): Promise<void>; register(): Promise<void>; diagnose(): void; exit(): Promise<unknown>; disconnect(): void };
type ConnectFn = (spec: AppSpec, getRecords: () => Record<string, unknown>, onGesture: (g: Gesture) => void,
  loader?: unknown, options?: {signal?: AbortSignal; onDiagnostic?: (d: CaptureDiagnostic) => void; trace?: HudTraceSink; onMenuItem?:(itemID:number)=>void}) => Promise<EvenSession>;

const mods = import.meta.glob("./even-bridge.ts");
export const bridgeAvailable = Object.keys(mods).length > 0;

export async function connectWithTimeout(
  spec: AppSpec,
  getRecords: () => Record<string, unknown>,
  onGesture: (g: Gesture) => void,
  timeoutMs = 20000,
  options: {signal?: AbortSignal; onDiagnostic?: (d: CaptureDiagnostic) => void; trace?: HudTraceSink; onMenuItem?:(itemID:number)=>void} = {},
): Promise<EvenSession> {
  if(!hasEvenHost(typeof window==="undefined"?undefined:window))
    throw new Error("Browser preview: glasses connection requires the official Even app or simulator. Use this device's microphone, typing and manual controls here.");
  const loader = Object.values(mods)[0];
  if (!loader) throw new Error("The Even Realities bridge is not included in this build.");
  const mod = (await loader()) as { connectEven: ConnectFn };
  const controller = new AbortController();
  const cancel = () => controller.abort();
  options.signal?.addEventListener("abort", cancel, {once: true});
  if (options.signal?.aborted) controller.abort();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, rej) => {
    timer = setTimeout(() => { controller.abort(); rej(new Error(`No glasses responded within ${Math.round(timeoutMs / 1000)} seconds.`)); }, timeoutMs);
  });
  try {
    return await Promise.race([mod.connectEven(spec, getRecords, onGesture, undefined,
      {signal: controller.signal, onDiagnostic: options.onDiagnostic, trace: options.trace, onMenuItem:options.onMenuItem}), timeout]);
  } catch (error) {
    controller.abort();
    throw error;
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", cancel);
  }
}
