import { projectAnchor } from './field-labels.js?v=13';

// Read each row from the greenhouse side toward water field G, beginning at the gate side.
const trialRows = [
  ['T1-1', 'T2-2', 'T3-3'],
  ['T2-1', 'T3-2', 'T4-3'],
  ['T3-1', 'T5-2', 'T6-3'],
  ['T4-1', 'T6-2', 'T1-3'],
  ['T5-1', 'T1-2', 'T2-3'],
  ['T6-1', 'T4-2', 'T5-3'],
];
const areaNames = { A: '旱田区 A', F: '水田区 F' };

export function mapTrials(plots) {
  const plotByName = new Map(plots.map(plot => [plot.name, plot]));
  return Object.fromEntries([['A', '上组'], ['F', '下组']].map(([zone, group]) => {
    const trials = trialRows.flatMap((row, rowIndex) => row.map((code, columnIndex) => {
      // The existing plot IDs run from the opposite edge in both axes.
      const number = (2 - columnIndex) * 6 + 6 - rowIndex;
      const plot = plotByName.get(group + ' ' + String(number).padStart(2, '0'));
      if (!plot) throw new Error('未找到 ' + areaNames[zone] + ' 的小区编号。');
      return { zone, code, plot, rowIndex, columnIndex };
    }));
    return [zone, trials];
  }));
}

export function createTrialLabels(layer, plots, onPick) {
  const trials = mapTrials(plots);
  const cameras = {};
  const labels = [];
  const byPlot = new Map();

  for (const [zone, assignments] of Object.entries(trials)) {
    const points = assignments.map(({ plot }) => plot.center);
    const target = [0, 1, 2].map(i => (Math.min(...points.map(p => p[i])) + Math.max(...points.map(p => p[i]))) / 2);
    cameras[zone] = { name: areaNames[zone] + ' · 试验编号', target, eye: [0, 0, 1], up: [0, -1, 0], width: 64 };

    for (const { code, plot } of assignments) {
      byPlot.set(plot.id, { zone, code });
      const node = document.createElement(onPick ? 'button' : 'li');
      if (onPick) {
        node.type = 'button';
        node.dataset.plotId = plot.id;
        node.dataset.zone = zone;
        node.setAttribute('aria-label', zone + '区 ' + code);
        node.addEventListener('click', () => onPick(zone, plot.id));
      }
      node.className = 'trial-label';
      node.dataset.treatment = code.substring(0, 2);
      node.textContent = code;
      node.hidden = true;
      labels.push({ zone, node, anchor: [plot.center[0], plot.center[1], .36] });
    }
  }
  layer.replaceChildren(...labels.map(label => label.node));
  return {
    cameras,
    byPlot,
    draw({ view, axes, worldWidth, zone }) {
      layer.hidden = !zone;
      if (!zone) return;
      const { clientWidth: width, clientHeight: height } = layer;
      const pixelsPerMeter = width / worldWidth;
      layer.style.setProperty('--trial-font-size', Math.min(14, Math.max(9, pixelsPerMeter * 2.1)) + 'px');
      // Reserve space for the view caption and keep labels inside the viewport.
      for (const { node, anchor, zone: owner } of labels) {
        if (owner !== zone) {
          node.hidden = true;
          continue;
        }
        const [x, y] = projectAnchor(anchor, view.target, axes, width, height, pixelsPerMeter);
        node.hidden = x < 23 || x > width - 23 || y < 12 || y > height - 12 || (x < 168 && y < 50);
        node.style.left = x + 'px';
        node.style.top = y + 'px';
      }
    },
  };
}
