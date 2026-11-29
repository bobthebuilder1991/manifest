import {z} from "zod";

export const CalendarStepSchema=z.discriminatedUnion("kind",[
  z.object({kind:z.literal("calendarRead"),label:z.string().min(1).max(120),
    timeMin:z.string().datetime({offset:true}),timeMax:z.string().datetime({offset:true}),
    timeZone:z.string().min(1).max(100),query:z.string().max(150).optional()}).strict(),
  z.object({kind:z.literal("calendarCreate"),label:z.string().min(1).max(120),
    summary:z.string().trim().min(1).max(150),startLocal:z.string(),endLocal:z.string(),
    timeZone:z.string().min(1).max(100)}).strict(),
]);
export type CalendarStep=z.infer<typeof CalendarStepSchema>;
/** Same compact, ephemeral text for browser preview and native text-container updates. */
export function formatCalendarHud(text:string){
  const lines:string[]=[];
  for(const paragraph of text.split("\n")){
    let line="";
    for(const word of paragraph.split(/\s+/).filter(Boolean)){
      if((line+" "+word).trim().length>44){
        if(line)lines.push(line);
        line="";
        for(let start=0;start<word.length-44;start+=44)lines.push(word.slice(start,start+44));
        line=word.slice(Math.floor((word.length-1)/44)*44);
      }else line=(line+" "+word).trim();
    }
    if(line)lines.push(line);
  }
  return ["GOOGLE CALENDAR",...lines.slice(0,7),...(lines.length>7?["More on your companion."]:[])].join("\n");
}
export function validTimeZone(zone:string){
  try{new Intl.DateTimeFormat("en-US",{timeZone:zone}).format();return true;}catch{return false;}
}
function civil(instant:number,zone:string){
  const parts=new Intl.DateTimeFormat("en-CA",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit",
    hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).formatToParts(instant);
  const p=Object.fromEntries(parts.map(v=>[v.type,v.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`;
}
/** Resolve a civil appointment without silently guessing a DST fold or normalizing a nonexistent time. */
export function calendarInstant(local:string,zone:string){
  if(!validTimeZone(zone))throw new Error("Which timezone should this appointment use?");
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(local))throw new Error("Use an exact appointment date and time.");
  const naive=Date.parse(`${local}Z`);
  if(!Number.isFinite(naive)||new Date(naive).toISOString().slice(0,19)!==local)throw new Error("That appointment date is invalid.");
  const offsets=new Set<number>();
  for(let h=-36;h<=36;h+=6){
    const instant=naive+h*3600000;
    offsets.add(Date.parse(`${civil(instant,zone)}Z`)-instant);
  }
  const matches=[...offsets].map(offset=>naive-offset).filter(instant=>civil(instant,zone)===local);
  if(matches.length!==1)throw new Error(matches.length
    ?"That time occurs twice because clocks change. Which UTC offset do you intend? Choose an unambiguous time or specify a fixed-offset timezone."
    :"That local time does not exist because clocks change. Which other time should I use?");
  return new Date(matches[0]!).toISOString();
}
export function calendarStepDetails(input:unknown){
  const step=CalendarStepSchema.parse(input);
  if(!validTimeZone(step.timeZone))throw new Error("Which timezone should Calendar use?");
  if(step.kind==="calendarRead"){
    const span=Date.parse(step.timeMax)-Date.parse(step.timeMin);
    if(span<=0||span>31*86400000)throw new Error("Choose a Calendar read range of up to 31 days.");
    return {step,label:`Read primary Calendar (${step.timeZone}): ${step.timeMin} to ${step.timeMax}`};
  }
  const start=calendarInstant(step.startLocal,step.timeZone),end=calendarInstant(step.endLocal,step.timeZone);
  if(Date.parse(end)<=Date.parse(start)||Date.parse(end)-Date.parse(start)>7*86400000)
    throw new Error("An appointment must end after it starts and last no more than seven days.");
  return {step,start,end,label:`Create “${step.summary}” on your primary Google Calendar\n${step.startLocal.replace("T"," ")} – ${step.endLocal.replace("T"," ")}\nTimezone: ${step.timeZone}\nUTC: ${start} – ${end}`};
}
