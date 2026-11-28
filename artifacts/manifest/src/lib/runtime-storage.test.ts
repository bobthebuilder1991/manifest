import test from "node:test";
import assert from "node:assert/strict";
import { clearLocal, loadLocal, saveLocal } from "./runtime.ts";

const values=new Map<string,string>();
Object.defineProperty(globalThis,"localStorage",{
  configurable:true,value:{
    getItem:(key:string)=>values.get(key)??null,
    setItem:(key:string,value:string)=>{values.set(key,value);},
    removeItem:(key:string)=>{values.delete(key);},
  },
});

test("local-only records survive reload and remain app-isolated",()=>{
  values.clear();
  saveLocal("app-one",{counter:5,__manifestCollections:{items:[{id:"one"}]}});
  saveLocal("app-two",{counter:1,__manifestCollections:{items:[{id:"two"}]}});
  assert.equal(loadLocal("app-one")?.records.counter,5);
  assert.equal((loadLocal("app-one")?.records.__manifestCollections as any)?.items[0]?.id,"one");
  assert.equal(loadLocal("app-two")?.records.counter,1);
  clearLocal("app-one");
  assert.equal(loadLocal("app-one"),null);
  assert.equal(loadLocal("app-two")?.records.counter,1);
});
