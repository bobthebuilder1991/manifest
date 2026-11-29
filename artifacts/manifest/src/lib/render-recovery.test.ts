import test from "node:test";
import assert from "node:assert/strict";
import {recentRecovery,recoveryLibraryHref,reloadSavedPage} from "./render-recovery.ts";

test("recovery Library links stay fixed and inside valid artifact prefixes",()=>{
  assert.equal(recoveryLibraryHref("/"),"/library");
  assert.equal(recoveryLibraryHref(""),"/library");
  assert.equal(recoveryLibraryHref("/manifest/"),"/manifest/library");
  assert.equal(recoveryLibraryHref("/tools/manifest/"),"/tools/manifest/library");
  for(const invalid of ["https://example.com","//example.com","/../escape","/app?next=elsewhere","/app\\escape"])
    assert.equal(recoveryLibraryHref(invalid),"/library");
});
test("recent recovery is route-scoped, expires, and tolerates disabled storage",()=>{
  const entries=new Map<string,string>();
  const store={getItem:(k:string)=>entries.get(k)??null,setItem:(k:string,v:string)=>{entries.set(k,v);}};
  reloadSavedPage(()=>{},store,"/studio/fixture",1000);
  assert.equal(recentRecovery(store,"/studio/fixture",2000),true);
  assert.equal(recentRecovery(store,"/library",2000),false);
  assert.equal(recentRecovery(store,"/studio/fixture",1000+5*60*1000),false);
  assert.equal(recentRecovery(store,"/studio/fixture",999),false);
  assert.equal(recentRecovery(undefined,"/studio/fixture"),false);
  assert.equal(recentRecovery({getItem:()=>{throw Error("blocked");},setItem(){}}, "/studio/fixture"),false);
});
test("retry requests only document reload and never clears storage or depends on storage access",()=>{
  let reloads=0;
  const writes:Array<[string,string]>=[];
  reloadSavedPage(()=>{reloads++;},{getItem:()=>null,setItem:(k,v)=>{writes.push([k,v]);}},"/studio/fixture",1234);
  assert.equal(reloads,1);
  assert.deepEqual(writes,[["manifest:render-recovery:/studio/fixture","1234"]]);
  reloadSavedPage(()=>{reloads++;},{getItem:()=>null,setItem:()=>{throw Error("blocked");}},"/studio/fixture");
  assert.equal(reloads,2);
  assert.throws(()=>reloadSavedPage(()=>{throw Error("navigation blocked");},undefined,"/studio/fixture"),/navigation blocked/);
});
