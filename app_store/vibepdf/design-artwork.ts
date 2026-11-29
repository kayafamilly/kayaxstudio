import type {ArtworkScene} from "./artwork-schema";
import type {DesignSpec} from "./design-contracts";

type Drawing=DesignSpec["pages"][number]["drawings"][number];
type Point=[number,number];
const mix=(a:string,b:string,amount:number)=>"#"+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-amount)+parseInt(b.slice(i,i+2),16)*amount).toString(16).padStart(2,"0")).join("");
const luminance=(hex:string)=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
const ratio=(a:string,b:string)=>(Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05);
function detailColor(paper:string,ink:string,tint:string){
  for(let step=6;step<=25;step++){const color=mix(paper,ink,step/25);if(ratio(color,paper)>=3&&ratio(color,tint)>=3)return color;}
  return ink;
}

/** Small vector vocabulary, composed by the agent into a document-specific scene.
 * Every contour becomes an ordinary PDF path and remains independently editable.
 * Page layout, scene arrangement and custom paths remain unconstrained by presets.
 */
export function artworkDrawings(page:DesignSpec["pages"][number],spec:DesignSpec):Drawing[]{
  const drawings:Drawing[]=[];
  for(const scene of page.artwork||[]){
    const ink=spec.foreground,paper=spec.background,accent=spec.accent,tint=mix(paper,accent,.12),soft=detailColor(paper,ink,tint);
    const append=(points:Point[],color=ink,fill?:string,strokeWidth=1.2)=>{
      const minX=Math.min(...points.map(p=>p[0])),minY=Math.min(...points.map(p=>p[1])),w=Math.max(...points.map(p=>p[0]))-minX,h=Math.max(...points.map(p=>p[1]))-minY;
      if(w+h<.00001)return;
      drawings.push({kind:"path",layer:"illustration",x:scene.x+minX*scene.width,y:scene.y+minY*scene.height,width:w*scene.width,height:h*scene.height,color,...(fill?{fill}:{}),strokeWidth,points:points.map(([x,y])=>({x:w?(x-minX)/w:0,y:h?(y-minY)/h:0}))});
    };
    // Connectors behind objects make relationships visible without inventing labels/data.
    for(const link of scene.links){const a=scene.nodes.find(n=>n.id===link.from)!,b=scene.nodes.find(n=>n.id===link.to)!;const x=a.x+a.width/2,y=a.y+a.height/2,xx=b.x+b.width/2,yy=b.y+b.height/2;append([[x,y],[(x+xx)/2,y],[(x+xx)/2,yy],[xx,yy]],soft,undefined,.9);}
    for(const node of scene.nodes){
      const path=(points:Point[],color=ink,fill?:string,stroke=1.2)=>append(points.map(([x,y])=>[node.x+x*node.width,node.y+y*node.height]),color,fill,stroke);
      const rect=(x:number,y:number,w:number,h:number,fill=paper,color=ink)=>path([[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]],color,fill);
      const line=(x:number,y:number,xx:number,yy:number,color=ink,stroke=1.1)=>path([[x,y],[xx,yy]],color,undefined,stroke);
      const ellipse=(x:number,y:number,w:number,h:number,fill?:string,color=ink)=>path(Array.from({length:33},(_,i)=>[x+w/2+Math.cos(i*Math.PI/16)*w/2,y+h/2+Math.sin(i*Math.PI/16)*h/2] as Point),color,fill);
      const round=(x:number,y:number,w:number,h:number,r:number,fill=paper,color=ink)=>{const points:Point[]=[];for(const [cx,cy,start]of [[x+w-r,y+r,-90],[x+w-r,y+h-r,0],[x+r,y+h-r,90],[x+r,y+r,180]])for(let i=0;i<=6;i++){const a=(start+i*15)*Math.PI/180;points.push([cx+Math.cos(a)*r,cy+Math.sin(a)*r]);}points.push(points[0]);path(points,color,fill);};
      switch(node.kind){
        case "window":
          round(.03,.05,.94,.81,.04);line(.03,.22,.97,.22,soft);
          for(let i=0;i<3;i++)ellipse(.08+i*.07,.12,.025,.025,accent,accent);
          rect(.09,.29,.20,.49,tint,soft);rect(.35,.29,.55,.20,tint,soft);
          rect(.35,.57,.24,.21,paper,soft);rect(.65,.57,.25,.21,paper,soft);
          line(.14,.37,.24,.37,accent);line(.14,.45,.24,.45,soft);line(.14,.53,.24,.53,soft);
          line(.41,.35,.82,.35,accent);line(.41,.41,.71,.41,soft);
          line(.4,.64,.53,.64,soft);line(.7,.64,.84,.64,soft);
          line(.45,.86,.45,.94);line(.55,.86,.55,.94);line(.3,.95,.7,.95);break;
        case "paper":
          path([[.12,.03],[.70,.03],[.90,.23],[.90,.96],[.12,.96],[.12,.03]],ink,paper);
          path([[.70,.03],[.70,.23],[.90,.23]],soft);
          rect(.22,.30,.32,.17,tint,soft);line(.60,.32,.79,.32,accent);line(.60,.40,.79,.40,soft);
          for(let i=0;i<4;i++)line(.22,.57+i*.09,i===3?.65:.79,.57+i*.09,soft);break;
        case "profile":
          ellipse(.30,.08,.40,.35,tint);path([[.08,.95],[.13,.70],[.29,.53],[.42,.48],[.58,.48],[.71,.53],[.87,.70],[.92,.95],[.08,.95]],ink,tint);
          path([[.3,.24],[.32,.10],[.45,.04],[.63,.09],[.71,.22],[.61,.17],[.5,.2],[.4,.16],[.3,.24]],ink,ink);
          line(.42,.50,.5,.65,accent);line(.58,.50,.5,.65,accent);break;
        case "pencil":
          path([[.12,.85],[.20,.61],[.70,.05],[.86,.18],[.37,.75],[.12,.85]],ink,tint);
          path([[.12,.85],[.20,.61],[.37,.75],[.12,.85]],ink,paper);
          line(.27,.69,.77,.12,accent,2);line(.65,.11,.81,.24,ink);path([[.12,.85],[.17,.72],[.25,.8],[.12,.85]],ink,ink);break;
        case "cursor":path([[.13,.03],[.87,.55],[.55,.59],[.71,.91],[.53,.97],[.36,.65],[.13,.88],[.13,.03]],ink,tint);break;
        case "magnifier":ellipse(.06,.04,.64,.64,paper);ellipse(.14,.12,.48,.48,tint,soft);path([[.59,.60],[.68,.51],[.97,.85],[.86,.97],[.59,.60]],ink,accent);line(.23,.28,.46,.28,soft);line(.23,.37,.52,.37,soft);break;
        case "bulb":
          path([[.37,.74],[.34,.62],[.19,.47],[.14,.31],[.19,.15],[.32,.05],[.5,.03],[.68,.05],[.81,.15],[.86,.31],[.81,.47],[.66,.62],[.63,.74],[.37,.74]],ink,tint);
          line(.37,.79,.63,.79,ink,2);line(.39,.86,.61,.86,ink,2);line(.44,.93,.56,.93,ink,2);path([[.44,.73],[.4,.39],[.5,.49],[.6,.39],[.56,.73]],accent);break;
        case "book":
          path([[.5,.22],[.31,.08],[.03,.12],[.03,.84],[.29,.82],[.5,.96],[.71,.82],[.97,.84],[.97,.12],[.69,.08],[.5,.22]],ink,paper);line(.5,.22,.5,.96,soft);
          for(let i=0;i<4;i++){path([[.11,.30+i*.12],[.29,.28+i*.12],[.43,.36+i*.12]],soft);path([[.57,.36+i*.12],[.71,.28+i*.12],[.89,.30+i*.12]],soft);}break;
        case "microphone":
          round(.3,.03,.4,.57,.18,tint);for(let i=0;i<4;i++)line(.37,.15+i*.09,.63,.15+i*.09,soft);
          path([[.16,.36],[.16,.58],[.24,.72],[.37,.79],[.63,.79],[.76,.72],[.84,.58],[.84,.36]],ink);line(.5,.79,.5,.95);line(.28,.96,.72,.96);break;
        case "orbit":
          ellipse(.29,.29,.42,.42,tint);ellipse(.03,.33,.94,.34,undefined,soft);ellipse(.33,.03,.34,.94,undefined,soft);
          ellipse(.77,.36,.14,.14,accent,accent);ellipse(.35,.78,.12,.12,ink,ink);ellipse(.34,.13,.10,.10,accent,accent);break;
      }
    }
  }
  return drawings;
}

export function richArtwork(scene:ArtworkScene){
  return new Set(scene.nodes.map(node=>node.kind)).size>=3&&scene.links.length>=2&&scene.nodes.filter(node=>node.width>=.15&&node.height>=.15).length>=3;
}
