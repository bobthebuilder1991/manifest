import test from "node:test";
import assert from "node:assert/strict";
import {createScreenMenu, truncateMenuName, MAX_CONTEXT_MENU_ITEMS} from "./hud-menu.ts";
import {AppSpecSchema, applyAction, createHudController, initializeRecords} from "./index.ts";

function app(count:number){
  return AppSpecSchema.parse({schemaVersion:2,name:"Field app",description:"Navigate generated screens",category:"Utilities",
    permissions:[],screens:Array.from({length:count},(_,i)=>({id:`screen_${i}`,title:`Generated Screen ${i}`,blocks:[
      {id:`count_${i}`,type:"counter",label:`Count ${i}`}]}))});
}

test("context-menu screen shortcuts have stable unique identifiers and fit official UTF-8 limits",()=>{
  const spec=app(8),a=createScreenMenu(spec),b=createScreenMenu({...spec,screens:[...spec.screens].reverse()});
  assert.equal(a.menuObject.menuItems.length,8);assert.equal(a.moreItemId,undefined);
  for(const item of a.menuObject.menuItems){
    assert.ok(item.itemID>0&&item.itemID<=0xffffffff);
    assert.ok(new TextEncoder().encode(item.itemName).length<=32);
  }
  assert.equal(new Set(a.menuObject.menuItems.map(item=>item.itemID)).size,8);
  for(const screen of spec.screens){
    const item=a.menuObject.menuItems.find(entry=>a.screenByItemId.get(entry.itemID)===screen.id)!;
    assert.equal(b.menuObject.menuItems.find(entry=>entry.itemName===screen.title)?.itemID,item.itemID);
  }
  assert.equal(truncateMenuName("🧪".repeat(20)).length,16);
  assert.equal(Array.from(truncateMenuName("🧪".repeat(20))).length,8);
});

test("more than ten generated screens expose nine stable shortcuts and cycle all overflow destinations",()=>{
  const spec=app(15),menu=createScreenMenu(spec);
  assert.equal(menu.menuObject.menuItems.length,MAX_CONTEXT_MENU_ITEMS);
  assert.equal(menu.overflowScreenIds.length,6);
  assert.equal(menu.menuObject.menuItems.at(-1)?.itemName,"More screens");
  assert.equal(new Set(menu.menuObject.menuItems.map(item=>item.itemID)).size,10);
  const records=initializeRecords(spec);
  let calls=0;
  const controller=createHudController({spec:()=>spec,records:()=>records,changed:()=>{},execute:()=>{calls++;},exit:()=>{}});
  const first=menu.menuObject.menuItems[0]!;
  assert.equal(controller.menuItem(first.itemID),true);
  assert.equal(controller.view().screenId,"screen_0");assert.equal(controller.view().focus,0);
  const more=menu.moreItemId!;
  for(let i=0;i<6;i++){
    assert.equal(controller.menuItem(more),true);
    assert.equal(controller.view().screenId,`screen_${i+9}`);
  }
  controller.menuItem(more);assert.equal(controller.view().screenId,"screen_9");
  const edited=AppSpecSchema.parse({...spec,screens:[...spec.screens,{id:"screen_new",title:"New screen",blocks:[{id:"new_count",type:"counter",label:"New count"}]}]});
  const editedMenu=createScreenMenu(edited);
  assert.ok(editedMenu.menuObject.menuItems.some(entry=>entry.itemID===first.itemID));
  assert.equal(calls,0,"menu navigation never executes app actions or mutates its records");
});

test("menu screen selection resets focus, preserves records, and unknown/system menu IDs do nothing",()=>{
  const spec=app(3),records=initializeRecords(spec);
  records.count_0=4;
  const controller=createHudController({spec:()=>spec,records:()=>records,changed:()=>{},
    execute:input=>Object.assign(records,applyAction(spec,records,input)),exit:()=>{}});
  void controller.gesture("down");assert.equal(controller.view().focus,1);
  const menu=createScreenMenu(spec);
  const second=menu.menuObject.menuItems.find(item=>menu.screenByItemId.get(item.itemID)==="screen_2")!;
  assert.equal(controller.menuItem(second.itemID),true);
  assert.equal(controller.view().screenId,"screen_2");assert.equal(controller.view().focus,0);
  assert.equal(records.count_0,4);
  assert.equal(controller.menuItem(0),false);assert.equal(controller.menuItem(0xffffffff),false);
  assert.equal(records.count_0,4);
});

test("context-menu foreground open and close do not change focus or suspend the app",async()=>{
  const spec=app(2),records=initializeRecords(spec),controller=createHudController({
    spec:()=>spec,records:()=>records,changed:()=>{},execute:()=>{},exit:()=>{}});
  await controller.gesture("down");
  assert.equal(controller.view().focus,1);
  assert.equal(await controller.event({sysEvent:{eventType:4}}),false);
  assert.equal(controller.view().focus,1);assert.equal(controller.view().screenId,"screen_0");
  assert.equal(await controller.event({sysEvent:{eventType:5}}),false);
  assert.equal(controller.view().focus,1);assert.equal(controller.view().screenId,"screen_0");
  const item=createScreenMenu(spec).menuObject.menuItems[1]!;
  assert.equal(await controller.event({menuItemClickEvent:{itemID:item.itemID}}),true);
  assert.equal(controller.view().screenId,"screen_1");assert.equal(controller.view().focus,0);
});
