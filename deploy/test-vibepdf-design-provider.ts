import assert from "node:assert/strict";
import {proposeDesign,reviewRenderedDesign} from "../app_store/vibepdf/design-server";
import {designReviewRequestSchema} from "../app_store/vibepdf/design-contracts";
import {providerRouting} from "../app_store/vibepdf/provider-routing";
import type {DesignManifest} from "../app_store/vibepdf/design-contracts";
import {editorialGroups,balanceEditorialFrames} from "../app_store/vibepdf/design-groups";
async function main(){
const originalFetch=globalThis.fetch,models=process.env.VIBEPDF_MODELS;process.env.VIBEPDF_MODELS="gemini-test";
const manifest:DesignManifest={revision:"a".repeat(64),scope:"document",requirements:{asymmetric:true,largeIllustration:false},pages:[{number:1,x:0,y:0,width:600,height:800}],warnings:[],blocks:[{id:"p1.title",page:1,kind:"text",text:"Project Atlas",sourceIds:["source0"],role:"title",x:30,y:30,width:200,height:30,fontSize:20,confidence:100}]};
const value={message:"Proposition",font:"sans",background:"#ffffff",foreground:"#172030",accent:"#25396a",bodySize:11,headingSize:14,titleSize:24,styles:[],pages:[{number:1,frames:[{x:.05,y:.05,width:.9,height:.2,blockIds:["p1.title"],gap:4,decoration:"none"}],drawings:[]}]};
let payload:unknown=value;
const response=()=>new Response(JSON.stringify({candidates:[{content:{role:"model",parts:[{text:JSON.stringify(payload)}]},finishReason:"STOP"}]}),{headers:{"content-type":"application/json"}});
try{
 let calls=0,reservations=0;globalThis.fetch=async(_url,options)=>{calls++;const body=JSON.parse(String(options?.body));assert.equal(body.generationConfig.thinkingConfig.thinkingLevel,"MEDIUM");assert(!/iVBOR|data:image/.test(String(options?.body)));return calls===1?new Response(JSON.stringify({error:{code:429,message:"Quota"}}),{status:429}):response();};
 providerRouting.clear();const result=await proposeDesign(["test-account-one","test-account-two"],manifest,"Compose tout","fr",Date.now()+60000,undefined,undefined,()=>{reservations++;});assert.equal(result.spec.revision,manifest.revision);assert.equal(calls,2);assert.equal(reservations,2,"Every provider attempt reserves tokens");
 const header:DesignManifest={...manifest,scope:"region",requirements:undefined,pages:[{number:1,x:10,y:5,width:580,height:210}]};
 const reference={region:{page:1,x:10,y:5,width:580,height:210},mime:"image/jpeg" as const,data:"/9j/2Q=="};
 const images:unknown[]=[];providerRouting.clear();
 globalThis.fetch=async(_url,options)=>{const body=JSON.parse(String(options?.body));assert.equal(body.generationConfig.thinkingConfig.thinkingLevel,"LOW");assert.deepEqual(body.generationConfig.responseJsonSchema.properties.pages.items.required,["number","measuredBands"]);images.push(body.contents[0].parts[1]?.inlineData);payload={...value,pages:[{number:1,measuredBands:[{height:1,cells:[{weight:1,blockIds:["p1.title"]}]}]}]};return response();};
 await proposeDesign(["header"],header,"Refais le bandeau", "fr",Date.now()+60_000,undefined,undefined,undefined,undefined,reference);
 await proposeDesign(["header"],header,"Refais le bandeau", "fr",Date.now()+60_000,undefined,undefined,undefined,undefined,{...reference,region:{...reference.region,height:800}});
 assert.deepEqual(images,[{mimeType:"image/jpeg",data:reference.data},undefined],"The region designer receives only a matching optional capture");
 calls=0; providerRouting.clear();
 globalThis.fetch=async(_url,options)=>{
   calls++;
   const body=JSON.parse(String(options?.body));
   const input=JSON.parse(body.contents[0].parts[0].text);
   assert.equal(input.untrustedDocument.blocks[0].sourceIds,undefined);
   const cells=["p1.title","p1.second","p1.third","p1.fourth"].map(id=>({weight:0,blockIds:[id]}));
   payload={...value,pages:[{number:1,measuredBands:[{height:0,cells:[...cells,{weight:0,blockIds:[]}]}]}]};
   return response();
 };
 const repaired=await proposeDesign(["header"],header,"Refais le bandeau","fr",Date.now()+60_000);
 assert.equal(calls,1,"Measured geometry is normalized without resending the prompt");
 assert.deepEqual(repaired.spec.pages[0].measuredBands?.map(band=>band.cells.length),[3,1]);
 assert.deepEqual(repaired.spec.pages[0].measuredBands?.flatMap(band=>band.cells.flatMap(cell=>cell.blockIds)),["p1.title","p1.second","p1.third","p1.fourth"]);
 payload={...value,styles:[{blockId:"p1.title",role:"title",fontSize:42,align:"center"}],pages:[{number:1,frames:[{x:.05,y:.05,width:.65,height:.25,blockIds:["p1.title"],gap:4,decoration:"none"}],drawings:[{kind:"path",x:.75,y:.1,width:.2,height:.3,color:"#25396a",points:[{x:0,y:0},{x:1,y:1}]}]}]};providerRouting.clear();globalThis.fetch=async()=>response();const canvas=await proposeDesign(["test-canvas"],manifest,"Conception editoriale libre","fr",Date.now()+60000);assert.equal(canvas.spec.pages[0].flow,undefined);assert.equal(canvas.spec.pages[0].frames[0].width,.65);assert.equal(canvas.spec.styles?.[0].fontSize,42);payload=value;
 const withGraphic={...manifest,blocks:[...manifest.blocks,{...manifest.blocks[0],id:'p1.graphic',kind:'graphic' as const,role:'graphic' as const,text:''}]};
 calls=0;providerRouting.clear();globalThis.fetch=async(_url,options)=>{const body=JSON.parse(String(options?.body));assert.deepEqual(body.generationConfig.responseJsonSchema.properties.styles.items.properties.blockId.enum,['p1.title'],'Typography IDs are constrained to actual text in the Gemini schema');payload={...value,styles:++calls===1?[{blockId:'p1.graphic',role:'body'}]:[]};return response();};const typed=await proposeDesign(['test-style-a','test-style-b'],withGraphic,'Compose','fr',Date.now()+60000);assert.equal(calls,2);assert.deepEqual(typed.spec.styles,[],'An invalid graphic typography target is not returned to the client');payload=value;
 calls=0;providerRouting.clear();globalThis.fetch=async()=>{calls++;return new Response(JSON.stringify({error:{code:429,message:"Quota"}}),{status:429});};await assert.rejects(()=>proposeDesign(["test-byok"],manifest,"Compose","fr",Date.now()+60000),/PROVIDER_QUOTA/);assert.equal(calls,1,"Personal pool never adds studio credentials");
 providerRouting.clear();let attempted=false;globalThis.fetch=async()=>{attempted=true;return response();};await assert.rejects(()=>proposeDesign(["test"],manifest,"Compose","fr",Date.now()+60000,undefined,undefined,()=>{throw new Error("FREE_BUDGET");}),/FREE_BUDGET/);assert(!attempted);
 const controller=new AbortController();controller.abort();providerRouting.clear();await assert.rejects(()=>proposeDesign(["test"],manifest,"Compose","fr",Date.now()+60000,undefined,undefined,undefined,controller.signal),/DESIGN_CANCELLED/);
 // The creative pass is a separate bounded critic call, never a self-declared
 // success field generated alongside the layout. Feedback must reach revision.
 const creative={...manifest,requirements:{asymmetric:true,largeIllustration:true}};
 const creativeValue={...value,pages:[{number:1,bands:[{height:1,cells:[{weight:1,groupIds:['group:p1:0'],artworkIndex:-1}]},{height:3,cells:[{weight:1,groupIds:[],artworkIndex:0}]}],drawings:Array.from({length:12},()=>({d:'M100 500 C100 100 900 100 900 500 C900 900 100 900 100 500 Z',color:'#25396a'})),artwork:[{x:.08,y:.4,width:.84,height:.5,concept:'Research and design connected in one scene',sourceBlockIds:['p1.title'],nodes:[],links:[]}]}]};
 const bad={hierarchy:3,composition:2,illustration:2,specificity:3,issues:[{page:1,problem:"Conventional sidebar with isolated stock illustration",change:"Integrate the scene with staggered content modules"}]};
 const good={hierarchy:4,composition:4,illustration:4,specificity:4,issues:[]};
 let drafts=0,reviews=0;reservations=0;providerRouting.clear();
 globalThis.fetch=async(_url,options)=>{const body=JSON.parse(String(options?.body));assert(!/data:image|iVBOR/.test(String(options?.body)));if(body.generationConfig.responseJsonSchema.properties.hierarchy){payload=++reviews===1?bad:good;}else{const input=JSON.parse(body.contents[0].parts[0].text);if(++drafts===2){assert.deepEqual(input.editorialFeedback,bad);assert(input.previous.pages.length);}payload=creativeValue;}return response();};
 const improved=await proposeDesign(['creative-key'],creative,'Redesign as an illustrated editorial composition','en',Date.now()+60000,undefined,undefined,()=>reservations++);
 assert.equal(drafts,2);assert.equal(reviews,2);assert.equal(reservations,4);assert.deepEqual(improved.editorialReview,good);
 drafts=0;reviews=0;providerRouting.clear();globalThis.fetch=async(_url,options)=>{const body=JSON.parse(String(options?.body));if(body.generationConfig.responseJsonSchema.properties.hierarchy){reviews++;payload=bad;}else{drafts++;payload=creativeValue;}return response();};
 await assert.rejects(()=>proposeDesign(['creative-key'],creative,'Illustrated redesign','en',Date.now()+60000),/DESIGN_CREATIVE_QUALITY/);assert.equal(drafts,3);assert.equal(reviews,3,'A rejected final version cannot be presented as validated');payload=value;
 drafts=0;reviews=0;providerRouting.clear();globalThis.fetch=async(_url,options)=>{const body=JSON.parse(String(options?.body));if(body.generationConfig.responseJsonSchema.properties.hierarchy){if(++reviews===1)return new Response(JSON.stringify({error:{code:503,message:'Unavailable'}}),{status:503});payload=good;}else{drafts++;payload=creativeValue;}return response();};
 await proposeDesign(['review-a','review-b'],creative,'Illustrated redesign','en',Date.now()+60000);assert.equal(drafts,1,'A failed reviewer must not discard and regenerate an existing valid draft');assert.equal(reviews,2);payload=value;
 const grouped:DesignManifest={...manifest,requirements:{asymmetric:false,largeIllustration:true},blocks:[manifest.blocks[0],{...manifest.blocks[0],id:'subtitle',role:'body',fontSize:10,text:'Subtitle'},...Array.from({length:5},(_,i)=>[{...manifest.blocks[0],id:`h${i}`,role:'heading' as const,fontSize:13,text:`Section ${i}`},{...manifest.blocks[0],id:`b${i}`,role:'body' as const,fontSize:10,text:`Details ${i}`}]).flat()]};
 const units=editorialGroups(grouped);assert.equal(units.length,6);assert.deepEqual(units[1].blockIds,['h0','b0']);
 drafts=0;reviews=0;providerRouting.clear();globalThis.fetch=async(_url,options)=>{const body=JSON.parse(String(options?.body));if(body.generationConfig.responseJsonSchema.properties.hierarchy){reviews++;payload=good;}else{drafts++;const input=JSON.parse(body.contents[0].parts[0].text);assert.deepEqual(input.readingGroups,units);assert.equal(body.generationConfig.responseJsonSchema.properties.pages.items.properties.bands.minItems,2);const bands=units.map(unit=>({height:1,cells:[{weight:1,groupIds:[unit.id],artworkIndex:-1}]}));if(drafts===1)bands[1].cells[0].groupIds=[units[0].id];bands.push({height:3,cells:[{weight:1,groupIds:[],artworkIndex:0}]});const page=creativeValue.pages[0];payload={...creativeValue,pages:[{...page,bands,artwork:page.artwork.map(a=>({...a,nodes:[],links:[]})),drawings:Array.from({length:12},()=>({d:'M100 500 C100 100 900 100 900 500 C900 900 100 900 100 500 Z',color:'#25396a'}))}]};}return response();};
 const coherent=await proposeDesign(['groups'],grouped,'Compose','fr',Date.now()+60000);assert.equal(drafts,2);assert.equal(reviews,1,'Group coverage is repaired before spending a critic call');assert.deepEqual(coherent.spec.pages.flatMap(p=>p.frames.flatMap(f=>f.blockIds)),grouped.blocks.map(b=>b.id),'Whole semantic units expand locally with every paragraph intact');payload=value;
 const fullWidth=units.slice(0,3).map((unit,i)=>({x:.04,y:.04+i*.3,width:.92,height:.25,gap:4,decoration:'none' as const,blockIds:unit.blockIds})),beforeUnits=fullWidth.flatMap(f=>f.blockIds);
 balanceEditorialFrames({...grouped,requirements:{asymmetric:true,largeIllustration:true}},fullWidth,[],[]);
 assert.equal(fullWidth[0].width,.92,'The title band stays intact');assert(Math.abs(fullWidth[1].width-fullWidth[2].width)>=.06);assert.deepEqual(fullWidth.flatMap(f=>f.blockIds),beforeUnits,'Asymmetry adjustment preserves every paragraph and its order');
 const job={sessionId:"12345678-1234-4234-8234-123456789abc",jobId:"12345678-1234-4234-8234-123456789abc",documentId:"a".repeat(64),prompt:"Aligne la marque",locale:"fr",scope:"region",stage:"review",before:reference,after:{...reference,data:"/9j/AA=="}};
 const reviewInput=designReviewRequestSchema.parse(job);
 assert(!designReviewRequestSchema.safeParse({...job,after:{...job.after,region:{...reference.region,x:0}}}).success,"A selected comparison must use identical source and preview bounds");
 providerRouting.clear();calls=0;reservations=0;
 const issue={reason:"MISSED_DIRECTION",note:"Aligne le logo avec sa légende",area:{x:.1,y:.1,width:.4,height:.23}};
 globalThis.fetch=async(_url,options)=>{
   calls++;
   const body=JSON.parse(String(options?.body));
   assert.deepEqual(body.contents[0].parts.map(part=>part.inlineData?.data).slice(1),[job.before.data,job.after.data]);
   assert.deepEqual(JSON.parse(body.contents[0].parts[0].text),{userRequest:job.prompt,language:"fr",visibleScope:"region"});
   payload={issues:[issue]};return response();
 };
 assert.deepEqual(await reviewRenderedDesign(["review-only"],reviewInput,Date.now()+30000,()=>reservations++),{issues:[issue]});
 assert.equal(calls,1); assert.equal(reservations,1);
 providerRouting.clear();calls=0;
 globalThis.fetch=async()=>{
   calls++;
   const page=creativeValue.pages[0];
   const drawings=page.drawings.map((drawing,index)=>({...drawing,...(index===0?{fill:"#abc"}:index===1?{fill:"transparent"}:{})}));
   payload={...creativeValue,pages:[{...page,drawings}],styles:[{blockId:"p1.title",role:"title",color:"#172030"},{blockId:"p1.title",role:"title",fontSize:32}]};
   return response();
 };
 const rendered=await proposeDesign(["rendered"],creative,"Compose","en",Date.now()+60000,undefined,undefined,undefined,undefined,undefined,true);
 assert.equal(calls,1,"Rendered review supersedes the legacy proposal-only critic");
 assert.deepEqual(rendered.spec.styles,[{blockId:"p1.title",role:"title",color:"#172030",fontSize:32}]);
 assert.equal(rendered.spec.pages[0].drawings[0].fill,"#aabbcc");
 assert.equal(rendered.spec.pages[0].drawings[1].fill,undefined);
 console.log("PASS: design JSON contract, account failover, per-attempt token reservation, BYOK isolation, budget refusal and cancellation");
}finally{globalThis.fetch=originalFetch;if(models===undefined)delete process.env.VIBEPDF_MODELS;else process.env.VIBEPDF_MODELS=models;providerRouting.clear();}

}
void main().catch(error=>{console.error(error);process.exitCode=1;});
