import {hasEvenHost} from "@workspace/manifest-runtime";
/** Transport presence is not proof of hardware or microphone permission. */
export function microphoneOptions(scope: {
  isSecureContext?: boolean;
  navigator?: {mediaDevices?: {getUserMedia?: unknown}};
  MediaRecorder?: unknown;
  flutter_inappwebview?: {callHandler?: unknown};
  __TAURI__?:{core?:{invoke?:unknown}};
  __TAURI_INTERNALS__?:{invoke?:unknown};
}) {
  const browser = scope.isSecureContext === true &&
    typeof scope.navigator?.mediaDevices?.getUserMedia === "function" &&
    typeof scope.MediaRecorder === "function";
  const host = hasEvenHost(scope);
  return {browser, host, defaultSource: browser ? "browser" as const : "typed" as const};
}

export function recordingMime(supports: (mime: string) => boolean) {
  return ["audio/webm;codecs=opus","audio/webm","audio/ogg;codecs=opus","audio/mp4"]
    .find(mime => supports(mime));
}
