// Render in cell units, not screenshot pixels. Only colour is interpolated.
export function heatPixels(cells:readonly number[],columns:number){
  const scale=16, width=columns*scale, height=cells.length/columns*scale;
  const field=new Float32Array(width*height);
  const sigma=0.6*scale, radius=Math.ceil(3*sigma);
  const weights=Array.from({length:radius*2+1},(_,i)=>Math.exp(-0.5*((i-radius+0.5)/sigma)**2));
  let max=0;
  cells.forEach((count,index)=>{
    if(!count)return;
    const cx=(index%columns+0.5)*scale, cy=(Math.floor(index/columns)+0.5)*scale;
    for(let y=Math.max(0,cy-radius);y<Math.min(height,cy+radius);y++){
      const row=count*weights[y-cy+radius];
      for(let x=Math.max(0,cx-radius);x<Math.min(width,cx+radius);x++){
        const i=y*width+x;
        field[i]+=row*weights[x-cx+radius];
        max=Math.max(max,field[i]);
      }
    }
  });
  const pixels=new Uint8ClampedArray(width*height*4);
  const ramp=[[0,164,255,0],[0,232,255,20],[32,255,205,65],[255,226,45,125],[255,104,12,172],[245,24,29,205]];
  if(max)field.forEach((n,i)=>{
    const t=n/max*(ramp.length-1), k=Math.min(Math.floor(t),ramp.length-2);
    for(let c=0;c<4;c++)pixels[4*i+c]=ramp[k][c]+(ramp[k+1][c]-ramp[k][c])*(t-k);
  });
  return {width,height,pixels};
}
