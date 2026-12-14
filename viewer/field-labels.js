const fields = [
  { code: 'A', purpose: '中微量搭配长期定位区', anchor: [22, 13, .35] },
  { code: 'B', purpose: '洋丰硫升级试验区', anchor: [68, 19, .35] },
  { code: 'C', purpose: '磷增效试验区', anchor: [22, 62, .35] },
  { code: 'D', purpose: '有机无机肥试验区', anchor: [67, 65, .35] },
  { code: 'E', purpose: '百倍邦升级试验区', anchor: [22, -54, .35] },
  { code: 'F', purpose: '氮形态长期定位区', anchor: [20, -13, .35] },
  { code: 'G', purpose: '锌磷美升级试验区', anchor: [-18, 17, .35] },
  { code: 'H', purpose: '黄腐酸升级试验区', anchor: [-47, 17, .35] },
  { code: 'I', purpose: 'AZF 升级试验区', anchor: [-78, 17, .35] },
];

const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
export function projectAnchor(anchor, target, axes, width, height, pixelsPerMeter) {
  const relative = anchor.map((coordinate, i) => coordinate - target[i]);
  if (axes.convergence) {
    const w = 1 - dot(relative, axes.eye)*axes.convergence;
    if (w <= .25*axes.convergence) return [-1e6,-1e6];
    pixelsPerMeter /= w;
  }
  return [
    width / 2 + dot(relative, axes.right) * pixelsPerMeter,
    height / 2 - dot(relative, axes.up) * pixelsPerMeter,
  ];
}

const intersects = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

function makeLabel(field, onPick) {
  const identifier = document.createElement('span');
  identifier.className = 'field-code';
  identifier.textContent = (field.code <= 'D' ? '旱田区 ' : '水田区 ') + field.code;
  const container = document.createElement('li');
  container.className = 'field-label';
  container.dataset.type = field.code <= 'D' ? 'dry' : 'water';
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.zone = field.code;
  button.addEventListener('click', () => onPick(field.code));
  const title = document.createElement('strong');
  title.className = 'field-purpose';
  title.textContent = window.parent.__zState?.a.find(x=>x.id===field.code)?.trial || field.purpose || '未录入';
  button.append(identifier, title);
  container.append(button);
  return { ...field, container, title };
}
export function createFieldLabels(layer,onPick) {
  const labels = fields.map(field=>makeLabel(field,onPick));
  layer.replaceChildren(...labels.map(label=>label.container));
  // Place the selected label format without ever changing it based on zoom or collisions.
  const ui = ['.view-caption', '.view-actions', '#view-panel', '.zoom', '.controls', '#field-workflow']
    .map(selector => document.querySelector(selector)).filter(Boolean);
  const offsets = [[0,0]];
  for (let y=-6;y<=6;y++) for (let x=-6;x<=6;x++) if (x||y) offsets.push([x*14,y*14]);
  offsets.sort(([x,y],[a,b])=>x*x+y*y-a*a-b*b);
  const overlap = (a,b) => Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))
    * Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top));
  return function drawLabels({view,axes,worldWidth,shown,showNames,selected}) {
    layer.hidden=!shown;
    if(!shown)return;
    const {clientWidth:width,clientHeight:height}=layer;
    if(!width||!height)return;
    const base=layer.getBoundingClientRect();
    const occupied=ui.filter(el=>el.getClientRects().length).map(el=>{
      const r=el.getBoundingClientRect();
      return {left:r.left-base.left-3,right:r.right-base.left+3,top:r.top-base.top-3,bottom:r.bottom-base.top+3};
    });
    const visible=[];
    for(const label of labels){
      const [x,y]=projectAnchor(label.anchor,view.target,axes,width,height,width/worldWidth);
      const inside=x>=0&&x<width&&y>=0&&y<height;
      label.container.hidden=!inside;
      label.container.classList.toggle('is-compact',!showNames);
      label.container.classList.toggle('selected',label.code===selected);
      label.title.hidden=!showNames;
      if(inside)visible.push({label,x,y});
    }
    layer.dataset.labelMode=showNames?'full':'compact';
    for(const {label,x,y} of visible){
      const w=label.container.offsetWidth,h=label.container.offsetHeight;
      let best,lowest=Infinity;
      for(const [dx,dy] of offsets){
        const cx=Math.max(w/2+3,Math.min(width-w/2-3,x+dx));
        const cy=Math.max(h/2+3,Math.min(height-h/2-3,y+dy));
        const r={cx,cy,left:cx-w/2-2,right:cx+w/2+2,top:cy-h/2-2,bottom:cy+h/2+2};
        const penalty=occupied.reduce((n,o)=>n+(intersects(r,o)?overlap(r,o):0),0);
        const cost=(cx-x)**2+(cy-y)**2+penalty*1200;
        if(cost<lowest){best=r;lowest=cost;}
      }
      occupied.push(best);
      label.container.style.left=best.cx+'px';
      label.container.style.top=best.cy+'px';
    }
  };
}
