/** A dash or period has little ink height, but uses its surrounding line's em size. */
export function ocrWordFontSize(inkHeight:number,lineHeight:number,width:number,unitWidth:number,availableHeight:number){
  return Math.min(500,Math.max(inkHeight,lineHeight)*.9,width/Math.max(.01,unitWidth)*.96,availableHeight/1.4);
}
