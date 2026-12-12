let lastFrame=0,lastPose='';
const SPAWN = [55.3, -85.8];
const DOOR_Y = -27.21;
const FRONT_DOOR_X = 72.093;
const WALL_X = 55.84;
const WALL_Y = -52.44;
const RADIUS = 0.32;
const SITE_GRADE = .15;
const MAX_ALTITUDE = 200;
const BUILDING = [WALL_X, 88.34, WALL_Y, -3.97];
const TOUR = [
  { point: [55.3, -82], label: '基地主入口' },
  { point: [58.2, -72], label: '办公区正面' },
  { point: [53.1, -61] },
  { point: [51.3, -53.72] },
  { point: [FRONT_DOOR_X, -53.72], label: '温室主入口' },
  { point: [FRONT_DOOR_X, -50.5] },
  { point: [FRONT_DOOR_X, DOOR_Y], label: '温室中央过道' },
  { point: [57.2, DOOR_Y] },
  { point: [51.3, DOOR_Y] },
  { point: [51.3, -7], label: '试验田边' },
];

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const within = (x, y, [xmin, xmax, ymin, ymax]) => x >= xmin && x <= xmax && y >= ymin && y <= ymax;
const inPolygon = (x, y, vertices) => {
  let inside = false;
  for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
    const [ax, ay] = vertices[i];
    const [bx, by] = vertices[j];
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
  }
  return inside;
};

const OFFICE_PAVING = [[47.2,-86.18], [59.69,-88.38], [61.79,-82.36], [60.51,-76.59],
  [62.02,-68.35], [60.4,-58.1], [46.15,-56.1], [46.07,-61.71]];
const MAIN_ROAD = [[49.14,-84.04],[55.14,-84.04],[54.74,-64],[53.72,-55.12],
  [53.72,1.14],[47.72,1.14],[47.72,-55.12],[48.74,-64]];
const OUTDOOR_ROADS = [
  OFFICE_PAVING, MAIN_ROAD,
  [[-86.03,77.56],[-88.33,52.82],[-90.90,25.12],[-93.40,-1.85],[-96.14,-31.29],[-96.54,-35.59],
    [89.3,-105.18],[89.3,-101.55],[-93.78,-32.99],[-93.41,-29],[-90.73,-0.07],[-88.29,26.22],[-85.78,53.22],[-83.54,77.33]],
  [[-2.66,4.60],[22.2,1.98],[50.44,0.07],[68.71,0.11],[87.44,-0.71],
    [87.54,1.44],[68.76,2.26],[50.51,2.22],[22.38,4.13],[-2.43,6.74]],
  [[45.06,4],[47.45,3.83],[49.57,33.83],[47.75,40.22],[46.4,86.47],
    [44,86.4],[45.35,40.15],[47.18,34]],
  [[-3.54,40.21],[87.29,37.57],[87.33,38.87],[-3.50,41.51]]
];
const WIDE_LANES = [
  [50.5, 58, -88.2, -82.0],
  [47.72, WALL_X, -56, 1.14],
  [55.45, 88.09, -55.09, WALL_Y],
  [50, 87.4, 0.08, 1.39]
];
const INDOOR_LANES = [
  [WALL_X - 0.7, 73.53, DOOR_Y - 0.50, DOOR_Y + 0.50],
  [FRONT_DOOR_X - 1.21, FRONT_DOOR_X + 1.21, WALL_Y - 1.0, WALL_Y + 1.0],
  [70.66, 73.53, -52.36, -4.13],
  [56.04, 80.03, -52.36, -42.54],
  [56.04, 88.13, -5.36, -4.13]
];
const INDOOR_BLOCKS = [
  [56.00, 59.11, -52.24, -44.38],
  [64.55, 67.66, -52.24, -44.38],
  [78.39, 79.21, -50.46, -46.98]
];
const EXTERIOR_BLOCKS = [[56.7, 60.3, -86.7, -82.5], [56.25, 86.85, -56.15, -55.15]];
const BAY_CLEARANCE = [[61.7, 89, -84.3, -56.9, 6.2], [56.7, 60.3, -86.7, -82.5, 3.0], [60.3, 89, -98, -87.3, 2.3],
  [78.5, 82, -95.5, -93, 7.2], [55.52, 88.66, -52.76, -3.65, 6.25]];

