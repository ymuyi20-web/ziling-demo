import { landscape } from './entrance.js?v=235';
import { createSoftwareRenderer } from './software.js?v=4';
import { createFieldLabels } from './field-labels.js?v=15';
import { createTrialLabels } from './trial-labels.js?v=13';

const byId = id => document.getElementById(id);
const canvas = byId('model');
const fieldMode = new URLSearchParams(location.search).get('mode') === 'field';
document.body.classList.toggle('field-mode', fieldMode);
const tell = (type, zone, plot) => parent.postMessage({source:'ziling-map',type,zone,plot},location.origin);

const loading = byId('loading');

const add = (a, b) => a.map((v, i) => v + b[i]);
const scale = (a, amount) => a.map(v => v * amount);
const cross = ([x, y, z], [a, b, c]) => [y * c - z * b, z * a - x * c, x * b - y * a];
const unit = v => scale(v, 1 / Math.hypot(...v));
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const TAU = 2 * Math.PI;

async function load(path, kind) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(path + ' (' + response.status + ')');
  if (kind === 'gzip') {
    const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
    return new Response(stream).arrayBuffer();
  }
  return response[kind]();
}

function packed(name){
 const url=new URL('./'+name+'.z23?v=231',import.meta.url).href;
 return new Promise((ok,fail)=>{
 let w=new Worker(new URL('./decode23.js?v=237',import.meta.url));w.onmessage=e=>{w.terminate();if(typeof e.data==='string')fail(Error(e.data));else ok(e.data)};w.onerror=e=>{w.terminate();fail(Error(e.message))};w.postMessage({url})
 })
}
const stages=[["播种", "萌发", "出苗", "秧苗", "分蘖", "拔节", "幼穗分化", "孕穗", "抽穗", "扬花", "乳熟", "软蜡熟", "硬蜡熟", "成熟"], ["播种", "萌发", "出苗", "三叶苗", "分蘖", "拔节", "孕穗", "抽穗", "扬花", "水熟", "乳熟", "软蜡熟", "硬蜡熟", "成熟"], ["播种", "萌发", "VE 出苗", "V3 三叶", "V6 六叶", "V9 九叶", "V12 十二叶", "VT 抽雄", "R1 吐丝", "R2 籽粒泡期", "R3 乳熟", "R4 面团期", "R5 凹陷期", "R6 生理成熟"]];
const grainNames=['水稻','小麦','玉米'];
let realistic=false,redraw=()=>{},cropsOn=true;
const cropInfo=x=>{
 let i=grainNames.indexOf(x.crop),s=(x.stage||'').replace(/期$/,'');
 if(i<0)return [i,-1];
 let aliases={'苗':3,'苗期':3,'秧苗':3,'三叶':3,'开花':9,'蜡熟':11,'灌浆':10,'收获':13,'拔节':5,'成熟':13,'孕穗':7,'抽穗':8,'吐丝':8,'抽雄':7,'分蘖':4,'乳熟':10};
 let j=stages[i].findIndex(t=>t===s||t.endsWith(' '+s));
 return [i,j<0?(aliases[s]??-1):j]
};
const sample=[...'ABCDEFGHI'].map((id,i)=>({id,crop:i<3?'小麦':i===3?'油菜':'水稻',stage:i<3?'分蘖期':i===3?'莲座期':'已收获',live:i<4}));
function states(){return window.parent.__zState?.a?.slice(0,9)||sample}
function palette(){
return new Float32Array(states().flatMap(x=>{
 const [i,j]=cropInfo(x);
 if(!cropsOn||!x.live)return [0,0,0,0];
 if(i<0)return x.crop==='油菜'?[.12,.27,.049,.74]:[.14,.245,.071,.5];
 if(j<0)return [.137,.244,.07,.57];
 let t=Math.min(1,Math.max(0,(j-9)/4)),g=i===0?[.17,.38,.065]:i===1?[.135,.292,.035]:[.087,.26,.034];
 return [...g.map((n,k)=>n*(1-t)+[.72,.46,.092][k]*t),[0,0,.12,.36,.64,.78,.87,.93,.98,.97,.99,1,1,1][j]]
}))
}
let contactImage=new Image();contactImage.onload=()=>redraw();contactImage.src='./ao23.png';
let shadowImage=new Image();shadowImage.onload=()=>redraw();shadowImage.src='./sun23.png';
function textures(gl,prog){
 let mapped=false,ao=gl.createTexture(),ready=false,sun=gl.createTexture(),noise=gl.createTexture();
 function bind(t,i){gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,t)}
 for(let [tex,i] of [[ao,3],[sun,1]]){bind(tex,i);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
 for(let p of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,p,gl.CLAMP_TO_EDGE);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);}
 bind(noise,2);let a=new Uint8Array(256*256),seed=457;for(let j=0;j<a.length;j++){seed=seed*16807%2147483647;a[j]=seed%256}
 gl.texImage2D(gl.TEXTURE_2D,0,gl.LUMINANCE,256,256,0,gl.LUMINANCE,gl.UNSIGNED_BYTE,a);gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
 const u=k=>gl.getUniformLocation(prog,k);
 gl.uniform1i(u('aoMap'),3);gl.uniform1i(u('sunmap'),1);gl.uniform1i(u('grainmap'),2);
 return view=>{bind(ao,3);if(!mapped&&contactImage.naturalWidth){gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,contactImage);mapped=true}bind(noise,2);bind(sun,1);if(!ready&&shadowImage.naturalWidth){gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,shadowImage);ready=true}
 gl.activeTexture(gl.TEXTURE0);gl.uniform1f(u('exterior'),view.interior||view.office?0:1);gl.uniform1f(u('span'),view.position?8:view.width);gl.uniform1f(u('realism'),+realistic);gl.uniform4fv(u('crops[0]'),palette())}
}
function stands(gl,program,mesh){
 const ext=gl.getExtension('ANGLE_instanced_arrays');if(!ext)return ()=>{};
 const attr=gl.getAttribLocation(program,'offsetPlant'),tint=gl.getUniformLocation(program,'leafColor');
 const f=new Float32Array(mesh),bytes=new Uint8Array(mesh),tri=[];
 for(let k=0;k<bytes.length;k+=60){let m=bytes[k+15];if(m>0&&m<=9)tri.push([m-1,k/4])}
 let last='',groups=[],cache=new Map();
 function blade(species,ear){
 let key=species+':'+ear;if(cache.has(key))return cache.get(key);
 let raw=[];function face(a,b,c){raw.push(...a,...b,...c)}
 for(let j=0;j<6;j++){
 let t=j*2.4,co=Math.cos(t),si=Math.sin(t),h=species===2?.13*j:.02*j,r=species===2?.30:.225,w=species===2?.046:.037;
 let mid=[co*r*.46,si*r*.46,h+.35],left=[mid[0]+w*si,mid[1]-w*co,mid[2]],right=[mid[0]-w*si,mid[1]+w*co,mid[2]];
 face([0,0,h],left,right);face(left,[r*co,r*si,h+(species===2?.28:.56+.17*(j%2))],right)}
 face([-.019,0,0],[.019,0,0],[0,0,1]);face([0,-.02,0],[0,.02,0],[0,0,1]);
 if(ear){face([-.035,0,.81],[.035,0,.81],[species===0?.17:.035,0,1.06]);face([0,-.04,.81],[0,.04,.81],[.02,.025,1.06])}
 const a=new Uint8Array(raw.length/3*20),v=new Float32Array(a.buffer);
 for(let j=0;j<raw.length/3;j++){v.set(raw.slice(j*3,j*3+3),j*5);a.set([18,25,120,0,90,160,40,0],j*20+12)}
 let buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,a,gl.STATIC_DRAW);let result=[buf,a.length/20];cache.set(key,result);return result}
 let positions=gl.createBuffer();
 return (view,bind)=>{
 if(!cropsOn||view.office||view.interior||!view.position&&view.width>61)return;
 let [cx,cy]=view.position||view.target,s=states(),k=[Math.floor(cx/9),Math.floor(cy/9),...s.map(x=>x.crop+x.stage+x.live)].join('/');
 if(k!==last){last=k;groups=[];let all=[];
 for(let [i,x] of s.entries()){
 let [species,j]=cropInfo(x);if(!x.live||species<0||j<2)continue;
 let H=species===2?[0,0,.05,.21,.48,.95,1.55,2.06,2.19][Math.min(j,8)]:[0,0,.04,.16,.29,.46,.68,.78,.87,.95][Math.min(j,9)];
 let step=species===2?.72:.43,dy=species===2?.43:.39,start=all.length/4,seen=new Set();
 for(let [zone,b] of tri){if(zone!==i)continue;
 let ax=f[b],ay=f[b+1],bx=f[b+5],by=f[b+6],ux=f[b+10],uy=f[b+11],det=(bx-ax)*(uy-ay)-(by-ay)*(ux-ax);
 if(Math.abs(det)<.01)continue;
 for(let X=Math.ceil(Math.max(cx-35,Math.min(ax,bx,ux))/step);X*step<Math.min(cx+35,Math.max(ax,bx,ux));X++)for(let Y=Math.ceil(Math.max(cy-35,Math.min(ay,by,uy))/dy);Y*dy<Math.min(cy+35,Math.max(ay,by,uy));Y++){
 let r=Math.sin(X*113+Y*19),px=X*step+r*.027,py=Y*dy+Math.cos(Y*83+X)*.063,l=((px-ax)*(uy-ay)-(py-ay)*(ux-ax))/det,m=((py-ay)*(bx-ax)-(px-ax)*(by-ay))/det,id=X*10000+Y;
 if(l<0||m<0||l+m>1||seen.has(id))continue;seen.add(id);all.push(px,py,f[b+2],H*(1+r*.14))}}
 if(all.length/4>start)groups.push({start,count:all.length/4-start,i,blade:blade(species,j>=8)})}
 gl.bindBuffer(gl.ARRAY_BUFFER,positions);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(all),gl.DYNAMIC_DRAW)}
 if(!groups.length)return;
 gl.enableVertexAttribArray(attr);ext.vertexAttribDivisorANGLE(attr,1);
 let pal=palette();
 for(let g of groups){bind(g.blade[0]);gl.uniform3fv(tint,pal.subarray(g.i*4,g.i*4+3));gl.bindBuffer(gl.ARRAY_BUFFER,positions);gl.vertexAttribPointer(attr,4,gl.FLOAT,false,16,g.start*16);ext.drawArraysInstancedANGLE(gl.TRIANGLES,0,g.blade[1],g.count)}
 ext.vertexAttribDivisorANGLE(attr,0);gl.disableVertexAttribArray(attr);gl.vertexAttrib4f(attr,0,0,0,0)
 }
}
function shader(gl, type, source) {
  const result = gl.createShader(type);
  gl.shaderSource(result, source);
  gl.compileShader(result);
  if (!gl.getShaderParameter(result, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(result));
  return result;
}

function createRenderer(geometry, count, baseCount) {
  const gl = canvas.getContext('webgl', { antialias: true, alpha: true });window.zPalette=palette;
  if (!gl) return createSoftwareRenderer(canvas, geometry, count, baseCount, cameraAxes, frustum);
  const program = gl.createProgram();
  gl.attachShader(program, shader(gl, gl.VERTEX_SHADER, [
    'attribute vec3 position, normal, color;',
    'attribute float plot, material; attribute vec4 offsetPlant; uniform vec3 leafColor; varying vec3 wp; varying float mat;',
    'uniform vec3 center, right, up, eye;',
    'uniform vec2 halfSize;',
    'uniform mat4 model;',
    'uniform float perspective; uniform vec3 orbitProjection;',
    'varying vec3 surface, facing;',
    'varying float plotID;',
    'void main() {',
    '  wp=(model*vec4(position,1.)).xyz;mat=material;if(offsetPlant.w>0.)wp=offsetPlant.xyz+position*offsetPlant.w;vec3 p=wp-center;',
    '  vec2 screen = vec2(dot(p,right), dot(p,up))/halfSize;',
    '  float depth = -dot(p,eye);',
    '  gl_Position = perspective > 0.5 ? vec4(screen, 1.0004*depth-0.23, depth) : vec4(screen, depth*orbitProjection.y+orbitProjection.z, 1.0+depth*orbitProjection.x);',
    '  surface=offsetPlant.w>0.?leafColor*(.60+position.z*.63+offsetPlant.w*.07):color; facing = (model * vec4(normal,0.0)).xyz; plotID = plot;',
    '}'
  ].join('\n')));
  const derivatives = gl.getExtension('OES_standard_derivatives');
  gl.attachShader(program, shader(gl, gl.FRAGMENT_SHADER, `${derivatives ? '#extension GL_OES_standard_derivatives : enable' : ''}
 precision highp float;
varying vec3 surface,facing,wp;
varying float plotID,mat;
uniform float selecting,highlighted,span,exterior,realism;
uniform sampler2D sunmap,grainmap,aoMap;
uniform vec3 eye;
uniform vec4 crops[9];
float shadow(vec2 uv,float z){
 return smoothstep(.09,.21,texture2D(sunmap,uv).r*7.2857-z);
}
void main(){
 if(selecting>.5){gl_FragColor=vec4(plotID/255.,0.,0.,1.);return;}
 if(abs(mat-18.)<.4){gl_FragColor=vec4(surface,1.);return;}
 vec3 n=normalize(facing),base=surface;
 float nd=max(0.,dot(n,normalize(vec3(-.62,-.83,1.))));
 float occ=0.,ao=0.;
 if(exterior>.5&&wp.z>-.1){
 vec2 contact=texture2D(aoMap,(wp.xy+112.)/224.).rg;ao=contact.r*(1.-smoothstep(.11,.45,abs(wp.z-contact.g*7.5)));vec2 uv=(wp.xy+wp.z*vec2(.62,.83)+112.)/224.;
 vec2 dx=vec2(.00023,0.);
 occ=.25*(shadow(uv+dx,wp.z)+shadow(uv-dx,wp.z)+shadow(uv+dx.yx,wp.z)+shadow(uv-dx.yx,wp.z));
 }
 vec2 xy=wp.xy;
 vec2 uv=abs(n.z)>.65?xy:vec2(abs(n.x)>.55?wp.y:wp.x,wp.z);
 float a=texture2D(grainmap,uv*.045).r-.5;
 float b=texture2D(grainmap,uv*.44).r-.5;
 float c=texture2D(grainmap,uv*2.1).r-.5;
 float fade=1.-smoothstep(35.,160.,span);
 if(abs(mat-19.)<.4){
   vec2 tile=xy/.19;
   vec2 edge=.5-abs(fract(tile)-.5);
   vec2 pixel=${derivatives ? 'max(fwidth(tile),vec2(.025))' : 'vec2(max(.025,span*.008))'};
   vec2 seam=(1.-smoothstep(vec2(0.),pixel,edge))*min(vec2(1.),.065/pixel);
   base*=1.-.60*max(seam.x,seam.y)*(1.-smoothstep(20.,48.,span));
   occ*=.48;
 }else if(abs(mat-20.)<.4){
   n=faceforward(n,-eye,n);
   base*=1.12+.26*a;
 }else if(mat>.5&&mat<10.5){
 vec4 crop=vec4(0.);
 for(int i=0;i<9;i++){if(abs(mat-float(i+1))<.25)crop=crops[i];}
 float row=sin((xy.x-.04*xy.y)*18.+a*1.3);
 float bed=cos(xy.x*3.05+xy.y*.11);
 vec3 dirt=vec3(.265,.145,.068)*(1.+.57*a+.58*b+.38*c+.095*bed+.18*fade*row);
 if(mat>=6.&&mat<9.5)dirt=mix(dirt,vec3(.115,.129,.087),.24);
 float cover=clamp(crop.a*(1.+.48*fade*row+.09*bed+.4*a+.53*b),0.,1.);
 base=mix(dirt,crop.rgb*(1.+a*.52+b*.44+.13*bed+.09*row*fade),cover);
 }else if(abs(mat-12.)<.4){
 // Continuous concrete with subtle variation, without a repeating slab grid.
 base=mix(base,vec3(dot(base,vec3(.33))),.78)*(1.+.055*a+.035*b+.02*c);
 }else if(abs(mat-13.)<.4){
 float glint=pow(1.-abs(dot(n,eye)),3.);
 base=mix(base,vec3(.33,.61,.69),.31)+glint*.23+.09*a;
 }else if(abs(mat-14.)<.4){
 float tile=cos(uv.x*42.)*cos(uv.y*42.);
 base*=1.+fade*.18*tile+.2*a+.21*b;
 }else if(abs(mat-15.)<.4){
 base*=.96+.04*a+.08*c-.15*exp(-max(0.,wp.z-.14)*2.);
 }else if(mat>15.5&&mat<17.5){
 base*=vec3(.89,1.13,.94)*(1.+a*.35+b*.6+c*.48);
 }
 float sky=.37+.15*n.z;
 vec3 rgb=base*(sky*vec3(.84,.95,1.08)+max(nd,0.)*(1.-occ*.95)*vec3(.78,.72,.61));
 rgb*=(1.-.16*occ)*(1.-.53*ao);
 if(mat<.5&&base.b>base.r*1.7&&base.b>.04&&abs(n.z)<.3)
 rgb+=vec3(.06,.108,.15)*(.5+.5*abs(sin(uv.x*.65+wp.z)));
 rgb=pow(max(rgb,vec3(.0)),vec3(.495));
 if(realism>.5)rgb=mix(rgb,vec3(.76,.83,.81),smoothstep(25.,145.,length(wp.xy))*0.045);
 if(highlighted>.5&&abs(plotID-highlighted)<.4)rgb=mix(rgb,vec3(.82,.96,.55),.69);
 gl_FragColor=vec4(rgb,1.);
}
`));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const plants=stands(gl,program,geometry),lighting=textures(gl,program);
  const off=gl.getAttribLocation(program,'offsetPlant');
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, geometry, gl.STATIC_DRAW);
  const fields = [
    ['material',1,gl.UNSIGNED_BYTE,false,15],['position', 3, gl.FLOAT, false, 0], ['normal', 3, gl.BYTE, true, 12],
    ['color', 3, gl.UNSIGNED_BYTE, true, 16], ['plot', 1, gl.UNSIGNED_BYTE, false, 19]
  ];
  const attributes = fields.map(([name, ...format]) => [gl.getAttribLocation(program, name), ...format]);
  const uniforms = Object.fromEntries(['center', 'right', 'up', 'eye', 'halfSize', 'selecting', 'highlighted', 'model', 'perspective', 'orbitProjection'].map(name => [name, gl.getUniformLocation(program, name)]));
  gl.enable(gl.DEPTH_TEST);
  gl.disable(gl.DITHER);
  gl.clearColor(0, 0, 0, 0);

  const framebuffer = gl.createFramebuffer();
  const texture = gl.createTexture();
  const depth = gl.createRenderbuffer();
  let pickWidth = 0;
  let pickHeight = 0;
  let visibleCount = count;
  let vinesBuffer;
  let vinesCount = 0;
  let vinesShown = true;

  const identity = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  let robotBuffer;
  function bindVertices(source) {
    gl.bindBuffer(gl.ARRAY_BUFFER, source);
    for (const [location, size, type, normalized, offset] of attributes) {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, type, normalized, 20, offset);
    }
  }

  function draw(view, highlighted, pick = false, robot) {
    gl.useProgram(program);
    gl.disableVertexAttribArray(off);gl.vertexAttrib4f(off,0,0,0,0);lighting(view);bindVertices(buffer);
    const density = view.position?Math.min(1,1050/canvas.clientWidth,740/canvas.clientHeight):Math.min(window.devicePixelRatio||1,1.6);
    const width = Math.max(1, Math.round(canvas.clientWidth * density));
    const height = Math.max(1, Math.round(canvas.clientHeight * density));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, pick ? framebuffer : null);
    if (pick && (pickWidth !== width || pickHeight !== height)) {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, width, height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) return false;
      pickWidth = width;
      pickHeight = height;
    }
    const axes = cameraAxes(view);
    const aspect = width / height;
    const size = frustum(view.width, aspect);
    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform3fv(uniforms.center, view.position ?? view.target);
    gl.uniform1f(uniforms.perspective, Number(Boolean(view.position)));
    // Keep the target plane at the same scale while changing perspective.
    const k = axes.convergence || 0;
    const near = k ? Math.max(-850, .25-1/k) : -850;
    const slope = (2+k*(850+near))/(850-near);
    gl.uniform3f(uniforms.orbitProjection,k,slope,1+850*(k-slope));
    gl.uniformMatrix4fv(uniforms.model, false, identity);
    gl.uniform3fv(uniforms.right, axes.right);
    gl.uniform3fv(uniforms.up, axes.up);
    gl.uniform3fv(uniforms.eye, axes.eye);
    if (view.position) gl.uniform2f(uniforms.halfSize, 0.58 * aspect, 0.58);
    else gl.uniform2f(uniforms.halfSize, size / 2, size / aspect / 2);
    gl.uniform1f(uniforms.selecting, Number(pick));
    gl.uniform1f(uniforms.highlighted, highlighted);
    gl.drawArrays(gl.TRIANGLES, 0, visibleCount);
    if (vinesShown && vinesBuffer) {
      bindVertices(vinesBuffer);
      gl.drawArrays(gl.TRIANGLES, 0, vinesCount);
    }
    if(!pick)plants(view,bindVertices);
    if (robot) {
      if (!robotBuffer) {
        robotBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, robotBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, robot.geometry, gl.STATIC_DRAW);
      }
      bindVertices(robotBuffer);
      for (const { start, count, matrix } of robot.parts) {
        gl.uniformMatrix4fv(uniforms.model, false, matrix);
        gl.drawArrays(gl.TRIANGLES, start, count);
      }
    }
    return true;
  }

  function pick(view, x, y) {
    if (!draw(view, 0, true)) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return 0;
    }
    const pixel = new Uint8Array(4);
    const rect = canvas.getBoundingClientRect();
    const col = clamp(Math.floor((x - rect.left) * canvas.width / rect.width), 0, canvas.width - 1);
    const row = clamp(canvas.height - 1 - Math.floor((y - rect.top) * canvas.height / rect.height), 0, canvas.height - 1);
    gl.readPixels(col, row, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return pixel[0];
  }
  return {
    draw, pick, supportsRoam: true,
    addVines(mesh) {
      vinesBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vinesBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.STATIC_DRAW);
      vinesCount = mesh.byteLength / 20;
    },
    setVines(shown) {
      vinesShown = shown;
      visibleCount = shown ? count : baseCount;
    }
  };
}

