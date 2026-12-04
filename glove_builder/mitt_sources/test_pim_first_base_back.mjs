import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {createContext, runInContext} from 'node:vm';

const read = name => readFileSync(new URL('../customiser/mitt-studio/' + name, import.meta.url), 'utf8');
const env = createContext({atob});
for (const name of ['first-mitt-traces-v8.js', 'upgrade-traces.js']) runInContext(read(name),env);
const defaults = JSON.parse(read('traces.json')).shapes.filter(s=>s.view!=='first-base-1225-back').filter(s=>s.view!=='first-base-1300-back');
const photo = shape => shape.view==='first-base-1250-back';
const upgrade = (shapes,mittVersion) =>
  structuredClone(env.mittShapesFromSave({shapes,mittVersion},defaults));

test('the 1250 photograph adds its own trace without rewriting authored photos or paths',()=>{
  const existing = defaults.filter(shape=>!photo(shape));
  const original = existing.find(s=>s.view==='first-base-back'&&s.cat==='laces');
  const edited = structuredClone(original);
  edited.pts[0][0]+=3;
  edited.name='Eigen kruiswebveter';
  const saved = existing.map(s=>s===original?edited:s);
  const loaded = upgrade(saved,37);
  assert(loaded.some(s=>s.name===edited.name));
  assert.deepEqual(loaded.filter(s=>!photo(s)),saved);
  assert.deepEqual(loaded.filter(photo),defaults.filter(photo));
});

test('one existing 1250 contour keeps its points, and a v38 deletion does not come back',()=>{
  const existing=defaults.find(s=>s.view==='first-base-back'&&s.cat==='outline');
  const authored=structuredClone(defaults.find(s=>photo(s)&&s.cat==='laces'));
  authored.pts[0][1]+=5;
  assert.deepEqual(upgrade([existing,authored],37).filter(photo),[authored]);
  assert.deepEqual(upgrade([existing,authored],38),[existing,authored]);
  assert.deepEqual(upgrade([existing],38),[existing]);
});
