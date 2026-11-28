import type { AppSpec } from "@workspace/api-client-react";

export type Gesture = "click" | "up" | "down" | "double";
export type EvenSession = { update(screenId?: string,focusLabel?:string): Promise<void>; disconnect(): void };
type ConnectFn = (spec: AppSpec, getRecords: () => Record<string, unknown>, onGesture: (g: Gesture) => void) => Promise<EvenSession>;

const mods = import.meta.glob("./even-bridge.ts");
export const bridgeAvailable = Object.keys(mods).length > 0;

export async function connectWithTimeout(
  spec: AppSpec,
  getRecords: () => Record<string, unknown>,
  onGesture: (g: Gesture) => void,
  timeoutMs = 20000,
): Promise<EvenSession> {
  const loader = Object.values(mods)[0];
  if (!loader) throw new Error("The Even Realities bridge is not included in this build.");
  const mod = (await loader()) as { connectEven: ConnectFn };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, rej) => {
    timer = setTimeout(() => rej(new Error(`No glasses responded within ${Math.round(timeoutMs / 1000)} seconds.`)), timeoutMs);
  });
  try {
    return await Promise.race([mod.connectEven(spec, getRecords, onGesture), timeout]);
  } finally {
    clearTimeout(timer);
  }
}
