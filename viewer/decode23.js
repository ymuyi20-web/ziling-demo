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
 postMessage(b.buffer,[b.buffer])
}catch(e){postMessage(String(e))}
}