const indoors = (x, y) => within(x, y, BUILDING);
const floor = (x, y) => officeGround(x,y) ? (within(x,y,[69.72,78.87,-76.36,-64.72]) ? .22 : .40) : within(x,y,[FRONT_DOOR_X-1.21,FRONT_DOOR_X+1.21,-53.03,-52.35])
  ? .243 + .13 * (y + 53.03) / .68
  : indoors(x, y) ? .373 : within(x, y, WIDE_LANES[2]) ? .23 : .15;
const nearDoor = (x, y) => within(x,y,[69.5,74.7,-55,-50]) || within(x,y,[54,57,-29,-25]);
const OFFICE_ROOMS = [
 [64.5,74.5,-57.60,-63.08,'N'],[74.5,78.94,-57.60,-63.08,'N'],
 [80.44,85.64,-63.08,-67.4,'E'],[80.44,85.64,-67.4,-72.1,'E'],
 [80.44,85.64,-72.1,-82.09,'E'],
 [75.8,80.44,-78,-82.09,'S'],[71.2,75.8,-78,-82.09,'S'],[64.5,71.2,-78,-82.09,'S']
];
function officeRoomGround(x,y) {
  return OFFICE_ROOMS.some(([left,right,back,front,side]) => {
    if (side==='E') {
      const middle=(back+front)/2;
      return within(x,y,[left+.22,right-.18,front+.18,back-.18])
        || within(x,y,[left-.50,left+.50,middle-.55,middle+.55]);
    }
    const middle=(left+right)/2;
    const low=Math.min(front,back), high=Math.max(front,back);
    const door=side==='N'?front:back;
    return within(x,y,[left+.18,right-.18,low+.22,high-.18])
      || within(x,y,[middle-.55,middle+.55,door-.5,door+.5]);
  });
}
const officeGround = (x,y) => within(x,y,[68.15,80.44,-78,-63.08])
  || within(x,y,[60,69.72,-74.1,-69.6])
  || within(x,y,[79.13,80.64,-64.72,-60.25])
  || within(x,y,[79.34,80.44,-60.70,-59.98])
  || within(x,y,[79.13,85.44,-60.24,-57.80])
  || within(x,y,[81.18,85.44,-62.88,-59.98])
  || officeRoomGround(x,y);
const groundPoint = (x, y) => officeGround(x,y) || INDOOR_LANES.some(area => within(x, y, area))
  || (!indoors(x, y) && (WIDE_LANES.some(area => within(x, y, area)) || OUTDOOR_ROADS.some(road => inPolygon(x,y,road))));
const clearGround = (x, y) => groundPoint(x, y)
  && !INDOOR_BLOCKS.some(area => within(x, y, area))
  && !EXTERIOR_BLOCKS.some(area => within(x, y, area));
export function walkable(x, y) {
  return clearGround(x, y) && clearGround(x - RADIUS, y) && clearGround(x + RADIUS, y)
    && clearGround(x, y - RADIUS) && clearGround(x, y + RADIUS);
}

function flightFloor(x, y) {
  return Math.max(floor(x,y) + (walkable(x,y) ? 0 : 1.9),
    ...BAY_CLEARANCE.filter(area => within(x, y, area)).map(area => area[4]));
}

const elapsedDistance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const angleBetween = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

function multiply(a, b) {
  const result = new Float32Array(16);
  for (let col = 0; col < 16; col += 4) {
    for (let row = 0; row < 4; row++) {
      result[col+row] = a[row]*b[col] + a[row+4]*b[col+1] + a[row+8]*b[col+2] + a[row+12]*b[col+3];
    }
  }
  return result;
}

