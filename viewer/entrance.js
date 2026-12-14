// Coordinates in metres in the V2.3 site model.
export function landscape(mesh) {
  const vertices = [];
  function face(a, b, c, color, material = 0) {
    const u = b.map((v,i) => v-a[i]), v = c.map((x,i) => x-a[i]);
    const normal = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]];
    const length = Math.hypot(...normal) || 1;
    const packed = normal.map(x => Math.round(x*127/length));
    for (const point of [a,b,c]) vertices.push({point,packed,color,material});
  }
  function quad(a,b,c,d,color,material) {
    face(a,b,c,color,material);
    face(a,c,d,color,material);
  }
  const lawn = [32,43,12];
  quad([60.015,-84.5,.153],[63,-84.5,.153],[63,-77.8,.153],[60.015,-77.8,.153],lawn,16);
  quad([62.25,-89,.126],[65,-89,.126],[65,-82.67,.126],[62.25,-82.67,.126],lawn,16);

  // A flared opening between the office and guardhouse, joining the original bend.
  const points = [[60.015,-81.7],[61.4,-82.62],[63.35,-84.23],[65,-84.75],
    [69,-86.42],[73.5,-88.52],[76,-89.27],[80,-89.02],[82,-89.12],[84.54,-89.48]];
  const curb = [60,76,94];
  let previous;
  for (let i=0;i<points.length-1;i++) {
    const [a,b,c,d] = [points[Math.max(0,i-1)],points[i],points[i+1],points[Math.min(i+2,points.length-1)]];
    for (let j=0;j<=20;j++) {
      if (i && !j) continue;
      const t=j/20;
      const [x,y]=b.map((value,k)=>value+.5*t*(c[k]-a[k]+t*(2*a[k]-5*value+4*c[k]-d[k]+t*(3*value-3*c[k]+d[k]-a[k]))));
      const width = .75 + .44*Math.max(0,1-(x-60)/4);
      const row = [-width-.085,-width,width,width+.085].map(offset=>[x,y+offset,.166]);
      if (previous) {
        quad(previous[1],row[1],row[2],previous[2],[185,180,165],19);
        for (const k of [0,2]) {
          const top = p=>[p[0],p[1],.238];
          const left=previous[k],right=previous[k+1],next=row[k],end=row[k+1];
          quad(top(left),top(next),top(end),top(right),curb);
          quad(left,next,top(next),top(left),curb);
          quad(right,top(right),top(end),end,curb);
          if (!i && j===1) quad(left,top(left),top(right),right,curb);
        }
      }
      previous=row;
    }
  }

  // Radial fronds grow from a shared crown embedded in the trunk.
  for (const cy of [-78.33,-62.96]) {
    const point=(angle,r,z,w=0)=>[61.11+r*Math.cos(angle)-w*Math.sin(angle),cy+r*Math.sin(angle)+w*Math.cos(angle),z];
    for(let tier=0;tier<10;tier++) {
      const z=.12+tier*.068;
      for(let j=0;j<16;j++) {
        const a=j*Math.PI/8,b=a+Math.PI/8;
        const r=.155+.004*tier;
        quad(point(a,r,z),point(b,r,z),point(b,r+.018,z+.069),point(a,r+.018,z+.069),[28+2*tier,16+tier,8]);
      }
    }
    for(let i=0;i<48;i++) {
      const angle=i*2.39996, lift=i/48;
      const span=(1.19-.81*lift)*(1+.08*Math.sin(i*19));
      const leaf=(t,w=0)=>point(angle,t*span,.735+(.98+.39*lift)*t-(.89-.47*lift)*t*t,w);
      const green=[8+i%6,23+i%14,6+i%5];
      for(let j=0;j<30;j++) {
        const t=j/30, next=(j+1)/30;
        quad(leaf(t,-.013),leaf(next,-.009),leaf(next,.009),leaf(t,.013),green,20);
        const reach=.118*Math.sin(Math.PI*t)**.6;
        for(const side of [-1,1]) {
          const tip=leaf(t+.125,side*reach);
          tip[2]+=.028;
          face(leaf(t),leaf(next-.006),tip,green,20);
        }
      }
    }
  }
  const bytes=new Uint8Array(mesh.byteLength+vertices.length*20);
  bytes.set(new Uint8Array(mesh));
  const positions=new Float32Array(bytes.buffer);
  vertices.forEach(({point,packed,color,material},i)=>{
    const offset=mesh.byteLength+i*20;
    positions.set(point,offset/4);
    bytes.set([...packed,material,...color,0],offset+12);
  });
  return bytes.buffer;
}
