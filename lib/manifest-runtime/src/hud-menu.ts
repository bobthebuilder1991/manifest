import type {AppSpec} from "./index.ts";

export const MAX_CONTEXT_MENU_ITEMS = 10;
const SCREEN_SLOTS_WITH_OVERFLOW = MAX_CONTEXT_MENU_ITEMS - 1;
const MORE_KEY = "__manifest_more_screens_v1";

export type ManifestMenuItem = {itemName: string; itemID: number};
export type ManifestMenu = {menuObject: {menuItems: ManifestMenuItem[]}; screenByItemId: Map<number, string>;
  moreItemId?: number; overflowScreenIds: string[]};

function utf8Length(value: string) {
  let bytes=0;
  for(const char of value){
    const cp=char.codePointAt(0)!;
    bytes+=cp<=0x7f?1:cp<=0x7ff?2:cp<=0xffff?3:4;
  }
  return bytes;
}
export function truncateMenuName(value: string, maxBytes=32) {
  let result="";
  for(const char of value.trim()){
    if(utf8Length(result+char)>maxBytes)break;
    result+=char;
  }
  return result||"Screen";
}
function stableMenuId(value: string) {
  let hash=0x811c9dc5;
  for(const char of value){
    const cp=char.codePointAt(0)!;
    const bytes=cp<=0x7f?[cp]:cp<=0x7ff?[0xc0|(cp>>6),0x80|(cp&0x3f)]:
      cp<=0xffff?[0xe0|(cp>>12),0x80|((cp>>6)&0x3f),0x80|(cp&0x3f)]:
      [0xf0|(cp>>18),0x80|((cp>>12)&0x3f),0x80|((cp>>6)&0x3f),0x80|(cp&0x3f)];
    for(const byte of bytes){
    hash^=byte;hash=Math.imul(hash,0x01000193);
    }
  }
  return (hash>>>0)||1;
}
function allocateIds(keys: string[]) {
  const result=new Map<string,number>(),used=new Set<number>();
  for(const key of [...keys].sort()){
    let id=stableMenuId(key);
    while(used.has(id)){id=id===0xffffffff?1:id+1;}
    used.add(id);result.set(key,id);
  }
  return result;
}

/** Screen shortcuts are derived from stable screen IDs, never array indexes. */
export function createScreenMenu(spec: Pick<AppSpec,"screens">): ManifestMenu {
  const overflow=spec.screens.length>MAX_CONTEXT_MENU_ITEMS
    ? spec.screens.slice(SCREEN_SLOTS_WITH_OVERFLOW) : [];
  const direct=overflow.length ? spec.screens.slice(0,SCREEN_SLOTS_WITH_OVERFLOW) : spec.screens;
  const keys=[...direct.map(s=>s.id),...(overflow.length?[MORE_KEY]:[])];
  const ids=allocateIds(keys);
  const screenByItemId=new Map<number,string>();
  const menuItems=direct.map(screen=>{
    const itemID=ids.get(screen.id)!;screenByItemId.set(itemID,screen.id);
    return {itemName:truncateMenuName(screen.title),itemID};
  });
  const moreItemId=overflow.length?ids.get(MORE_KEY):undefined;
  if(moreItemId!==undefined)menuItems.push({itemName:"More screens",itemID:moreItemId});
  return {menuObject:{menuItems},screenByItemId,...(moreItemId!==undefined?{moreItemId}:{}),
    overflowScreenIds:overflow.map(s=>s.id)};
}