function hinge([x, y, z], angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [1,0,0,0, 0,c,s,0, 0,-s,c,0, 0,y-c*y+s*z,z-s*y-c*z,1];
}

function pose(groups, geometry, x, y, z, heading, stride, vigor, flying, spread, pace, lift, time) {
  const swing = Math.sin(stride) * vigor;
  const angles = flying
    ? {armL: .43, armR: .43, elbowL: -.22, elbowR: -.22, legL: .38, legR: .38, shinL: .55, shinR: .55}
    : {armL: -0.62*swing, armR: 0.62*swing, elbowL: 0.20*vigor, elbowR: 0.20*vigor,
      legL: swing, legR: -swing, shinL: -0.67*Math.max(-swing,0), shinR: -0.67*Math.max(swing,0)};
  const s = 0.79;
  const a = heading + Math.PI / 2;
  const c = s * Math.cos(a);
  const n = s * Math.sin(a);
  const bob = flying ? 0.045*Math.sin(time*0.005) : 0.042*vigor*Math.abs(Math.sin(stride));
  const body = new Float32Array([c,n,0,0, -n,c,0,0, 0,0,s,0, x,y,z+bob,1]);
  const seconds = time / 1000;
  const glide = pace > .55 && lift === 0 ? clamp((1 - Math.cos(seconds * 2.4)) * 1.2 - .68, 0, .92) : 0;
  const pitch = spread * (.08 + .56 * pace - .10 * lift);
  const matrices = new Map([['root', flying ? multiply(body, hinge([0,0,1.03], pitch)) : body]]);
  const parts = [];
  for (const {name, parent, pivot, start, count} of groups) {
    if (name.startsWith('wing')) {
      if (!flying) continue;
      const side = name === 'wingL' ? -1 : 1;
      const [px,py,pz] = pivot;
      const wave = Math.sin(seconds * 12.8);
      const stroke = side * spread * (.12 + (1 - glide) * (.62 * wave + .10 * Math.sin(seconds * 25.6)));
      const c = Math.cos(stroke), n = Math.sin(stroke);
      const flap = [c,0,-n,0, 0,1,0,0, n,0,c,0, px-c*px-n*pz,0,pz+n*px-c*pz,1];
      const foldAngle = side * (1-spread) * 1.38;
      const cf = Math.cos(foldAngle), sf = Math.sin(foldAngle);
      const fold = [cf,sf,0,0, -sf,cf,0,0, 0,0,1,0, px-cf*px+sf*py,py-sf*px-cf*py,0,1];
      matrices.set(name, multiply(matrices.get(parent), multiply(flap,fold)));
    } else if (parent) {
      matrices.set(name, multiply(matrices.get(parent), hinge(pivot, angles[name])));
    }
    parts.push({ start, count, matrix: matrices.get(name) });
  }
  return { parts, geometry };
}

function camera(canvas, x, y, z, yaw, inside, flying, firstPerson, pace) {
  const azimuth = yaw + Math.PI;
  if (firstPerson) {
    const highView = clamp((z - 10) / 160, 0, 1);
    const elevation = flying ? .20 + .14 * pace + .94 * highView : .055;
    return { azimuth, elevation, position: [x, y, z + 1.23 - (flying ? .12 * pace : 0)], width: 5 };
  }
  const aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
  let distance = inside ? 3.25 : 4.2;
  if (flying) distance = 6.5 + Math.min(8, Math.max(0, z - 5) * 0.13);
  if (aspect < 0.8) distance *= 1.14;
  const backX = Math.cos(azimuth), backY = Math.sin(azimuth);
  if (!flying) {
    for (let d = 0.70; d < distance; d += 0.38) {
      const cx = x + backX*d, cy = y + backY*d;
      if (indoors(cx, cy) !== inside || (inside && !clearGround(cx, cy))) {
        distance = Math.max(1.04, d - 0.3);
        break;
      }
    }
  }
  const targetHeight = z + 0.92;
  const elevation = .25 + (flying ? Math.min(.94, z / 160) : 0);
  const vertical = Math.sin(elevation) * distance;
  const horizontal = Math.cos(elevation) * distance;
  return { azimuth, elevation, position: [x+backX*horizontal, y+backY*horizontal, targetHeight+vertical], width: 5 };
}

