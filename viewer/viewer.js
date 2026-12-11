import { createSoftwareRenderer } from './software.js?v=2';
import { createFieldLabels } from './field-labels.js?v=14';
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

const exteriorFallbackParts = {"scene-culverts.bin":["scene-culverts.bin.part0","scene-culverts.bin.part1","scene-culverts.bin.part2","scene-culverts.bin.part3","scene-culverts.bin.part4"],"scene-culverts-vines.bin":["scene-culverts-vines.bin.part0","scene-culverts-vines.bin.part1"]};
async function loadExteriorMesh(name, version) {
  if (typeof DecompressionStream === 'function') return load('./' + name + '.gz?v=' + version,'gzip');
  const blocks = await Promise.all(exteriorFallbackParts[name].map(part=>load('./'+part+'?v='+version,'arrayBuffer')));
  const total = new Uint8Array(blocks.reduce((size,block)=>size+block.byteLength,0));
  let offset=0;
  for(const block of blocks){total.set(new Uint8Array(block),offset);offset+=block.byteLength;}
  return total.buffer;
}

function shader(gl, type, source) {
  const result = gl.createShader(type);
  gl.shaderSource(result, source);
  gl.compileShader(result);
  if (!gl.getShaderParameter(result, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(result));
  return result;
}

function createRenderer(geometry, count, baseCount) {
  const gl = canvas.getContext('webgl', { antialias: true, alpha: true });
  if (!gl) return createSoftwareRenderer(canvas, geometry, count, baseCount, cameraAxes, frustum);
  const program = gl.createProgram();
  gl.attachShader(program, shader(gl, gl.VERTEX_SHADER, [
    'attribute vec3 position, normal, color;',
    'attribute float plot;',
    'uniform vec3 center, right, up, eye;',
    'uniform vec2 halfSize;',
    'uniform mat4 model;',
    'uniform float perspective;',
    'varying vec3 surface, facing;',
    'varying float plotID;',
    'void main() {',
    '  vec3 p = (model * vec4(position,1.0)).xyz - center;',
    '  vec2 screen = vec2(dot(p,right), dot(p,up))/halfSize;',
    '  float depth = -dot(p,eye);',
    '  gl_Position = perspective > 0.5 ? vec4(screen, 1.0004*depth-0.23, depth) : vec4(screen, depth/850.0, 1.0);',
    '  surface = color; facing = (model * vec4(normal,0.0)).xyz; plotID = plot;',
    '}'
  ].join('\n')));
  gl.attachShader(program, shader(gl, gl.FRAGMENT_SHADER, [
    'precision mediump float;',
    'varying vec3 surface, facing;',
    'varying float plotID;',
    'uniform float selecting, highlighted;',
    'void main() {',
    '  if(selecting > 0.5) { gl_FragColor = vec4(plotID/255.0, 0.0, 0.0, 1.0); return; }',
    '  vec3 n = normalize(facing);',
    '  float sun = max(0.0, dot(n, normalize(vec3(-0.42,-0.65,0.85))));',
    '  float lit = 0.44 + 0.56 * sun + 0.09 * max(n.z, 0.0);',
    '  vec3 rgb = pow(max(surface * lit, vec3(0.0)), vec3(0.49));',
    '  if(highlighted > 0.5 && abs(plotID-highlighted) < 0.4) { rgb = mix(rgb, vec3(0.82,0.96,0.55), 0.69); }',
    '  gl_FragColor = vec4(rgb, 1.0);',
    '}'
  ].join('\n')));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, geometry, gl.STATIC_DRAW);
  const fields = [
    ['position', 3, gl.FLOAT, false, 0], ['normal', 3, gl.BYTE, true, 12],
    ['color', 3, gl.UNSIGNED_BYTE, true, 16], ['plot', 1, gl.UNSIGNED_BYTE, false, 19]
  ];
  const attributes = fields.map(([name, ...format]) => [gl.getAttribLocation(program, name), ...format]);
  const uniforms = Object.fromEntries(['center', 'right', 'up', 'eye', 'halfSize', 'selecting', 'highlighted', 'model', 'perspective'].map(name => [name, gl.getUniformLocation(program, name)]));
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
    bindVertices(buffer);
    const density = Math.min(window.devicePixelRatio || 1, view.position ? 1.15 : 1.6);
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
  if (view.fixed) {
    const eye = unit(view.fixed.eye);
    const right = unit(cross(view.fixed.up, eye));
    return { eye, right, up: cross(eye, right) };
  }
  const { azimuth, elevation } = view;
  const eye = [Math.cos(azimuth) * Math.cos(elevation), Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation)];
  const right = [-Math.sin(azimuth), Math.cos(azimuth), 0];
  return { eye, right, up: cross(eye, right) };
}

