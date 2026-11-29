import { createRoot } from "react-dom/client";
import { useEffect, useRef, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ErrorBoundary } from "@/components/error-boundary";
import GlassesHub from "@/pages/glasses-hub";
import { HUB_SPEC } from "@/lib/glasses-hub-controller";
import { microphoneOptions } from "@/lib/microphone-options";
import { errMsg } from "@/lib/api";
import { manifestRequest, redeemDevicePair, setDeviceTransport, startDevicePair,
  getDeviceSession, revokeCurrentDeviceSession, type DeviceChallenge, type DeviceAccess } from "@workspace/api-client-react";
import { pairingFrame } from "./pairing-frame";
import config from "../../native-hub.config.json";
import type { connectEven } from "@/lib/even-bridge";
import "@/index.css";
import "./native.css";

type Access = DeviceAccess & { token: string; expiresAt: string };
const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
function NativeHub() {
  const [generation, restart] = useState(0), [challenge, setChallenge] = useState<DeviceChallenge | null>(null);
  const [access, setAccess] = useState<Access | null>(null), [error, setError] = useState("");
  const current = useRef<Access | null>(null), ending = useRef(false);
  current.current = access;
  function clearAccess(message: string) {
    if (ending.current) return;
    ending.current = true; current.current = null;
    setDeviceTransport(null); client.clear(); setAccess(null); setChallenge(null); setError(message);
    restart(n => n + 1);
  }
  async function end() {
    try { await revokeCurrentDeviceSession(); }
    catch { /* Local credentials are cleared even if the network is unavailable. */ }
    clearAccess("Pairing ended. You can generate a new code.");
  }
  useEffect(() => {
    let cancelled = false, busy = false, paired = false, failed = false;
    let linked: Awaited<ReturnType<typeof connectEven>> | null = null;
    let interval: ReturnType<typeof setInterval> | undefined, pairValue: DeviceChallenge | null = null;
    let inFlight: AbortController | null = null;
    const abort = new AbortController();
    ending.current = false; setError(""); setChallenge(null);
    setDeviceTransport({ origin: config.origin, token: null, onExpired: () => {} });
    async function show(failure = false, userCode = "") {
      if (!linked || cancelled) return;
      const frame = pairingFrame(config.origin, userCode, failure);
      await linked.update(undefined, frame.label, frame.text, frame.svg);
    }
    async function poll(pair: DeviceChallenge) {
      if (busy || cancelled || paired || failed) return;
      if (Date.parse(pair.expiresAt) <= Date.now()) {
        failed = true; setError("Pairing code expired. Click on the glasses or generate a new code."); await show(true); return;
      }
      busy = true; inFlight = new AbortController();
      const timeout = setTimeout(() => inFlight?.abort(), 12_000);
      try {
        const result = await redeemDevicePair({ deviceId: pair.deviceId, deviceSecret: pair.deviceSecret }, { signal: inFlight.signal });
        if (cancelled) return;
        if (result.status === "paired") {
          if (!result.token || !result.expiresAt) throw Error("The device session was not delivered. Pair again.");
          paired = true; clearInterval(interval);
          linked?.disconnect(); linked = null;
          setDeviceTransport({ origin: config.origin, token: result.token,
            onExpired: () => clearAccess("This device session expired or was revoked. Generate a new code.") });
          setChallenge(null); setAccess(result as Access);
        }
      } catch (e) {
        // A lost redemption response is deliberately NOT replayed: it might
        // already have consumed the code. A fresh pairing is the safe recovery.
        if (!cancelled) { failed = true; clearInterval(interval); setError(errMsg(e, "Pairing could not finish. Generate a fresh code.")); await show(true); }
      } finally { clearTimeout(timeout); busy = false; inFlight = null; }
    }
    void (async () => {
      try {
        if (!microphoneOptions(window).host) throw Error("Open this installable package in the official Even host. Use the companion /hub page in an ordinary browser.");
        const { connectEven } = await import("@/lib/even-bridge");
        linked = await connectEven(HUB_SPEC, () => ({}), gesture => {
          if (gesture === "double") { cancelled = true; clearInterval(interval); abort.abort(); inFlight?.abort(); void linked?.exit(); return; }
          if (gesture === "click" && failed) restart(n => n + 1);
          else if (gesture === "click" && pairValue) void poll(pairValue);
        }, undefined, { signal: abort.signal, menuOverride: { menuItems: [
          { itemID: 51001, itemName: "Check pairing" }, { itemID: 51002, itemName: "Exit Manifest" },
        ] }, onMenuItem: id => { if (id === 51002) { cancelled = true; clearInterval(interval); inFlight?.abort(); void linked?.exit(); }
          else if (failed) restart(n => n + 1); else if (pairValue) void poll(pairValue); } });
        if (cancelled) { linked.disconnect(); linked = null; return; }
        const frame = pairingFrame(config.origin, "--------");
        await linked.update(undefined, frame.label, frame.text, frame.svg);
        const pair = await startDevicePair({ signal: abort.signal });
        if (cancelled) return;
        pairValue = pair; setChallenge(pair); await show(false, pair.userCode);
        interval = setInterval(() => { void poll(pair); }, 2000);
      } catch (e) { if (!cancelled) { failed = true; setError(errMsg(e)); await show(true).catch(() => {}); } }
    })();
    return () => { cancelled = true; abort.abort(); inFlight?.abort(); clearInterval(interval); linked?.disconnect(); };
  }, [generation]);
  useEffect(() => {
    if (!access) return;
    let alive = true;
    const expires = setTimeout(() => clearAccess("Device session expired. Generate a new pairing code."),
      Math.max(0, Date.parse(access.expiresAt) - Date.now()));
    const heartbeat = setInterval(() => { void getDeviceSession().catch(e => {
      if (alive && e && typeof e === "object" && "status" in e && e.status === 401) clearAccess("Device session revoked. Pair again.");
    }); }, 15_000);
    return () => { alive = false; clearTimeout(expires); clearInterval(heartbeat); };
  }, [access]);
  useEffect(() => {
    const leave = () => {
      if (current.current) void manifestRequest("/api/device/session", { method: "DELETE", keepalive: true }).catch(() => {});
      current.current = null; setDeviceTransport(null);
    };
    window.addEventListener("pagehide", leave);
    return () => { leave(); window.removeEventListener("pagehide", leave); };
  }, []);
  if (access) return <GlassesHub native={{ microphoneConsent: access.microphoneConsent === true, onEnd: () => { void end(); } }} />;
  return <main className="native-setup"><p className="native-brand">manifest</p><h1>Pair your glasses</h1>
    <p>On your signed-in companion, open <a href={`${config.origin}/pair-device`} target="_blank" rel="noreferrer">{config.origin}/pair-device</a> and approve only the code displayed on your own glasses.</p>
    {challenge && <><strong className="native-code" data-testid="native-pair-code">{challenge.userCode}</strong><p>Waiting for approval. This code expires in five minutes.</p></>}
    <p>No microphone is listening. Optional recording consent is requested during approval. Sessions last one hour; closing this host requires pairing again. Tokens are never written to host storage.</p>
    {error && <p role="alert">{error}</p>}
    <button disabled={!error} onClick={() => restart(n => n + 1)}>Generate a new code</button>
    <p>OAuth connections and new permissions must be completed in the companion. Public submission is always separate.</p>
  </main>;
}
createRoot(document.getElementById("root")!).render(<ErrorBoundary><QueryClientProvider client={client}><TooltipProvider><NativeHub /></TooltipProvider></QueryClientProvider></ErrorBoundary>);
