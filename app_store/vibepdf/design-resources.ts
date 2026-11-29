import {PDFDocument,PDFDict,PDFName,PDFArray,PDFRawStream,PDFObjectCopier,type PDFObject,decodePDFRawStream} from "pdf-lib";

/** PDFium can keep a Form's graphics-state name after its object is flattened.
 * Copy only a missing, unambiguous original definition; never invent a state.
 */
export async function restoreDesignResources(source:Uint8Array,result:Uint8Array,pages:number[],sourcePagesByOutput?:ReadonlyMap<number,readonly number[]>) {
  const output=await PDFDocument.load(result,{updateMetadata:false});
  const original=await PDFDocument.load(source,{updateMetadata:false});
  const copier=PDFObjectCopier.for(original.context,output.context);
  let repaired=false;
  for(const number of pages) {
    const page=output.getPage(number-1),resources=page.node.Resources();
    if(!resources) throw new Error("VERIFICATION_FAILED");
    let states=resources.lookupMaybe(PDFName.of("ExtGState"),PDFDict);
    const contents=page.node.Contents(),streams=contents instanceof PDFArray?contents.asArray().map(ref=>output.context.lookup(ref)):[contents];
    const used=new Set<string>();
    for(const stream of streams) if(stream instanceof PDFRawStream) {
      const data=decodePDFRawStream(stream).decode();let text="";
      for(let i=0;i<data.length;i+=8192)text+=String.fromCharCode(...data.subarray(i,i+8192));
      for(const match of text.matchAll(/\/([A-Za-z0-9._-]+)\s+gs\b/g))used.add(match[1]);
    }
    const missing=[...used].filter(name=>!states?.has(PDFName.of(name)));
    if(!missing.length) continue;
    const definitions=new Map<string,Map<string,PDFObject>>(),seen=new Set<PDFDict>();
    const visit=(dict:PDFDict,depth:number)=>{
      if(seen.has(dict))return;
      if(depth>20||seen.size>=10000)throw new Error("DESIGN_INVENTORY_INCOMPLETE");seen.add(dict);
      const gs=dict.lookupMaybe(PDFName.of("ExtGState"),PDFDict);
      for(const name of missing){const value=gs?.get(PDFName.of(name));if(value){const resolved=original.context.lookup(value);if(!resolved)throw new Error("VERIFICATION_FAILED");const choices=definitions.get(name)||new Map<string,PDFObject>();choices.set(resolved.toString(),resolved);definitions.set(name,choices);}}
      const objects=dict.lookupMaybe(PDFName.of("XObject"),PDFDict);
      for(const [,ref]of objects?.entries()||[]){const object=original.context.lookup(ref);if(object instanceof PDFRawStream){const nested=object.dict.lookupMaybe(PDFName.of("Resources"),PDFDict);if(nested)visit(nested,depth+1);}}
    };
    for (const sourcePage of sourcePagesByOutput?.get(number) || [number]) {
      const originalResources=original.getPage(sourcePage-1).node.Resources();
      if(!originalResources)throw new Error("VERIFICATION_FAILED");
      visit(originalResources,0);
    }
    for(const name of missing){
      const choices=definitions.get(name);
      if(choices?.size!==1)throw new Error("RECONSTRUCTION_REQUIRED");
      if(!states){states=output.context.obj({});resources.set(PDFName.of("ExtGState"),states);}
      states.set(PDFName.of(name),copier.copy([...choices.values()][0]));repaired=true;
    }
  }
  return repaired?output.save({useObjectStreams:false,updateFieldAppearances:false}):result;
}
