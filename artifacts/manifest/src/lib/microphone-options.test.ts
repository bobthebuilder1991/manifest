import test from "node:test";
import assert from "node:assert/strict";
import {microphoneOptions,recordingMime} from "./microphone-options.ts";
test("ordinary Android Chrome defaults to device microphone without enabling Even-only paths",()=>{
  const result=microphoneOptions({isSecureContext:true,navigator:{mediaDevices:{getUserMedia(){}}},MediaRecorder:function(){}});
  assert.deepEqual(result,{browser:true,host:false,defaultSource:"browser"});
});
test("typed input remains available for insecure/unsupported browsers; host transport is separately detected",()=>{
  assert.equal(microphoneOptions({}).defaultSource,"typed");
  assert.equal(microphoneOptions({flutter_inappwebview:{callHandler(){}}}).host,true);
  assert.equal(microphoneOptions({MediaRecorder:function(){}}).browser,false);
});
test("MIME negotiation prefers Chrome Opus and allows Safari AAC or browser default",()=>{
  assert.equal(recordingMime(m=>m.includes("webm")),"audio/webm;codecs=opus");
  assert.equal(recordingMime(m=>m==="audio/mp4"),"audio/mp4");
  assert.equal(recordingMime(()=>false),undefined);
});
