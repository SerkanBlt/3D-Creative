import { readFileSync, writeFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const lines = readFileSync('daire-spa-v6.8.html', 'utf8').split(/\r?\n/);
const selected = lines.filter(line => /^(function floor\(|floor\(|hw\(|f\(|labels\.push\()/.test(line));
const openingIndex = lines.findIndex(line => line === 'const windows=[');
const end = lines.findIndex(line => line.startsWith('windows.forEach'));
if (selected.length !== 5 || openingIndex < 0 || end < openingIndex) throw new Error('Unexpected legacy source layout');
const layout = runInNewContext([
  'const floors=[], walls=[], objects=[], labels=[]; let uid=0;',
  ...selected, ...lines.slice(openingIndex, end),
  "floors.forEach(g => g.locked=true); walls.forEach((w,i) => w.id=-i-1);",
  "windows.forEach((w,i) => {w.id='win'+i; w.height=2.15-w.sill;});",
  "doors.forEach((d,i) => {d.id='door'+i; d.isOpen=true;});",
  '({floors,walls,objects,labels,windows,doors});',
].join('\n'));
writeFileSync('src/project/legacy-defaults.json', JSON.stringify(layout, null, 2) + '\n');

