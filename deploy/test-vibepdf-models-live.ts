import {GoogleGenAI,ThinkingLevel} from "@google/genai";
async function main(){
const keys=[...new Set([process.env.GEMINI_API_KEY,process.env.GEMINI_API_KEY_Fallback].filter((key):key is string=>Boolean(key)))];
const models=["gemini-3.8-flash","gemini-3.7-flash","gemini-3.6-flash","gemini-3.5-flash-lite"];
const results=await Promise.all(models.flatMap(model=>keys.map(async(key,credential)=>{const start=Date.now();try{const ai=new GoogleGenAI({apiKey:key,httpOptions:{timeout:12000,retryOptions:{attempts:1}}});const result=await ai.models.generateContent({model,contents:"Reply with OK only.",config:{maxOutputTokens:64,thinkingConfig:{thinkingLevel:ThinkingLevel.LOW},abortSignal:AbortSignal.timeout(12000)}});return{model,credential,status:200,ms:Date.now()-start,answered:Boolean(result.text)};}catch(error){return{model,credential,status:Number((error as {status?:number}).status)||0,ms:Date.now()-start};}})));
console.log(JSON.stringify({results}));
if(!results.some(result=>result.status===200))process.exitCode=1;
}
void main();
