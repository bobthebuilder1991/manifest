/** SDK construction alone is not host detection: ordinary browsers get an SDK stub. */
export function hasEvenHost(scope:unknown):boolean{
  const host=scope as {flutter_inappwebview?:{callHandler?:unknown};
    __TAURI__?:{core?:{invoke?:unknown}};__TAURI_INTERNALS__?:{invoke?:unknown}}|null|undefined;
  return typeof host?.flutter_inappwebview?.callHandler==="function"||
    typeof host?.__TAURI__?.core?.invoke==="function"||typeof host?.__TAURI_INTERNALS__?.invoke==="function";
}
