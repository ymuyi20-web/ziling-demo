/** Depth-buffered rendering for browsers with WebGL disabled. */
export function createSoftwareRenderer(canvas, geometry, count, baseCount, cameraAxes, frustum) {
  const context = canvas.getContext('2d', {alpha: true});
  if (!context) throw new Error('Canvas unavailable');
  const positions = new Float32Array(geometry);
  const attributes = new Uint8Array(geometry);
  const normals = new Int8Array(geometry);
  const colors = new Uint32Array(count / 3);
  const highlight = new Uint32Array(count / 3);
  const gamma = Array.from({length: 512}, (_, value) => Math.round(255 * (value / 511) ** 0.49));
  const pack = (r, g, b) => (255 << 24) | (b << 16) | (g << 8) | r;
  for (let i = 0, face = 0; i < attributes.length; i += 60, face++) {
    if (attributes[i + 15] === 18) {
      colors[face] = pack(attributes[i + 16], attributes[i + 17], attributes[i + 18]);
      continue;
    }
    const nx = normals[i + 12] / 127;
    const ny = normals[i + 13] / 127;
    const nz = normals[i + 14] / 127;
    const sun = Math.max(0, -0.36 * nx - 0.56 * ny + 0.74 * nz);
    const light = (0.44 + 0.56 * sun + 0.09 * Math.max(nz, 0)) * 511 / 255;
    const r = gamma[Math.min(511, Math.round(attributes[i + 16] * light))];
    const g = gamma[Math.min(511, Math.round(attributes[i + 17] * light))];
    const b = gamma[Math.min(511, Math.round(attributes[i + 18] * light))];
    colors[face] = pack(r, g, b);
    highlight[face] = pack(Math.round(r * .31 + 144), Math.round(g * .31 + 169), Math.round(b * .31 + 97));
  }

  let image, pixels, depth, picking, lastView;
  let visibleCount = count;
  const projected = new Float32Array(count * 3);

  const shade=new Uint32Array(9);
  function draw(view, selected, pick = false, robot) {
    const pal=window.zPalette?.();
    if(pal){for(let i=0;i<9;i++){
      const t=pal[4*i+3];shade[i]=pack(...[.27,.15,.08].map((d,j)=>Math.floor(Math.sqrt(d*(1-t)+pal[4*i+j]*t)*245)))
    }}
    const density = view.position
      ? Math.min(0.86, 720 / canvas.clientWidth, 500 / canvas.clientHeight)
      : Math.min(1, 1020 / canvas.clientWidth, 800 / canvas.clientHeight);
    const width = Math.max(1, Math.round(canvas.clientWidth * density));
    const height = Math.max(1, Math.round(canvas.clientHeight * density));
    if (!image || canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      image = context.createImageData(width, height);
      pixels = new Uint32Array(image.data.buffer);
      depth = new Float32Array(width * height);
      picking = new Uint8Array(width * height);
    }
    pixels.fill(0);
    depth.fill(-Infinity);
    picking.fill(0);

    const {right, up, eye, convergence} = cameraAxes(view);
    if (view.position || convergence) {
      const origin = view.position || view.target.map((v,i)=>v+eye[i]/convergence);
      const focal = view.position ? height/1.16 : width/(frustum(view.width,width/height)*convergence);
      drawPerspective(origin, right, up, eye, width, height, robot, focal);
      context.putImageData(image, 0, 0);
      lastView = undefined;
      return;
    }
    const factor = width / frustum(view.width, width / height);
    const [rx, ry, rz] = right.map(v => v * factor);
    const [ux, uy, uz] = up.map(v => v * -factor);
    const [ex, ey, ez] = eye;
    const [cx, cy, cz] = view.target;
    const xOffset = width / 2 - cx * rx - cy * ry - cz * rz;
    const yOffset = height / 2 - cx * ux - cy * uy - cz * uz;
    for (let i = 0, j = 0; i < visibleCount * 5; i += 5, j += 3) {
      const x = positions[i], y = positions[i + 1], z = positions[i + 2];
      projected[j] = rx * x + ry * y + rz * z + xOffset;
      projected[j + 1] = ux * x + uy * y + uz * z + yOffset;
      projected[j + 2] = ex * x + ey * y + ez * z;
    }

    for (let i = 0, face = 0; i < visibleCount * 3; i += 9, face++) {
      const plot = attributes[face * 60 + 19];
      rasterize(width, height, plot, plot && plot === selected ? highlight[face] : shade[attributes[face*60+15]-1]||colors[face],
        projected[i], projected[i+1], projected[i+2], projected[i+3], projected[i+4],
        projected[i+5], projected[i+6], projected[i+7], projected[i+8]);
    }

    context.putImageData(image, 0, 0);
    lastView = [view.target, view.width, view.fixed, view.azimuth, view.elevation];
  }

  function rasterize(width, height, plot, color, ax, ay, az, bx, by, bz, cx, cy, cz) {
    const area = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(area) < 0.008) return;
    const minX = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - .5));
    const maxX = Math.min(width - 1, Math.floor(Math.max(ax, bx, cx) - .5));
    const minY = Math.max(0, Math.ceil(Math.min(ay, by, cy) - .5));
    const maxY = Math.min(height - 1, Math.floor(Math.max(ay, by, cy) - .5));
    if (minX > maxX || minY > maxY) return;
    const stepAX = (by - cy) / area;
    const stepAY = (cx - bx) / area;
    const stepBX = (cy - ay) / area;
    const stepBY = (ax - cx) / area;
    for (let y = minY; y <= maxY; y++) {
      let a = stepAX * (minX + .5 - cx) + stepAY * (y + .5 - cy);
      let b = stepBX * (minX + .5 - cx) + stepBY * (y + .5 - cy);
      let pixel = y * width + minX;
      for (let x = minX; x <= maxX; x++, a += stepAX, b += stepBX, pixel++) {
        const c = 1 - a - b;
        if (a < -0.0001 || b < -0.0001 || c < -0.0001) continue;
        const z = a * az + b * bz + c * cz;
        if (z <= depth[pixel]) continue;
        depth[pixel] = z;
        picking[pixel] = plot;
        pixels[pixel] = color;
      }
    }
  }

  let cachedRobot;
  let chunks;
  function buildChunks() {
    const result = [];
    const chunkSize = 360;
    for (let start = 0; start < count; start += chunkSize) {
      const end = Math.min(start + chunkSize, count);
      const lows = [Infinity, Infinity, Infinity], highs = [-Infinity, -Infinity, -Infinity];
      for (let i = start*5; i < end*5; i += 5) {
        for (let axis = 0; axis < 3; axis++) {
          lows[axis] = Math.min(lows[axis], positions[i+axis]);
          highs[axis] = Math.max(highs[axis], positions[i+axis]);
        }
      }
      const middle = lows.map((low, axis) => (low + highs[axis])/2);
      const half = highs.map((high, axis) => (high-lows[axis])/2);
      result.push({start, end, middle, half});
    }
    return result;
  }
  function drawPerspective(origin, right, up, eye, width, height, robot, focal) {
    const [ox, oy, oz] = origin;
    const [rx, ry, rz] = right, [ux, uy, uz] = up, [ex, ey, ez] = eye;
    const centerX = width / 2, centerY = height / 2;

    const near = 0.115;
    function projectVertices(source, from, to, target, matrix) {
      for (let i = from * 5, j = from * 3; i < to * 5; i += 5, j += 3) {
        let x = source[i], y = source[i+1], z = source[i+2];
        if (matrix) {
          const wx = matrix[0]*x + matrix[4]*y + matrix[8]*z + matrix[12];
          const wy = matrix[1]*x + matrix[5]*y + matrix[9]*z + matrix[13];
          z = matrix[2]*x + matrix[6]*y + matrix[10]*z + matrix[14];
          x = wx;
          y = wy;
        }
        x -= ox; y -= oy; z -= oz;
        target[j] = (rx*x + ry*y + rz*z) * focal;
        target[j+1] = -(ux*x + uy*y + uz*z) * focal;
        target[j+2] = -(ex*x + ey*y + ez*z);
      }
    }
    function clipped(points, i, color) {
      const polygon = [];
      for (let n = 0; n < 3; n++) {
        const a = i + n * 3, b = i + ((n + 1) % 3) * 3;
        const az = points[a+2], bz = points[b+2];
        if (az >= near) polygon.push([points[a], points[a+1], az]);
        if ((az >= near) !== (bz >= near)) {
          const t = (near-az)/(bz-az);
          polygon.push([points[a]+(points[b]-points[a])*t, points[a+1]+(points[b+1]-points[a+1])*t, near]);
        }
      }
      for (let n = 1; n + 1 < polygon.length; n++) {
        const [ax,ay,az] = polygon[0], [bx,by,bz] = polygon[n], [cx,cy,cz] = polygon[n+1];
        rasterize(width,height,0,color, centerX+ax/az,centerY+ay/az,1/az,
          centerX+bx/bz,centerY+by/bz,1/bz, centerX+cx/cz,centerY+cy/cz,1/cz);
      }
    }
    function drawFaces(points, from, to, colorAt) {
      for (let i = from * 3, face = from / 3; i < to * 3; i += 9, face++) {
        const az = points[i+2], bz = points[i+5], cz = points[i+8];
        if (az < near && bz < near && cz < near) continue;
        const ax = points[i], ay = points[i+1], bx = points[i+3];
        const by = points[i+4], cx = points[i+6], cy = points[i+7];
        if (az < near || bz < near || cz < near) {
          clipped(points, i, colorAt(face));
          continue;
        }
        if ((ax < -centerX*az && bx < -centerX*bz && cx < -centerX*cz)
          || (ax > centerX*az && bx > centerX*bz && cx > centerX*cz)
          || (ay < -centerY*az && by < -centerY*bz && cy < -centerY*cz)
          || (ay > centerY*az && by > centerY*bz && cy > centerY*cz)) continue;
        rasterize(width,height,0,colorAt(face), centerX+ax/az,centerY+ay/az,1/az,
          centerX+bx/bz,centerY+by/bz,1/bz, centerX+cx/cz,centerY+cy/cz,1/cz);
      }
    }
    chunks ??= buildChunks();
    // Reject groups of triangles wholly outside a perspective frustum plane.
    const tanX = centerX/focal, tanY = centerY/focal;
    const planes = [[-ex,-ey,-ez],
      [-ex*tanX+rx,-ey*tanX+ry,-ez*tanX+rz], [-ex*tanX-rx,-ey*tanX-ry,-ez*tanX-rz],
      [-ex*tanY+ux,-ey*tanY+uy,-ez*tanY+uz], [-ex*tanY-ux,-ey*tanY-uy,-ez*tanY-uz]];
    for (const {start,end,middle,half} of chunks) {
      if (start >= visibleCount) break;
      const x = middle[0]-ox, y = middle[1]-oy, z = middle[2]-oz;
      let outside = false;
      for (const [a,b,c] of planes) {
        if (a*x + b*y + c*z + Math.abs(a)*half[0] + Math.abs(b)*half[1] + Math.abs(c)*half[2] < -0.001) {
          outside = true;
          break;
        }
      }
      if (outside) continue;
      const last = Math.min(end, visibleCount);
      projectVertices(positions, start, last, projected);
      drawFaces(projected, start, last, face => colors[face]);
    }
    if (!robot) return;
    if (!cachedRobot || cachedRobot.source.buffer !== robot.geometry) {
      const source = new Float32Array(robot.geometry);
      cachedRobot = { source, bytes: new Uint8Array(robot.geometry), normals: new Int8Array(robot.geometry),
        points: new Float32Array(source.length/5*3) };
    }
    const {source, bytes, normals: robotNormals, points} = cachedRobot;
    for (const {start, count, matrix} of robot.parts) {
      projectVertices(source, start, start + count, points, matrix);
      drawFaces(points, start, start+count, face => {
        const i = face*60;
        const x = robotNormals[i+12], y = robotNormals[i+13], z = robotNormals[i+14];
        const nx = matrix[0]*x + matrix[4]*y + matrix[8]*z;
        const ny = matrix[1]*x + matrix[5]*y + matrix[9]*z;
        const nz = matrix[2]*x + matrix[6]*y + matrix[10]*z;
        const factor = 1 / (Math.hypot(nx,ny,nz) || 1);
        const sun = Math.max(0,(-0.36*nx-0.56*ny+0.74*nz)*factor);
        const light = (0.44+0.56*sun+0.09*Math.max(nz*factor,0))*511/255;
        return pack(gamma[Math.min(511,Math.round(bytes[i+16]*light))],
          gamma[Math.min(511,Math.round(bytes[i+17]*light))], gamma[Math.min(511,Math.round(bytes[i+18]*light))]);
      });
    }
  }

  function pick(view, x, y) {
    if (!lastView || lastView[0] !== view.target || lastView[1] !== view.width ||
        lastView[2] !== view.fixed || lastView[3] !== view.azimuth || lastView[4] !== view.elevation) draw(view, 0);
    const rect = canvas.getBoundingClientRect();
    const col = Math.floor((x - rect.left) * canvas.width / rect.width);
    const row = Math.floor((y - rect.top) * canvas.height / rect.height);
    if (col < 0 || row < 0 || col >= canvas.width || row >= canvas.height) return 0;
    return picking[row * canvas.width + col];
  }
  return {draw, pick, supportsRoam: true, setVines(shown) { visibleCount = shown ? count : baseCount; lastView = undefined; }};
}
