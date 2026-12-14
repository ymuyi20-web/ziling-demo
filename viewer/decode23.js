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
 // In the V2.3 mesh the entrance sign shares materials with roads and walls.
 // Assign its panel, seams and lettering an unlit material in every detail level.
 for (let i = 0; i < n; i += 3) {
   const x = f[i * 5], y = f[i * 5 + 1];
   if (x < 44.63 || x > 49.06 || y < -83.15 || y > -80.90) continue;
   const offset = i * 20;
   const color = b[offset + 16] << 16 | b[offset + 17] << 8 | b[offset + 18];
   let ink;
   switch (color) {
     case 0xb8bab0: // Stone
     case 0x70756b: // Panel joints
       ink = [240, 241, 236]; break;
     case 0x800e0a: ink = [183, 34, 27]; break;
     case 0x182129: ink = [30, 53, 69]; break;
     case 0x074529: ink = [12, 104, 87]; break;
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
