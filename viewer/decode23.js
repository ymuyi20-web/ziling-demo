self.onmessage=async({data:{url}})=>{
try{
 let res,cache;
 try{cache=await caches.open('ziling-mesh-23');res=await cache.match(url)}catch{}
 if(!res){res=await fetch(url);if(!res.ok)throw Error('资源读取失败');if(cache)cache.put(url,res.clone()).catch(()=>{})}
 const a=new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()),n=a.length/20;
 if(!Number.isInteger(n)||n%3)throw Error('模型文件不完整');
 const b=new Uint8Array(a.length),f=new Float32Array(b.buffer);
 for(let j=0;j<3;j++){let d=0,k=4*n*j;for(let i=0;i<n;i++)f[5*i+j]=(d+=(a[k+i]|a[k+n+i]<<8|a[k+2*n+i]<<16|a[k+3*n+i]<<24))*.001}
 for(let j=12;j<20;j++){for(let i=0;i<n;i++)b[20*i+j]=a[j*n+i]}
 // Retire the old disconnected cycads and dark path while retaining vertex
 // offsets used by the progressive mesh loader and plot picking.
 for (let i=0; i<n; i+=3) {
   const x=f[5*i], y=f[5*i+1], z=f[5*i+2];
   if (x<58 || y>-61) continue;
   const offset=i*20;
   const material=b[offset+15];
   const color=b[offset+16]<<16 | b[offset+17]<<8 | b[offset+18];
   if (material===10 && color===0x3b521f) {
     for(let j=offset;j<offset+60;j+=20) b.set([16,32,43,12],j+15);
   }
   const nearTree=Math.abs(x-61.11)<1.3 && (Math.abs(y+78.33)<1.3 || Math.abs(y+62.96)<1.3);
   const cycad=nearTree && z<1.1 && [0x071006,0x091408,0x0b190a,0x1e130a].includes(color);
   const path=y<-83.2 && x<85 && (color===0x595c57 || (material===13 && color===0x3b5463)
     || (Math.abs(z-.16)<.001 && [0xb0ab9c,0xb5afa0,0xb9b4a5,0xbeb9a9,0xc2bdae].includes(color)));
   if (cycad || path) b.fill(0,offset,offset+60);
 }
 // Centre the three striped blocks along the left culvert wall.
 for (let i=0; i<n; i+=3) {
   const x=f[5*i], y=f[5*i+1], offset=i*20;
   if (x<43.59 || x>44.56 || y< -85.22 || y> -82.48) continue;
   const color=b[offset+16]<<16 | b[offset+17]<<8 | b[offset+18];
   if (color!==0xd47d0b && color!==0x060706) continue;
   // The outer block was offset towards the driveway and buried in the paving.
   const outer=y< -84.3;
   for (let j=5*i; j<5*i+15; j+=5) {
     f[j]-=outer ? .365 : .065;
     f[j+1]+=outer ? .12 : .021;
     if (outer) f[j+2]+=.125;
   }
 }
 // In the V2.3 mesh the entrance sign shares materials with roads and walls.
 // Assign its panel, seams and lettering an unlit material in every detail level.
 for (let i = 0; i < n; i += 3) {
   const x = f[i * 5], y = f[i * 5 + 1];
   if (x < 44.63 || x > 49.06 || y < -83.15 || y > -80.90) continue;
   const offset = i * 20;
   const color = b[offset + 16] << 16 | b[offset + 17] << 8 | b[offset + 18];
   let ink;
   switch (color) {
     case 0xb8bab0: ink = [174, 169, 161]; break;
     case 0x70756b: ink = [150, 144, 136]; break;
     case 0x800e0a:
       ink = [133, 24, 43];
       for (let j=5*i+2; j<5*i+15; j+=5) f[j]+=.185;
       break;
     case 0x182129:
     case 0x074529:
       b.fill(0,offset,offset+60);
       continue;
     default: continue;
   }
   for (let vertex = offset; vertex < offset + 60; vertex += 20) {
     b[vertex + 15] = 18;
     b.set(ink, vertex + 16);
   }
 }
 postMessage(b.buffer,[b.buffer])
}catch(e){postMessage(String(e))}
}
