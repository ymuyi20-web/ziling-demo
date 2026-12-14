import { outlines } from './brand.js?v=234';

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
  // Project the original logo onto the sign face, slightly proud of its joints.
  const sign = ([u,v],depth) => {
    const along = .31 + u*.00367;
    return [44.647+.9362*along-.3515*depth, -81.545-.3515*along-.9362*depth, 1.396+v*.00367];
  };
  outlines.forEach((points,part)=>{
    const ink=part<16 ? [25,28,38] : [[0,95,75],[0,108,84],[0,77,65]][Math.floor((part-16)/2)];
    for (let i=0;i<points.length;i+=3) {
      const [a,b,c]=points.slice(i,i+3).map(p=>sign(p,.026));
      face(a,b,c,ink,18);
    }
  });
  // A low masonry plinth ties the panel to the sloping driveway.
  const base = (u,d,h)=>[44.647+.9362*u-.3515*d,-81.545-.3515*u-.9362*d,h];
  const corners=[[0,.03],[4.48,.03],[4.48,-.665],[0,-.665]];
  corners.forEach(([u,d],i)=>{
    const [v,e]=corners[(i+1)%4];
    quad(base(u,d,-.15),base(v,e,-.15),base(v,e,.222),base(u,d,.222),[81,74,65],18);
  });
  quad(...corners.map(([u,d])=>base(u,d,.222)),[101,94,86],18);
  const lawn = [32,43,12];
  quad([60.015,-84.5,.153],[63,-84.5,.153],[63,-77.8,.153],[60.015,-77.8,.153],lawn,16);
  quad([62.25,-89,.126],[65,-89,.126],[65,-82.67,.126],[62.25,-82.67,.126],lawn,16);

  // Cubic spans share tangents. Enter square to the concrete apron.
  const spans = [
    [[60.015,-81.55],[61.5,-81.55],[61.94,-84.15],[64.55,-85.01]],
    [[64.55,-85.01],[67.16,-85.87],[67.7,-85.68],[70.6,-87.10]],
    [[70.6,-87.10],[73.5,-88.52],[74.6,-89.27],[76.6,-89.27]],
    [[76.6,-89.27],[78.6,-89.27],[79.55,-88.94],[81,-89.07]],
    [[81,-89.07],[82.45,-89.20],[83.3,-89.48],[84.54,-89.48]]
  ];
  const curb = [60,76,94];
  const halfWidth = .76, edging = .085;
  let previous;
  for (const [i,[a,b,c,d]] of spans.entries()) {
    for (let j=0;j<=64;j++) {
      if (i && !j) continue;
      const t=j/64, u=1-t;
      const [x,y]=a.map((v,k)=>u**3*v+3*u*u*t*b[k]+3*u*t*t*c[k]+t**3*d[k]);
      const [dx,dy]=a.map((v,k)=>u*u*(b[k]-v)+2*u*t*(c[k]-b[k])+t*t*(d[k]-c[k]));
      const length=Math.hypot(dx,dy);
      // Measure the clear width normal to the centreline, even on steep bends.
      const row = [-halfWidth-edging,-halfWidth,halfWidth,halfWidth+edging]
        .map(offset=>[x-offset*dy/length,y+offset*dx/length,.166]);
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
    for(let tier=0;tier<11;tier++) {
      const z=.12+tier*.068;
      for(let j=0;j<16;j++) {
        const a=j*Math.PI/8,b=a+Math.PI/8;
        const r=.155+.004*tier;
        quad(point(a,r,z),point(b,r,z),point(b,r+.018,z+.069),point(a,r+.018,z+.069),[28+2*tier,16+tier,8]);
      }
    }
    // Close the trunk and sink the lower fronds into a solid crown.
    for(let j=0;j<16;j++) {
      const a=j*Math.PI/8,b=a+Math.PI/8;
      face(point(a,.212,.86),point(b,.212,.86),point(0,0,.94),[29,23,9]);
    }
    for(let i=0;i<68;i++) {
      const angle=i*2.39996, lift=i/68;
      const span=(1.19-.81*lift)*(1+.08*Math.sin(i*19));
      const leaf=(t,w=0)=>point(angle,t*span,.766+(.98+.39*lift)*t-(.89-.47*lift)*t*t,w);
      const green=[8+i%6,23+i%14,6+i%5];
      for(let j=0;j<30;j++) {
        const t=j/30, next=(j+1)/30;
        quad(leaf(t,-.013),leaf(next,-.009),leaf(next,.009),leaf(t,.013),green,20);
        const reach=.118*Math.sin(Math.PI*t)**.6;
        for(const side of [-1,1]) {
          const tip=leaf(t+.125,side*reach);
          tip[2]+=.028;
          face(leaf(t),leaf(next+.003),tip,green,20);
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
