type RecoveryStorage=Pick<Storage,"getItem"|"setItem">;
const key=(path:string)=>`manifest:render-recovery:${path}`;
const lifetime=5*60*1000;

/** Fixed same-origin navigation, independent of the failing router subtree. */
export function recoveryLibraryHref(base:string):string {
  const prefix=base.replace(/\/+$/,"");
  const safe=prefix===""||(/^\/(?!\/)[a-zA-Z0-9_/-]+$/.test(prefix)&&!prefix.split("/").includes(".."));
  return `${safe?prefix:""}/library`;
}
export function recentRecovery(storage:RecoveryStorage|undefined,path:string,now=Date.now()):boolean {
  try {
    const raw=storage?.getItem(key(path));
    const time=raw?Number(raw):NaN;
    return Number.isFinite(time)&&now>=time&&now-time<lifetime;
  } catch { return false; } // Blocked storage must never block recovery.
}
/** Document GET only: no mutation retry, cache deletion, sign-out or data reset. */
export function reloadSavedPage(reload:()=>void,storage:RecoveryStorage|undefined,path:string,now=Date.now()):void {
  try { storage?.setItem(key(path),String(now)); } catch { /* Reload works without storage. */ }
  reload();
}
