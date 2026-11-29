import {z} from "zod";

const unit=z.number().min(0).max(1);
const bounds={x:unit,y:unit,width:unit.positive(),height:unit.positive()};
const id=z.string().regex(/^[a-zA-Z0-9:._-]{1,120}$/);
export const artworkNodeSchema=z.object({
  id,kind:z.enum(["window","paper","profile","pencil","cursor","magnifier","bulb","book","microphone","orbit"]),
  ...bounds,
}).strict();
/** Semantic scenes are local editable vectors, never generated images or SVG. */
export const artworkSceneSchema=z.object({
  ...bounds,concept:z.string().trim().min(10).max(400),
  sourceBlockIds:z.array(id).min(1).max(20),
  nodes:z.array(artworkNodeSchema).max(10),
  links:z.array(z.object({from:id,to:id}).strict()).max(15),
}).strict().superRefine((scene,ctx)=>{
  const ids=new Set(scene.nodes.map(node=>node.id));
  if(ids.size!==scene.nodes.length||scene.x+scene.width>1.00001||scene.y+scene.height>1.00001||scene.nodes.some(node=>node.x+node.width>1.00001||node.y+node.height>1.00001)||scene.links.some(link=>link.from===link.to||!ids.has(link.from)||!ids.has(link.to)))ctx.addIssue({code:"custom",message:"Scene and nodes must fit their area; links need distinct existing node IDs"});
});
export type ArtworkScene=z.infer<typeof artworkSceneSchema>;
