import {useEffect,useRef,useState} from "react";
import {recentRecovery,recoveryLibraryHref,reloadSavedPage} from "@/lib/render-recovery";

function storage() {
  try { return window.sessionStorage; } catch { return undefined; }
}

/** Native navigation deliberately works without React Router or query context. */
export function RecoveryActions() {
  const [previous]=useState(()=>recentRecovery(storage(),window.location.pathname));
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const requested=useRef(false);
  useEffect(()=>{
    if(!busy)return;
    const timeout=setTimeout(()=>{
      requested.current=false;setBusy(false);
      setMessage("If reload did not start, use your browser’s Reload or Back to Library. No change was resent.");
    },5000);
    return()=>clearTimeout(timeout);
  },[busy]);
  function retry() {
    if(requested.current)return;
    requested.current=true;setBusy(true);
    setMessage("Reloading saved state. Your last change will not be submitted again.");
    try { reloadSavedPage(()=>window.location.reload(),storage(),window.location.pathname); }
    catch {
      requested.current=false;setBusy(false);
      setMessage("The browser blocked reload. Use your browser’s Reload or Back to Library. No change was resent.");
    }
  }
  return <div className="mt-4 min-w-0 space-y-3">
    {previous&&<p className="text-sm" data-testid="recovery-persistent">
      A reload was already requested recently. If this screen returns, the error is still happening.
      Go back to Library rather than repeating your saved change.
    </p>}
    <div className="flex flex-wrap justify-center gap-3">
      <button type="button" onClick={retry} disabled={busy}
        className="min-h-11 rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground disabled:opacity-60"
        data-testid="retry-saved-page">{busy?"Reloading…":"Try again"}</button>
      <a href={recoveryLibraryHref(import.meta.env.BASE_URL)}
        className="inline-flex min-h-11 items-center rounded-lg border border-current px-4 py-2 text-sm"
        data-testid="recovery-library">Back to Library</a>
    </div>
    <p className="text-sm" role="status" aria-live="polite">{message||"Try again reloads the saved page. It does not repeat an edit or other change."}</p>
    <p className="text-xs opacity-80">Saved data is not cleared. Unsent text may be lost when you reload or leave this page.</p>
  </div>;
}
