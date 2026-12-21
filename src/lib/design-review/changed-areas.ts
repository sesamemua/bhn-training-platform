import sharp from "sharp";

// Normalized tiles ignore minor JPEG noise. Merge adjacent runs so both
// versions can show the same regions without shipping pixels to the client.
export async function changedAreas(before: Buffer, after: Buffer) {
  const sample = (bytes: Buffer) => sharp(bytes, { limitInputPixels: 24000000 })
    .flatten({ background: "white" }).toColourspace("srgb")
    .resize(800, 800, { fit: "fill" }).raw().toBuffer();
  const a = await sample(before), b = await sample(after);
  const areas: number[][] = [];
  for (let y=0; y<100; y++) {
    let start = -1;
    for (let x=0; x<=100; x++) {
      let hits = 0;
      if (x<100) for (let i=0; i<64; i++) {
        const k = 3*((8*y+(i>>3))*800+8*x+(i%8));
        if (Math.abs(a[k]-b[k])+Math.abs(a[k+1]-b[k+1])+Math.abs(a[k+2]-b[k+2]) > 105) hits++;
      }
      if (hits>=3 && start<0) start=x;
      if (hits<3 && start>=0) {
        areas.push([start,y,x-start]);
        start=-1;
      }
    }
  }
  return areas;
}