function cameraAxes(view) {
  // Fade to a plan view overhead, and limit dolly travel at close zoom.
  const convergence = view.orbit && !view.position
    ? clamp((1.52-view.elevation)/.62,0,1)/Math.hypot(17,1.18*view.width) : 0;
  if (view.fixed) {
    const eye = unit(view.fixed.eye);
    const right = unit(cross(view.fixed.up, eye));
    return { eye, right, up: cross(eye, right), convergence };
  }
  const { azimuth, elevation } = view;
  const eye = [Math.cos(azimuth) * Math.cos(elevation), Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation)];
  const right = [-Math.sin(azimuth), Math.cos(azimuth), 0];
  return { eye, right, up: cross(eye, right), convergence };
}

function frustum(width, aspect) {
  return width * Math.max(1, aspect / (1500 / 1100));
}

function run(scene, geometry) {
  const baseCount = geometry.byteLength/20;
  if (geometry.byteLength !== baseCount * 20) throw new Error('基础模型数据不完整。');
  let renderer = createRenderer(geometry, baseCount, baseCount);
  const cameras = new Map(scene.cameras.map(camera => [camera.name, camera]));
  for (const camera of cameras.values()) if (camera.office && !camera.name.startsWith('办公房间｜')) camera.width = 39;
  const overview = cameras.get('三维总览');
  const entryView = {
    name: '入口视角',
    eye: unit([-1, -0.48, 0.43]),
    up: [0, 0, 1],
    target: [62, -74, 0.9],
    width: 51
  };
  cameras.set(entryView.name, entryView);
  const plotCenter = scale(scene.plots.reduce((sum, plot) => add(sum, plot.center), [0, 0, 0]), 1 / scene.plots.length);
  cameras.set('试验小区', { name: '试验小区', target: plotCenter, eye: overview.eye, up: overview.up, width: 87 });
  const view = {};
  let interiorRenderer;
  let officeRenderer;
  let officeRequest;
  let interiorRequest;
  let insideMesh;
  let walkThroughRenderer;
  let roam;
  const fieldLabelToggle = byId('show-field-labels');
  const drawFieldLabels = createFieldLabels(byId('field-labels'), zone => {
    if (fieldMode) chooseArea(zone,true);
    else tell('zone',zone);
  });
  const trialZone = byId('trial-zone');
  const defaultView = fieldMode ? cameras.get('俯视布局') : overview;
  let selectedZone=null;
  let activeTrial=null;
  const nameToggle=byId('show-trial-names');
  byId('field-workflow').hidden=!fieldMode;
  nameToggle.addEventListener('change', queueNames);
  document.addEventListener('ziling-controls-layout', queueNames);
  function queueNames(){queueDraw();}
  async function chooseArea(zone, user){
    selectedZone=zone;
    const target=trialLabels.cameras[zone];
    if(target && activeTrial!==zone) setCamera(target,target.name,zone);
    else if(!target && activeTrial) setCamera(defaultView);
    if(user){
      if(!target && document.fullscreenElement){try{await document.exitFullscreen()}catch{}}
      tell('zone',zone);
    }
    queueDraw();
  }
  const trialLabels = createTrialLabels(byId('trial-labels'), scene.plots, fieldMode ? async (zone,plot) => {
    if(document.fullscreenElement){try{await document.exitFullscreen()}catch{}}
    tell('plot',zone,plot);
  } : null);
  addEventListener('message', e=>{
    if(e.origin!==location.origin||e.source!==parent||e.data?.source!=='ziling-dashboard')return;
    const {zone,plot}=e.data;
    const buttons=[...byId('trial-labels').querySelectorAll('button')];
    const returning=fieldMode&&plot==null&&buttons.find(b=>b.dataset.zone===zone&&b.classList.contains('picked'));
    for(const b of buttons)b.classList.toggle('picked',b.dataset.zone===zone&&b.dataset.plotId===String(plot));
    if(returning)returning.focus({preventScroll:true});
    if(typeof zone==='string' && /^[A-I]$/.test(zone)){
      if(fieldMode)chooseArea(zone,false); else{selectedZone=zone;queueDraw()}
    }else{selectedZone=null;queueDraw();}
  });
  trialZone.disabled = false;
  const labelViews = new Set(['三维总览', '俯视布局']);
  fieldLabelToggle.disabled = false;
  let framePending = false;
  let firstFrameDrawn = false;
  let vinesReady = false;
  let vinesRequest;
  const vinesToggle = byId('show-vines');
  const vinesLabel = byId('vines-label');
  let suppressClick = false;
  let previousTrialView = null;

  const queueDraw = () => {
    if (framePending) return;
    framePending = true;
    requestAnimationFrame(() => {
      framePending = false;
      if (roam?.active) return;
      quality();const currentRenderer = view.office && byId("office-cutaway").checked ? officeRenderer : view.interior ? interiorRenderer : renderer;
      if (!currentRenderer) return;
      currentRenderer.draw(view, 0);
      if (!firstFrameDrawn) {
        firstFrameDrawn = true;
        performance.mark('ziling-overview-rendered');
        document.body.classList.add('loaded23');
      }
      const axes = cameraAxes(view);
      const worldWidth = frustum(view.width, canvas.clientWidth / canvas.clientHeight);
      drawFieldLabels({ view, axes, worldWidth, shown: fieldLabelToggle.checked && !trialZone.value, showNames: nameToggle.checked, selected:selectedZone });
      trialLabels.draw({ view, axes, worldWidth, zone: trialZone.value });
    });
  };

  let high,hiRequest,ivy,detailWanted=false,visibleRenderer=renderer;
  function switchQuality(){
    const fine=detailWanted&&high;
    renderer=fine?high:visibleRenderer;
    if(ivy&&high)high.setVines(vinesToggle.checked);
  }
  async function ensureHigh(){
    if(high)return;
    if(!hiRequest)hiRequest=packed('detail').then(extra=>{
      if(extra.byteLength+geometry.byteLength!==scene.baseVertexCount*20)throw Error('细节文件异常');
      let joined=new Uint8Array(geometry.byteLength+extra.byteLength);
      joined.set(new Uint8Array(geometry));joined.set(new Uint8Array(extra),geometry.byteLength);geometry=joined.buffer;
      high=createRenderer(geometry,scene.baseVertexCount,scene.baseVertexCount);
      performance.mark('ziling-detail-ready');switchQuality();queueDraw()
    }).catch(e=>{hiRequest=null;console.warn(e);vinesLabel.textContent='细节加载失败，切换视角重试';throw e});
    return hiRequest
  }
  function loadVines(){
    if(!vinesToggle.checked||ivy||vinesRequest)return;
    vinesRequest=Promise.all([ensureHigh(),packed('ivy')]).then(([,mesh])=>{
      if(mesh.byteLength!==(scene.vertexCount-scene.baseVertexCount)*20)throw Error('藤蔓数据不完整');
      if(high.addVines)high.addVines(mesh);
      else{let all=new Uint8Array(geometry.byteLength+mesh.byteLength);all.set(new Uint8Array(geometry));all.set(new Uint8Array(mesh),geometry.byteLength);high=createRenderer(all.buffer,scene.vertexCount,scene.baseVertexCount)}
      ivy=mesh.byteLength;performance.mark('ziling-vines-ready');switchQuality();queueDraw()
    }).catch(e=>{vinesToggle.checked=false;console.warn(e)}).finally(()=>vinesRequest=null)
  }
  function quality(){
    detailWanted=!!roam?.active||!view.interior&&!!(view.position||view.width<94);
    switchQuality();
    if(detailWanted&&!high&&!hiRequest)ensureHigh().catch(()=>{});
    if(detailWanted&&vinesToggle.checked&&(view.width<37||view.position||/围网|藤蔓/.test(view.fixed?.name||'')))loadVines()
  }
  redraw=queueDraw;
  function refresh(){
    let s=states();for(let b of document.querySelectorAll('[data-zone] .field-purpose')){let x=s.find(x=>x.id===b.parentElement.dataset.zone);if(x?.trial)b.textContent=x.trial}
    queueDraw()
  }
  window.addEventListener('z23data',refresh);
  const controls=document.createElement('section');controls.className='seasons';
  controls.innerHTML='<h2>田间观察</h2><label><input type="checkbox" id="showcrop" checked> 显示在种作物</label><label><input type="checkbox" id="sunny"> 自然背景</label><select aria-label="查看地块作物" id="which"></select><button id="observe">观察单株 ↗</button><small id="hint23"></small>';
  byId('views').parentElement.append(controls);
  function fill(){
    let o=byId('which'),v=o.selectedOptions[0]?.dataset.ref;o.replaceChildren();
    for(let x of states()){
      let list=window.parent.__zState?.b?.filter(b=>b.zone===x.id&&!b.end)||[x];
      for(let b of list){let [i,j]=cropInfo(b);if(!x.live||i<0||j<0)continue;
      let opt=new Option(x.id+'区 · '+b.crop+' '+b.stage,i+','+j);opt.dataset.ref=x.id+'-'+b.id;o.add(opt)}
    }
    for(let i=0;i<3;i++)o.add(new Option('图鉴 · '+grainNames[i]+'全生育期',i+',0'));
    if(v){const idx=[...o.options].findIndex(t=>t.dataset.ref===v);if(idx>=0)o.selectedIndex=idx;}
    byId('observe').disabled=!o.length;
    byId('hint23').textContent=(window.parent.__zState?'读取工作台 · ':'示例种植 · ')+'田间按区示意，混种请选单株查看'
  }
  fill();addEventListener('z23data',fill);
  byId('showcrop').onchange=e=>{cropsOn=e.target.checked;queueDraw()};
  byId('sunny').onchange=e=>{realistic=e.target.checked;document.body.classList.toggle('sunny23',realistic);queueDraw()};
  byId('observe').onclick=()=>{
    let [i,j]=byId('which').value.split(',').map(Number);
    let box=document.createElement('div');box.className='grainBox';box.innerHTML='<iframe title="作物生育阶段" src="./grain.html#'+i+','+Math.max(0,j)+'"></iframe><button>× 返回基地</button>';
    (document.fullscreenElement||document.body).append(box);box.querySelector('button').onclick=()=>box.remove()
  };
  function showInterior(showLoading = true) {
    if (interiorRenderer) return Promise.resolve();
    if (showLoading) {
      loading.textContent = '正在加载温室内部模型…';
      loading.hidden = false;
    }
    if (interiorRequest) return interiorRequest;
    interiorRequest = packed('house')
      .then(mesh => {
        const count = scene.interiorVertexCount;
        if (mesh.byteLength !== count * 20) throw new Error('温室内部模型数据不完整。');
        insideMesh = mesh;
        interiorRenderer = createRenderer(mesh, count, count);
        if (view.interior) {
          loading.hidden = true;
          queueDraw();
        }
      }).catch(error => {
        if (view.interior) loading.textContent = '温室内部模型加载失败，点击温室视角重试。';
        console.error(error);
      }).finally(() => { interiorRequest = undefined; });
    return interiorRequest;
  }

  function setCamera(camera, name = camera.name, zone = '') {
    roam?.stop();
    trialZone.value = zone;
    activeTrial = zone || null;
    const eye = unit(camera.eye);
    view.azimuth = Math.hypot(eye[0], eye[1]) > 0.0001 ? Math.atan2(eye[1], eye[0]) : Math.atan2(-camera.up[1], -camera.up[0]);
    view.elevation = clamp(Math.asin(eye[2]), -1.48, 1.55);
    view.target = [...camera.target];
    view.position = camera.position ? [...camera.position] : undefined;
    view.width = camera.width;
    view.orbit = camera === entryView || camera.name === '办公区内部总览';
    view.fixed = camera;
    view.interior = Boolean(camera.interior);
    view.office = Boolean(camera.office);
    if (view.office) byId('office-cutaway').checked = false;
    byId('office-note').hidden = !view.office;
    if (view.office && !officeRenderer && !officeRequest) {
      loading.hidden = false;
      loading.textContent = '正在加载办公区布局…';
      officeRequest = Promise.all([load('./office-layout.json?v=42','json'),packed('office')])
        .then(([metadata,mesh]) => {
          if (mesh.byteLength !== metadata.vertexCount*20) throw new Error('办公区模型数据不完整');
          const garden = landscape(mesh);
          officeRenderer = createRenderer(garden,garden.byteLength/20,garden.byteLength/20);
          if (view.office) loading.hidden=true;
          queueDraw();
        }).catch(error => { loading.textContent='办公区加载失败，点击视角重试'; console.error(error); })
        .finally(() => {officeRequest=undefined;});
    }
    loading.hidden = !(view.office && !officeRenderer);
    if (view.office) byId('view-name').textContent='办公区布局核对版 · 房间尺寸与转角位置为估算';
    if (view.interior) showInterior();
    fieldLabelToggle.checked = labelViews.has(name);
    byId('view-name').textContent = view.office ? '办公区 · ' + (byId('office-cutaway').checked ? '去顶查看' : '完整屋顶') : name;
    for (const button of document.querySelectorAll('[data-view]')) button.setAttribute('aria-pressed', String(button.dataset.view === name || (view.office && button.dataset.view === '办公区内部总览')));
    queueDraw();
  }

  byId('office-cutaway').addEventListener('change', () => {
    byId('view-name').textContent = '办公区 · ' + (byId('office-cutaway').checked ? '去顶查看' : '完整屋顶');
    queueDraw();
  });
  byId('office-top').addEventListener('click', () => {
    setCamera(cameras.get('办公区去顶俯视'));
    byId('office-cutaway').checked = true;
    byId('view-name').textContent = '办公区 · 去顶俯视';
    queueDraw();
  });
  const rooms = byId('office-rooms');
  for (const camera of cameras.values()) {
    if (!camera.name.startsWith('办公房间｜')) continue;
    rooms.append(new Option(camera.name.split('｜')[1], camera.name));
  }
  rooms.addEventListener('change', () => {
    const camera = cameras.get(rooms.value);
    if (!camera) return;
    setCamera(camera);
    byId('office-cutaway').checked = true;
    byId('view-name').textContent = camera.name.replace('办公房间｜', '办公区 · ');
    queueDraw();
  });
  byId('office-angle').addEventListener('click', () => setCamera(cameras.get('办公区内部总览')));
  const primary = [
    ['全场总览', '三维总览'],
    ['地块俯视', '俯视布局'],
    ['试验小区', '试验小区'],
    ['智能温室内部', '温室内部布局'],
    ['入口视角', '入口视角'],
    ['办公区', '办公区内部总览']
  ];
  const detailGroups = [
    ['试验小区与田块', [
      ['小区共用隔墙', '试验小区围边转角核对'],
      ['E 与 F 等宽间隔', 'E与F等宽间隔核对'],
      ['等宽田路', '等宽田路核对']
    ]],
    ['温室内部', [
      ['棚内俯视', '温室内部俯视'],
      ['左侧莴苣种植区', '温室左侧莴苣区'],
      ['4号侧门与横向小路', '温室4号侧门与横向小路'],
      ['入口与水肥设备', '温室入口设备'],
      ['右侧地坪与桌子', '温室右侧地坪与桌子'],
      ['主通道与横向基质槽', '温室内｜主通道与种植槽'],
      ['右后方 A 字架', '温室右后栽培架']
    ]],
    ['温室外部与办公区', [
      ['智能温室外观', '温室斜侧核对'],
      ['温室双门与花坛', '温室双门与花坛核对'],
      ['温室短侧双门', '温室短侧双门核对'],
      ['温室侧路', '温室侧路核对'],
      ['办公楼侧墙与四扇窗', '办公楼温室侧四窗'],
      ['办公正门与挂牌', '办公正门与挂牌核对'],
      ['院落正面', '院落正面核对']
    ]],
    ['排水与田间道路', [
      ['排水沟总览', '新增排水沟全线核对'],
      ['旱田间排水沟', '旱田间直沟与G沟接点'],
      ['土路跨沟涵管', '两段土路连接与涵管核对'],
      ['C、D 田边土路', 'C与D田边新增土路核对'],
      ['G 沟交接涵管', '旱田直沟接G边沟涵管核对'],
      ['G 沟接公路渠', 'G边排水沟接公路渠'],
      ['F 侧排水沟接点', 'F侧排水沟与温室侧沟接点'],
      ['田边排水沟全线', '田边排水沟全线核对'],
      ['排水沟与护坡近景', '田边排水沟护坡剖面核对']
    ]],
    ['入口、围网与绿化', [
      ['入口航拍核对', '右下角航拍核对'],
      ['外路看入口', '外路正对基地入口'],
      ['从入口看院内', '入口向内核对'],
      ['入口围网与公路', '入口围网与公路核对'],
      ['门前水渠与涵管', '门前水渠与涵管核对'],
      ['平顶小房与围网', '平顶小房与围网边界核对'],
      ['变压器与平顶房', '变压器与平顶房核对'],
      ['入口绿化带与排水沟', '入口绿化带与排水沟核对'],
      ['入口草坪与绿篱', '入口草坪与绿篱核对'],
      ['0.5 米草坪', '绿篱右侧 0.5 米草坪核对'],
      ['连续绿篱与间植小树', '连续绿篱与间植小树核对'],
      ['左侧直路与围网', '左侧直路与围网'],
      ['藤蔓围网近景', '藤蔓围网近景']
    ]]
  ];
  function appendButton(parent, label, name) {
    const button = document.createElement('button');
    button.textContent = label;
    button.type = 'button';
    button.dataset.view = name;
    button.addEventListener('click', () => setCamera(cameras.get(name)));
    parent.append(button);
  }
  for (const [label, name] of primary) {
    if (!fieldMode || ['三维总览','俯视布局','试验小区'].includes(name)) appendButton(byId('views'), label, name);
  }
  if(fieldMode) byId('views').addEventListener('click',event=>{if(event.target.closest('button')){selectedZone=null;tell('reset');}});

  for (const [title, entries] of detailGroups) {
    const group = document.createElement('details');
    const titleNode = document.createElement('summary');
    const nav = document.createElement('nav');
    titleNode.textContent = title;
    nav.setAttribute('aria-label', title);
    for (const [label, name] of entries) appendButton(nav, label, name);
    group.append(titleNode, nav);
    byId('extras').append(group);
  }
  function rotate(dx, dy) {
    view.fixed = undefined;
    view.azimuth = (view.azimuth - dx * 0.009) % TAU;
    view.elevation = clamp(view.elevation + dy * 0.009, -1.22, 1.55);
    queueDraw();
  }

  function pan(dx, dy) {
    const { right, up } = cameraAxes(view);
    const metersPerPixel = frustum(view.width, canvas.clientWidth / canvas.clientHeight) / canvas.clientWidth;
    view.target = add(view.target, scale(add(scale(right, -dx), scale(up, dy)), metersPerPixel));
    queueDraw();
  }

  function zoom(factor) {
    view.width = clamp(view.width * factor, 4, 1100);
    queueDraw();
  }

  const pointers = new Map();
  canvas.addEventListener('pointerdown', event => {
    if (roam?.active) return;
    if (event.button < 0 || event.button > 2) return;
    if (!pointers.size) suppressClick = false;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, button: event.button });
    canvas.setPointerCapture(event.pointerId);
    if (pointers.size > 1) suppressClick = true;
  });
  canvas.addEventListener('pointermove', event => {
    if (roam?.active) return;
    const point = pointers.get(event.pointerId);
    if (!point) return;
    const dx = event.clientX - point.x;
    const dy = event.clientY - point.y;
    if (!suppressClick && Math.hypot(event.clientX - point.startX, event.clientY - point.startY) < 4) return;
    suppressClick = true;
    if (pointers.size === 2) {
      const other = [...pointers.values()].find(p => p !== point);
      const before = Math.hypot(point.x - other.x, point.y - other.y);
      const after = Math.hypot(event.clientX - other.x, event.clientY - other.y);
      pan(dx / 2, dy / 2);
      if (before > 4 && after > 4) zoom(before / after);
    } else if (pointers.size === 1) {
      if (point.button !== 0 || event.shiftKey) pan(dx, dy);
      else rotate(dx, dy);
    }
    point.x = event.clientX;
    point.y = event.clientY;
  });

  canvas.addEventListener('pointerup', event => {
    if (roam?.active) return;
    pointers.delete(event.pointerId);
  });
  canvas.addEventListener('lostpointercapture', event => pointers.delete(event.pointerId));
  canvas.addEventListener('pointercancel', event => pointers.delete(event.pointerId));
  canvas.addEventListener('contextmenu', event => event.preventDefault());
  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    if (roam?.active) return;
    zoom(Math.exp(clamp(event.deltaY * (event.deltaMode === 1 ? 14 : 1), -200, 200) * 0.0018));
  }, { passive: false });
  canvas.addEventListener('keydown', event => {
    if (roam?.active) return;
    const action = {
      ArrowLeft: () => rotate(12, 0), ArrowRight: () => rotate(-12, 0),
      ArrowUp: () => rotate(0, 12), ArrowDown: () => rotate(0, -12),
      '+': () => zoom(0.79), '=': () => zoom(0.79), '-': () => zoom(1.26),
      Home: () => {setCamera(defaultView);tell('reset');}
    }[event.key];
    if (action) {
      event.preventDefault();
      action();
    }
  });

  trialZone.addEventListener('change', event => {
    const zone = event.currentTarget.value;
    if(fieldMode){
      if(zone)chooseArea(zone,true);
      else {selectedZone=null;setCamera(defaultView);tell('reset');}
      return;
    }
    if (!zone) {
      setCamera(previousTrialView ?? overview);
      previousTrialView = null;
      return;
    }
    const camera = trialLabels.cameras[zone];
    const currentView = cameras.get(byId('view-name').textContent);
    if (currentView) previousTrialView = currentView;
    setCamera(camera, camera.name, zone);
  });
  fieldLabelToggle.addEventListener('change', queueDraw);
  vinesToggle.disabled = false;
  vinesToggle.addEventListener('change', () => {
    renderer.setVines(vinesToggle.checked);
    if (firstFrameDrawn&&detailWanted) loadVines();
    queueDraw();
  });
  byId('plus').addEventListener('click', () => zoom(0.79));
  byId('minus').addEventListener('click', () => zoom(1.26));
  byId('reset').addEventListener('click', () => {selectedZone=null;setCamera(defaultView);tell('reset');});
  new ResizeObserver(queueDraw).observe(canvas);
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    loading.hidden = false;
    roam?.stop();
    loading.textContent = '图形连接已中断，请刷新页面。';
  });
  const roamButton = byId('start-roam');
  roamButton.disabled = false;
  roamButton.addEventListener('click', async () => {
    if (roam?.active) return;
    if (!renderer.supportsRoam) {
      byId('roam-message').textContent = '机器人漫游需要启用浏览器的 WebGL 图形加速。';
      return;
    }
    roamButton.disabled = true;
    byId('roam-message').textContent = '正在载入机器人…';
    try {
      await ensureHigh();renderer=high;loadVines();if (!roam) {
        const { createRoam } = await import('./robot-roam.js?v=9');
        roam = await createRoam({
          canvas, load, queueDraw,
          requestInterior: () => showInterior(false),
          interiorReady: () => Boolean(interiorRenderer),
          draw: (roamView, robot, inside, nearDoor) => {
            if (!roamView.office && (inside || nearDoor) && insideMesh) {
              if (!walkThroughRenderer) {
                const exteriorBytes = scene.baseVertexCount * 20;
                const joined = new Uint8Array(exteriorBytes + insideMesh.byteLength);
                joined.set(new Uint8Array(geometry, 0, exteriorBytes));
                joined.set(new Uint8Array(insideMesh), exteriorBytes);
                const count = joined.byteLength / 20;
                walkThroughRenderer = createRenderer(joined.buffer, count, count);
              }
              walkThroughRenderer.draw(roamView, 0, false, robot);
            } else {
              renderer.draw(roamView, 0, false, robot);
            }
          },
          onStart: () => {
            pointers.clear();
            loading.hidden = true;
            byId('field-labels').hidden = true;
            byId('trial-labels').hidden = true;
          }
        });
      }
      byId('roam-message').textContent = '';
      roam.start();
    } catch (error) {
      byId('roam-message').textContent = '机器人加载失败，点击重试。';
      console.error(error);
    } finally {
      roamButton.disabled = false;
    }
  });
  setCamera(defaultView);
  loading.hidden = true;
  tell('ready');
}

try {
  const [scene, baseMesh] = await Promise.all([
    load('./scene-culverts.json?v=43', 'json'),
    packed('land')
  ]);
  const landscaped = landscape(baseMesh);
  const added = (landscaped.byteLength - baseMesh.byteLength) / 20;
  scene.baseVertexCount += added;
  scene.vertexCount += added;
  run(scene, landscaped);
} catch (error) {
  loading.textContent = error.message.includes('WebGL') ? error.message : '模型未能加载，请刷新页面重试。';
  console.error(error);
}