export async function createRoam({canvas, load, draw, queueDraw, onStart, interiorReady, requestInterior}) {
  const [groups, geometry] = await Promise.all([
    load('./robot-v4.json?v=2', 'json'), load('./robot-v4.bin?v=2', 'arrayBuffer')
  ]);
  if (groups.at(-1).start + groups.at(-1).count !== geometry.byteLength / 20) throw new Error('机器人模型数据不完整。');
  const element = id => document.getElementById(id);
  const overlay = element('roam-overlay');
  const viewport = canvas.closest('.viewport');
  const status = element('roam-status');
  const tourButton = element('roam-tour');
  const cameraButton = element('roam-camera');
  const stick = element('roam-stick');
  const keys = new Set();
  const touchLift = new Set();
  const browseLabel = canvas.getAttribute('aria-label');
  const inputs = new Set(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright','q','e']);
  let firstPerson = false;
  let active = false, loop = 0, previous = 0, stickPointer = null;
  let x, y, z, yaw, stride, vigor, flying, spread, airPace, tourIndex, waitUntil, notice, noticeUntil;
  let stickX = 0, stickY = 0;

  function setPerspective(useRobotEyes) {
    firstPerson = useRobotEyes;
    cameraButton.textContent = firstPerson ? '跟随视角' : '第一人称';
    cameraButton.setAttribute('aria-label', firstPerson ? '切换到跟随视角' : '切换到机器人第一人称视角');
    const mode = firstPerson ? '机器人第一人称视角' : '机器人跟随视角';
    canvas.setAttribute('aria-label', mode + '。上下方向键前后移动，左右方向键转身，E 升高，Q 降低，Esc 退出。');
  }

  function setTour(index) {
    tourIndex = index;
    waitUntil = 0;
    tourButton.setAttribute('aria-pressed', String(index >= 0));
    tourButton.textContent = index >= 0 ? '停止巡游' : '自动巡游';
  }

  function say(text, time) {
    notice = text;
    noticeUntil = time + 2200;
  }

  function spawn() {
    [x,y] = SPAWN;
    z = floor(x,y);
    yaw = 1.27;
    stride = vigor = spread = airPace = 0;
    flying = false;
    notice = '';
    noticeUntil = 0;
    setTour(-1);
  }

  function updateStatus(time) {
    const message = time < noticeUntil ? notice : flying
      ? '飞行中 · 离地 ' + Math.max(0, Math.round(z - SITE_GRADE)) + ' 米'
      : indoors(x,y) ? '步行 · 智能温室内部' : officeGround(x,y) ? '步行 · 办公区院内' : '步行 · 基地园区';
    if (status.textContent !== message) status.textContent = message;
  }

  function step(dx, dy, time) {
    const nx = x + dx, ny = y + dy;
    if (flying) {
      if (within(nx, ny, [-96, 90, -105, 89]) && z >= flightFloor(nx,ny) - 0.02) [x,y] = [nx,ny];
      return;
    }
    if (indoors(nx,ny) && !interiorReady()) {
      requestInterior();
      say('正在加载温室内部…', time);
      return;
    }
    if (walkable(nx,ny)) [x,y] = [nx,ny];
    else if (walkable(nx,y)) x = nx;
    else if (walkable(x,ny)) y = ny;
    else if (nearDoor(x,y) && time >= noticeUntil) say('请沿铺砖走到打开的门洞中央', time);
    z = floor(x,y);
  }

  function fly(lift, time, dt) {
    if (lift > 0 && !flying) {
      if (indoors(x,y)) { say('请走出温室后再起飞', time); return; }
      if (flightFloor(x,y) - z > 0.04) return;
      flying = true;
    }
    if (!flying || !lift) return;
    const minHeight = flightFloor(x,y);
    z = clamp(z + lift * 5.6 * dt, minHeight, SITE_GRADE + MAX_ALTITUDE);
    if (lift > 0 && z >= SITE_GRADE + MAX_ALTITUDE) say('已达飞行上限 · 离地 200 米', time);
    if (lift < 0 && z <= floor(x,y) + 0.005 && walkable(x,y) && !indoors(x,y)) flying = false;
    else if (lift < 0 && z <= minHeight + 0.01) say('移到道路上方后可降落', time);
  }

  function followTour(time, dt) {
    if (tourIndex < 0 || time < waitUntil) return [0,0];
    const stop = TOUR[tourIndex];
    const withinStop = elapsedDistance([x,y], stop.point) < 0.12;
    if (withinStop) {
      if (stop.label) say(stop.label, time);
      if (tourIndex + 1 === TOUR.length) {
        setTour(-1);
        say('巡游结束 · 试验田边', time);
      } else {
        tourIndex++;
        waitUntil = stop.label ? time + 1000 : 0;
      }
      return [0,0];
    }
    const dx = stop.point[0] - x, dy = stop.point[1] - y;
    yaw += angleBetween(Math.atan2(dy, dx), yaw) * Math.min(1, dt * 2.8);
    const ratio = Math.min(1, 3.85 * dt / Math.hypot(dx,dy));
    return [dx*ratio, dy*ratio];
  }

  function frame(time) {
    if (!active) return;
    loop = requestAnimationFrame(frame);
    if (document.hidden) { previous = 0; return; }
    if (previous && time - previous < 30) return;
    const dt = previous ? Math.min(0.11, (time - previous) / 1000) : 0;
    previous = time;
    const forward = clamp(Number(keys.has('w') || keys.has('arrowup'))
      - Number(keys.has('s') || keys.has('arrowdown')) + stickY, -1, 1);
    const turn = clamp(Number(keys.has('d') || keys.has('arrowright'))
      - Number(keys.has('a') || keys.has('arrowleft')) + stickX, -1, 1);
    const lift = Number(keys.has('e') || touchLift.has(1)) - Number(keys.has('q') || touchLift.has(-1));
    const manualMovement = Math.abs(forward) > .08 || Math.abs(turn) > .08;
    if ((manualMovement || lift) && tourIndex >= 0) {
      setTour(-1);
      noticeUntil = 0;
    }
    fly(lift, time, dt);
    if (Math.abs(turn) > .08) yaw -= turn * 1.9 * dt;
    const distance = forward * (flying ? 9.2 : 2.65) * dt;
    const motion = Math.abs(forward) > .08
      ? [Math.cos(yaw) * distance, Math.sin(yaw) * distance]
      : followTour(time, dt);
    const old = [x,y];
    if (motion[0] || motion[1]) step(...motion, time);
    const moved = elapsedDistance(old,[x,y]);
    vigor += ((moved > 0.004 ? 0.56 : 0) - vigor) * Math.min(1, dt*12);
    stride += moved * 5.7;
    updateStatus(time);
    const inside = !flying && indoors(x,y);
    const airborne = flying && z > floor(x,y) + .07;
    spread = airborne ? spread + (1-spread) * Math.min(1,dt*5) : 0;
    const pace = airborne && dt ? clamp(moved / (9.2 * dt), 0, 1) : 0;
    airPace += (pace-airPace) * Math.min(1,dt*4);
    const robot = firstPerson ? undefined
      : pose(groups,geometry,x,y,z,yaw,stride,vigor,airborne,spread,airPace,lift,time);
    const view = camera(canvas,x,y,z,yaw,inside,flying,firstPerson,airPace);
    view.office = !flying && officeGround(x,y);
    const key=[x,y,z,yaw,firstPerson,inside,airborne,canvas.clientWidth,canvas.clientHeight,interiorReady()].join('|');
    if(key!==lastPose||time-lastFrame>300||vigor>.008||airborne){draw(view, robot, inside, nearDoor(x,y));lastFrame=time;lastPose=key}
  }

  function clearInput() {
    keys.clear();
    touchLift.clear();
    stickPointer = null;
    stickX = stickY = 0;
    stick.firstElementChild.style.transform = '';
  }

  const session = {
    get active() { return active; },
    start() {
      if (active) return;
      active = true;
      spawn();
      clearInput();
      onStart();
      viewport.classList.add('roaming');
      overlay.hidden = false;
      setPerspective(false);
      canvas.scrollIntoView({ block: 'nearest' });
      canvas.focus({ preventScroll: true });
      requestInterior();
      loop = requestAnimationFrame(frame);
    },
    stop() {
      if (!active) return;
      active = false;
      cancelAnimationFrame(loop);
      previous = 0;
      clearInput();
      viewport.classList.remove('roaming');
      canvas.setAttribute('aria-label', browseLabel);
      overlay.hidden = true;
      queueDraw();
    }
  };

  element('roam-exit').addEventListener('click', () => {
    session.stop();
    element('start-roam').focus();
  });
  cameraButton.addEventListener('click', () => { setPerspective(!firstPerson); canvas.focus(); });
  element('roam-home').addEventListener('click', () => { spawn(); clearInput(); canvas.focus(); });
  tourButton.addEventListener('click', () => {
    if (tourIndex >= 0) setTour(-1);
    else {
      spawn();
      clearInput();
      if (!interiorReady()) requestInterior();
      setTour(0);
    }
    canvas.focus();
  });
  window.addEventListener('keydown', event => {
    if (!active || event.metaKey || event.ctrlKey || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === 'escape') { session.stop(); element('start-roam').focus(); }
    if (!inputs.has(key)) return;
    event.preventDefault();
    keys.add(key);
    if (!event.repeat && !interiorReady()) requestInterior();
  });
  window.addEventListener('keyup', event => keys.delete(event.key.toLowerCase()));
  window.addEventListener('blur', clearInput);
  document.addEventListener('visibilitychange', () => { if (document.hidden) clearInput(); });

  function steer(event) {
    const rect = stick.getBoundingClientRect();
    const dx = event.clientX - rect.left - rect.width / 2;
    const dy = event.clientY - rect.top - rect.height / 2;
    const divisor = Math.max(33, Math.hypot(dx,dy));
    stickX = dx / divisor;
    stickY = -dy / divisor;
    stick.firstElementChild.style.transform = 'translate(' + stickX*30 + 'px,' + -stickY*30 + 'px)';
  }
  stick.addEventListener('pointerdown', event => {
    if (stickPointer !== null) return;
    stickPointer = event.pointerId;
    stick.setPointerCapture(event.pointerId);
    steer(event);
    if (!interiorReady()) requestInterior();
  });
  stick.addEventListener('pointermove', event => { if (stickPointer === event.pointerId) steer(event); });
  stick.addEventListener('lostpointercapture', event => {
    if (stickPointer !== event.pointerId) return;
    stickPointer = null;
    stickX = stickY = 0;
    stick.firstElementChild.style.transform = '';
  });
  for (const [id, direction] of [['roam-up',1], ['roam-down',-1]]) {
    const button = element(id);
    button.addEventListener('pointerdown', event => {
      button.setPointerCapture(event.pointerId);
      touchLift.add(direction);
    });
    button.addEventListener('lostpointercapture', () => touchLift.delete(direction));
  }
  return session;
}
