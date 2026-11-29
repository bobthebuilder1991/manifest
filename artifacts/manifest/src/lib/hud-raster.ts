/** Browser/Even-WebView rasterization; copied unchanged into standalone source.
 * No network resources, user data storage, or provider access. */
export type HudTile={containerID:number;containerName:string;imageData:number[];key:string};
export const HUD_TILES=Array.from({length:4},(_,i)=>({
  containerID:3+i,containerName:`manifest-v${i}`,xPosition:(i%2)*288,yPosition:Math.floor(i/2)*144,width:288,height:144,
}));
const bridgeQueues=new WeakMap<object,Promise<unknown>>();
export function queueHudBridge<T>(bridge:object,call:()=>Promise<T>):Promise<T>{
  const next=(bridgeQueues.get(bridge)??Promise.resolve()).catch(()=>{}).then(call);
  bridgeQueues.set(bridge,next);
  return next;
}
export async function rasterizeHudSvg(svg:string):Promise<HudTile[]>{
  const image=new Image();
  const url=URL.createObjectURL(new Blob([svg],{type:"image/svg+xml"}));
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{
    await new Promise<void>((resolve,reject)=>{
      image.onload=()=>resolve();image.onerror=()=>reject(new Error("HUD image could not be rendered."));
      timer=setTimeout(()=>reject(new Error("HUD image rendering timed out.")),4000);image.src=url;
    });
    const canvas=document.createElement("canvas");canvas.width=576;canvas.height=288;
    const ctx=canvas.getContext("2d");if(!ctx)throw new Error("HUD image rendering is unavailable.");
    ctx.fillStyle="#000";ctx.fillRect(0,0,576,288);ctx.drawImage(image,0,0,576,288);
    const tiles:HudTile[]=[];
    for(const tile of HUD_TILES){
      const target=document.createElement("canvas");target.width=288;target.height=144;
      const out=target.getContext("2d");if(!out)throw new Error("HUD image rendering is unavailable.");
      const pixels=ctx.getImageData(tile.xPosition,tile.yPosition,288,144);
      for(let p=0;p<pixels.data.length;p+=4){
        // Manifest Green's peak channel is 246. Map it to the brightest native
        // monochrome level rather than needlessly dimming the primary ink.
        const level=Math.min(15,Math.round(Math.max(pixels.data[p]!,pixels.data[p+1]!,pixels.data[p+2]!)*15/246))*17;
        pixels.data[p]=level;pixels.data[p+1]=level;pixels.data[p+2]=level;pixels.data[p+3]=255;
      }
      out.putImageData(pixels,0,0);
      const data=target.toDataURL("image/png").split(",")[1]!;
      tiles.push({...tile,key:data,imageData:Array.from(atob(data),c=>c.charCodeAt(0))});
    }
    return tiles;
  }finally{if(timer)clearTimeout(timer);URL.revokeObjectURL(url);}
}
export function createHudPainter(send:(tile:HudTile)=>Promise<boolean>,rasterize=rasterizeHudSvg){
  const cache=new Map<number,string>();let previousSvg="";
  return async(_text:string,svg?:string,isCurrent:()=>boolean=()=>true)=>{
    if(!svg)throw new Error("A HUD visual scene was not supplied.");
    if(svg===previousSvg)return true;
    const tiles=await rasterize(svg);
    for(const tile of tiles){
      if(!isCurrent())return true;
      if(cache.get(tile.containerID)===tile.key)continue;
      if(!await send(tile))return false;
      cache.set(tile.containerID,tile.key);
    }
    if(isCurrent())previousSvg=svg;
    return true;
  };
}