function frustum(width, aspect) {
  return width * Math.max(1, aspect / (1500 / 1100));
}

function run(scene, geometry) {
  const baseCount = scene.baseVertexCount;
  if (geometry.byteLength !== baseCount * 20) throw new Error('基础模型数据不完整。');
  let renderer = createRenderer(geometry, baseCount, baseCount);
  const cameras = new Map(scene.cameras.map(camera => [camera.name, camera]));
  for (const camera of cameras.values()) if (camera.office && !camera.name.startsWith('办公房间｜')) camera.width = 39;
  const overview = cameras.get('三维总览');
  const entryView = {
    name: '入口视角',
    eye: unit([-0.80, -0.48, 0.29]),
    up: [0, 0, 1],
    target: [64, -71.7, -0.5],
    width: 20.5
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
      const currentRenderer = view.office && byId("office-cutaway").checked ? officeRenderer : view.interior ? interiorRenderer : renderer;
      if (!currentRenderer) return;
      currentRenderer.draw(view, 0);
      if (!firstFrameDrawn) {
        firstFrameDrawn = true;
        performance.mark('ziling-overview-rendered');
        requestAnimationFrame(loadVines);
      }
      const axes = cameraAxes(view);
      const worldWidth = frustum(view.width, canvas.clientWidth / canvas.clientHeight);
      drawFieldLabels({ view, axes, worldWidth, shown: fieldLabelToggle.checked && !trialZone.value, showNames: nameToggle.checked, selected:selectedZone });
      trialLabels.draw({ view, axes, worldWidth, zone: trialZone.value });
    });
  };

  function loadVines() {
    if (!vinesToggle.checked || vinesReady || vinesRequest) return;
    const count = scene.vertexCount - baseCount;
    if (!count) return;
    vinesLabel.textContent = '显示围网藤蔓（加载中）';
    vinesRequest = loadExteriorMesh('scene-culverts-vines.bin', 43)
      .then(mesh => {
        if (mesh.byteLength !== count * 20) throw new Error('藤蔓模型数据不完整。');
        if (renderer.addVines) {
          renderer.addVines(mesh);
        } else {
          const combined = new Uint8Array(geometry.byteLength + mesh.byteLength);
          combined.set(new Uint8Array(geometry));
          combined.set(new Uint8Array(mesh), geometry.byteLength);
          renderer = createRenderer(combined.buffer, scene.vertexCount, baseCount);
        }
        vinesReady = true;
        renderer.setVines(vinesToggle.checked);
        vinesLabel.textContent = '显示围网藤蔓';
        performance.mark('ziling-vines-ready');
        queueDraw();
      })
      .catch(error => {
        vinesToggle.checked = false;
        renderer.setVines(false);
        vinesLabel.textContent = '显示围网藤蔓（勾选重试）';
        console.error(error);
      })
      .finally(() => { vinesRequest = undefined; });
  }

  function showInterior(showLoading = true) {
    if (interiorRenderer) return Promise.resolve();
    if (showLoading) {
      loading.textContent = '正在加载温室内部模型…';
      loading.hidden = false;
    }
    if (interiorRequest) return interiorRequest;
    interiorRequest = load('./scene-greenhouse-interior.bin.gz?v=26', 'gzip')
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
    view.fixed = camera;
    view.interior = Boolean(camera.interior);
    view.office = Boolean(camera.office);
    if (view.office) byId('office-cutaway').checked = false;
    byId('office-note').hidden = !view.office;
    if (view.office && !officeRenderer && !officeRequest) {
      loading.hidden = false;
      loading.textContent = '正在加载办公区布局…';
      officeRequest = Promise.all([load('./office-layout.json?v=42','json'),load('./office-layout.bin.gz?v=42','gzip')])
        .then(([metadata,mesh]) => {
          if (mesh.byteLength !== metadata.vertexCount*20) throw new Error('办公区模型数据不完整');
          officeRenderer = createRenderer(mesh,metadata.vertexCount,metadata.vertexCount);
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
    if (firstFrameDrawn) loadVines();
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
      if (!roam) {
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
    loadExteriorMesh('scene-culverts.bin', 43)
  ]);
  run(scene, baseMesh);
} catch (error) {
  loading.textContent = error.message.includes('WebGL') ? error.message : '模型未能加载，请刷新页面重试。';
  console.error(error);
}
