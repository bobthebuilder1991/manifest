import {randomBytes} from "node:crypto";
import {and,eq,gt} from "drizzle-orm";
import {manifestApps,manifestConfirmations} from "@workspace/db";
import {CreateCalendarEventResponse,GetAppCalendarResponse} from "@workspace/api-zod";
import {z} from "zod";
import {HttpError} from "./manifest-service";
import {personalCalendar,type CalendarTx} from "./calendar-service";

export const calendarEventInput=z.object({summary:z.string().trim().min(1).max(150),
  start:z.string().datetime({offset:true}),end:z.string().datetime({offset:true})})
  .refine(e=>Date.parse(e.end)>Date.parse(e.start),"End must be after start");
export function calendarEventView(e:any){
  return {id:e.id,summary:e.summary??"(Untitled)",start:e.start?.dateTime??e.start?.date??"",
    end:e.end?.dateTime??e.end?.date??"",
    allDay:!!e.start?.date,
    ...(typeof e.status==="string"?{status:e.status}:{}),
    ...(typeof e.start?.timeZone==="string"?{timeZone:e.start.timeZone}:{}),
    ...(typeof e.location==="string"?{location:e.location}:{}),
    ...(typeof e.description==="string"?{description:e.description}:{}),
    ...(typeof e.htmlLink==="string"&&e.htmlLink.startsWith("https:")?{htmlLink:e.htmlLink}:{})};
}
export async function calendarPermitted(tx:CalendarTx,owner:string,id:string,permission:string){
  const [app]=await tx.select().from(manifestApps).where(and(eq(manifestApps.id,id),eq(manifestApps.ownerId,owner))).for("update");
  if(!app)throw new HttpError(404,"App not found");
  // Hosted tool grants are explicit owner choices, independent of legacy generated screen definitions.
  if(!app.permissions.includes(permission))throw new HttpError(403,`Enable ${permission} for this app in its Calendar tab. No action was performed.`);
  return app;
}
export function createCalendarTools(service=personalCalendar){
  return {
    available(){try{service.configured();return true;}catch{return false;}},
    async read(tx:CalendarTx,owner:string,id:string,range?:{timeMin:string;timeMax:string;query?:string;pageToken?:string}){
      await calendarPermitted(tx,owner,id,"calendar.read");
      const current=await service.connection(tx,owner);
      const params=new URLSearchParams({timeMin:range?.timeMin??new Date().toISOString(),
        timeMax:range?.timeMax??new Date(Date.now()+7*86400000).toISOString(),
        singleEvents:"true",orderBy:"startTime",maxResults:"50"});
      if(range?.query)params.set("q",range.query);
      if(range?.pageToken)params.set("pageToken",range.pageToken);
      const response=await service.request(tx,owner,current,`/calendar/v3/calendars/primary/events?${params}`);
      const data=z.object({items:z.array(z.any()).optional(),nextPageToken:z.string().optional()}).safeParse(await response.json().catch(()=>null));
      if(!data.success)throw new HttpError(502,"Google returned an unrecognized Calendar read response.");
      const parsed=GetAppCalendarResponse.safeParse({source:"Google Calendar · live · requested range",events:(data.data.items??[]).map(calendarEventView),
        ...(data.data.nextPageToken?{nextPageToken:data.data.nextPageToken}:{})});
      if(!parsed.success)throw new HttpError(502,"Google returned an unrecognized Calendar event.");
      return parsed.data;
    },
    async prepare(tx:CalendarTx,owner:string,id:string,input:unknown){
      const app=await calendarPermitted(tx,owner,id,"calendar.write");
      const current=await service.connection(tx,owner),event=calendarEventInput.parse(input),token=randomBytes(24).toString("hex");
      await tx.insert(manifestConfirmations).values({token,appId:id,ownerId:owner,connectionId:current.generation,
        appVersion:app.version,payload:{...event,eventId:randomBytes(16).toString("hex")},expiresAt:new Date(Date.now()+300000)});
      return {status:"confirmation_required" as const,message:`Create "${event.summary}" from ${event.start} to ${event.end} on your primary Google Calendar? No invitations will be sent.`,confirmationToken:token};
    },
    async cancel(tx:CalendarTx,owner:string,id:string,token:string){
      await tx.update(manifestConfirmations).set({consumed:true}).where(and(eq(manifestConfirmations.token,token),
        eq(manifestConfirmations.appId,id),eq(manifestConfirmations.ownerId,owner)));
    },
    async confirm(tx:CalendarTx,owner:string,id:string,token:string){
      const app=await calendarPermitted(tx,owner,id,"calendar.write"),current=await service.connection(tx,owner);
      const [pending]=await tx.update(manifestConfirmations).set({consumed:true}).where(and(
        eq(manifestConfirmations.token,token),eq(manifestConfirmations.appId,id),eq(manifestConfirmations.ownerId,owner),
        eq(manifestConfirmations.connectionId,current.generation),eq(manifestConfirmations.appVersion,app.version),
        eq(manifestConfirmations.consumed,false),gt(manifestConfirmations.expiresAt,new Date()))).returning();
      if(!pending)throw new HttpError(409,"Confirmation expired, cancelled, connection/app changed, or already used. Review the event again.");
      const {summary,start,end,eventId}=pending.payload;
      const response=await service.request(tx,owner,current,"/calendar/v3/calendars/primary/events?sendUpdates=none",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({id:eventId,summary,start:{dateTime:start},end:{dateTime:end}})});
      const data=await response.json().catch(()=>null);
      const parsed=CreateCalendarEventResponse.safeParse({status:"created",message:"Event created in Google Calendar.",event:data&&calendarEventView(data)});
      if(!parsed.success)throw new HttpError(502,"Google returned an unrecognized write result. Check Calendar before trying again; confirmation was consumed.");
      return parsed.data;
    },
  };
}
export const calendarTools=createCalendarTools();
