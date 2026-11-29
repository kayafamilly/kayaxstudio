import type {DesignSpec} from "./design-contracts";

type Point={x:number;y:number};
export type Contour={d:string;color:string;fill?:string;strokeWidth?:number};
/** Restricted path data only: no SVG document, DOM, scripts, URLs or evaluation.
 * Curves are flattened locally to ordinary editable PDF polylines. */
export function compileContour(contour:Contour):DesignSpec["pages"][number]["drawings"][number]{
  const fill=contour.fill==="none"?undefined:contour.fill;
  const pattern=/[MmLlHhVvCcQqZz]|[-+]?(?:\d*\.?\d+)(?:e[-+]?\d+)?/gi;
  if(contour.d.length>12000||contour.d.replace(pattern,"").replace(/[\s,]/g,"")!=="")throw new Error("INVALID_VECTOR_CONTOUR");
  const tokens=contour.d.match(pattern)||[],points:Point[]=[];
  let index=0,command="",current:Point={x:0,y:0},start:Point|undefined,closed=false;
  const number=()=>{const token=tokens[index++];if(token===undefined||/^[a-df-z]$/i.test(token))throw new Error("INVALID_VECTOR_CONTOUR");const value=Number(token);if(!Number.isFinite(value))throw new Error("INVALID_VECTOR_CONTOUR");return value;};
  const append=(point:Point)=>{if(!Number.isFinite(point.x+point.y)||point.x<-.001||point.x>1000.001||point.y<-.001||point.y>1000.001||points.length>=10000)throw new Error("INVALID_VECTOR_CONTOUR");points.push(point);current=point;};
  while(index<tokens.length){
    if(/^[a-z]$/i.test(tokens[index]))command=tokens[index++];
    if(!command||closed)throw new Error("INVALID_VECTOR_CONTOUR");
    const relative=command===command.toLowerCase(),op=command.toUpperCase(),origin={...current};
    const pair=()=>({x:number()+(relative?origin.x:0),y:number()+(relative?origin.y:0)});
    if(op==="M"){
      if(start)throw new Error("INVALID_VECTOR_CONTOUR");start=pair();append(start);command=relative?"l":"L";
    }else if(!start)throw new Error("INVALID_VECTOR_CONTOUR");
    else if(op==="L")append(pair());
    else if(op==="H")append({x:number()+(relative?origin.x:0),y:origin.y});
    else if(op==="V")append({x:origin.x,y:number()+(relative?origin.y:0)});
    else if(op==="C"||op==="Q"){
      const a=pair(),b=pair(),end=op==="C"?pair():b;
      // Control points must also stay in the declared local view box.
      for(const p of [a,b,end])if(p.x<0||p.x>1000||p.y<0||p.y>1000)throw new Error("INVALID_VECTOR_CONTOUR");
      for(let n=1;n<=16;n++){const t=n/16,u=1-t;append(op==="C"?{x:u*u*u*origin.x+3*u*u*t*a.x+3*u*t*t*b.x+t*t*t*end.x,y:u*u*u*origin.y+3*u*u*t*a.y+3*u*t*t*b.y+t*t*t*end.y}:{x:u*u*origin.x+2*u*t*a.x+t*t*end.x,y:u*u*origin.y+2*u*t*a.y+t*t*end.y});}
    }else if(op==="Z"){append(start);closed=true;command="";}
    else throw new Error("INVALID_VECTOR_CONTOUR");
  }
  if(points.length<2||fill&&!closed&&Math.hypot(points[0].x-current.x,points[0].y-current.y)>.001)throw new Error("INVALID_VECTOR_CONTOUR");
  // Even arc-length sampling preserves the silhouette within the canonical
  // 100-point path limit, independently of the number of curve commands.
  let sampled=points;
  if(points.length>96){
    const distances=[0];for(let n=1;n<points.length;n++)distances.push(distances[n-1]+Math.hypot(points[n].x-points[n-1].x,points[n].y-points[n-1].y));
    const length=distances.at(-1)!;sampled=[];let at=1;
    for(let n=0;n<96;n++){const target=length*n/95;while(at<points.length-1&&distances[at]<target)at++;const span=distances[at]-distances[at-1],t=span?(target-distances[at-1])/span:0;sampled.push({x:points[at-1].x+(points[at].x-points[at-1].x)*t,y:points[at-1].y+(points[at].y-points[at-1].y)*t});}
  }
  const x=Math.min(...sampled.map(p=>p.x)),y=Math.min(...sampled.map(p=>p.y)),width=Math.max(...sampled.map(p=>p.x))-x,height=Math.max(...sampled.map(p=>p.y))-y;
  if(width+height<.001)throw new Error("INVALID_VECTOR_CONTOUR");
  return {kind:"path",layer:"illustration",x:x/1000,y:y/1000,width:width/1000,height:height/1000,color:contour.color,...(fill?{fill}:{}),strokeWidth:contour.strokeWidth??1.2,points:sampled.map(p=>({x:width?Math.max(0,Math.min(1,(p.x-x)/width)):0,y:height?Math.max(0,Math.min(1,(p.y-y)/height)):0}))};
}
