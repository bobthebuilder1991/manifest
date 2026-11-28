import {
  waitForEvenAppBridge, TextContainerProperty, TextContainerUpgrade,
  CreateStartUpPageContainer, OsEventTypeList,
  AudioInputSource,
} from "@evenrealities/even_hub_sdk";
import type { AudioBridge } from "./even-audio-capture";
import { AppSpecSchema, renderScreen, type Records } from "@workspace/manifest-runtime";

/** Called only after a user's explicit per-recording consent. */
export async function loadEvenAudioBridge() {
  const bridge = await waitForEvenAppBridge();
  const audioBridge: AudioBridge = {
    audioControl: (open, source) => bridge.audioControl(open,
      source === "phone" ? AudioInputSource.Phone : AudioInputSource.Glasses),
    onEvenHubEvent: listener => bridge.onEvenHubEvent(listener),
  };
  return {
    bridge: audioBridge,
    async prepare() {
      const result = await bridge.createStartUpPageContainer(new CreateStartUpPageContainer({
        containerTotalNum: 1, textObject: [new TextContainerProperty({
          containerID: 1, containerName: "dictation", xPosition: 0, yPosition: 0,
          width: 576, height: 288, isEventCapture: 1,
          content: "Manifest dictation\n\nMicrophone requested.\nStop or cancel on your phone.",
        })],
      }));
      if (result !== 0) throw new Error(`No usable Even host or startup page rejected (${result}). Open Manifest inside the official Even app or simulator with microphone permission, or use Browser microphone.`);
    },
  };
}

export async function connectEven(
  input:unknown, getRecords:()=>Records, onGesture:(gesture:"click"|"up"|"down"|"double")=>void,
):Promise<{update:(screenId?:string,focusLabel?:string)=>Promise<void>;disconnect:()=>void}> {
  const spec=AppSpecSchema.parse(input);
  let timer:ReturnType<typeof setTimeout>;
  const bridge=await Promise.race([
    waitForEvenAppBridge(),
    new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error("No Even bridge detected. Open this app inside the official simulator or Even app. Browser preview does not connect directly over Bluetooth.")),6000);}),
  ]).finally(()=>clearTimeout(timer));
  let activeScreen=spec.screens[0]!.id;
  const result=await bridge.createStartUpPageContainer(new CreateStartUpPageContainer({
    containerTotalNum:1,textObject:[new TextContainerProperty({
      containerID:1,containerName:"manifest",xPosition:0,yPosition:0,width:576,height:288,
      borderWidth:0,paddingLength:4,isEventCapture:1,content:renderScreen(spec,getRecords(),activeScreen),
    })],
  }));
  if(result!==0) throw new Error(`Even bridge rejected layout (code ${result}).`);
  const unsubscribe=bridge.onEvenHubEvent(event=>{
    const e=event.textEvent??event.listEvent;
    if(!e) return;
    switch(e.eventType) {
      case OsEventTypeList.CLICK_EVENT: case undefined: onGesture("click"); break;
      case OsEventTypeList.SCROLL_TOP_EVENT: onGesture("up"); break;
      case OsEventTypeList.SCROLL_BOTTOM_EVENT: onGesture("down"); break;
      case OsEventTypeList.DOUBLE_CLICK_EVENT:
        onGesture("double");
        if(activeScreen===spec.screens[0]!.id) void bridge.shutDownPageContainer(1);
        else activeScreen=spec.screens[0]!.id;
        break;
    }
  });
  return {
    async update(screenId,focusLabel) {
      if(screenId) activeScreen=screenId;
      const lines=renderScreen(spec,getRecords(),activeScreen).split("\n");
      if(focusLabel) lines[1]=`> ${focusLabel.slice(0,44)}`;
      const ok=await bridge.textContainerUpgrade(new TextContainerUpgrade({
        containerID:1,containerName:"manifest",content:lines.join("\n"),
      }));
      if(!ok) throw new Error("Even display update failed.");
    },
    disconnect:unsubscribe,
  };
}
