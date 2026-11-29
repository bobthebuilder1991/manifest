import { Router, type IRouter } from "express";
import multer from "multer";
import { costlyLimit } from "./manifest";
import { openaiClient, HttpError } from "../lib/manifest-service";
import { AudioInputError, MAX_UPLOAD_BYTES, transcribeDictation, transcriptionFile, validateDictationFields } from "../lib/dictation-transcription";
import { consumeBetaCredits } from "../lib/manifest-beta-policy";
import { identity } from "../lib/manifest-identity";

const router:IRouter=Router();
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:MAX_UPLOAD_BYTES,files:1,fields:2,fieldSize:100,parts:3}});
router.post("/transcribe",costlyLimit,(req,res,next)=>{
  upload.single("audio")(req,res,error=>{
    if(error) { next(new HttpError(error instanceof multer.MulterError && error.code==="LIMIT_FILE_SIZE"?413:400,"Invalid audio upload. Send one recording up to 10 MiB with source and consent.")); return; }
    next();
  });
},async(req,res)=>{
  if(!req.file?.buffer.length) throw new HttpError(400,"An audio recording is required.");
  const controller=new AbortController();
  const disconnected=()=>{if(!res.writableEnded)controller.abort();};
  res.once("close",disconnected);
  try {
    validateDictationFields(req.body);
    const result=await transcribeDictation(req.file.buffer,req.body,async(wav,signal)=>
      openaiClient().audio.transcriptions.create({
        model:"gpt-4o-mini-transcribe",file:await transcriptionFile(wav),response_format:"json",
      },{signal,maxRetries:0}),controller.signal,()=>consumeBetaCredits(identity(req),2));
    if(!controller.signal.aborted)res.json(result);
  } catch(error) {
    if(error instanceof AudioInputError) {
      // Deliberately exclude filenames, audio, transcripts, headers and provider payloads.
      req.log.warn({reason:error.reason,source:["browser","even-glasses","even-phone"].includes(req.body.source)?req.body.source:"unknown",
        bytes:req.file.buffer.length,status:error.status},"Dictation failed");
      throw new HttpError(error.status,error.message);
    }
    throw error;
  } finally {
    res.off("close",disconnected);
    // Request-local memory only: no files, DB rows, audio logging or storage.
    req.file.buffer=Buffer.alloc(0);
  }
});
export default router;
