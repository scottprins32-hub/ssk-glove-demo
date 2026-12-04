import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {createContext, runInContext} from 'node:vm';

const file = name => readFileSync(new URL('../customiser/mitt-studio/' + name, import.meta.url), 'utf8');
const env = createContext({atob});
for (const name of ['first-mitt-traces-v8.js', 'upgrade-traces.js']) runInContext(file(name), env);
const defaults = JSON.parse(file('traces.json')).shapes.filter(s=>s.view!=='first-base-1225-back').filter(s=>s.view!=='first-base-1300-back');
const current = (shapes, mittVersion) => structuredClone(env.mittShapesFromSave({shapes, mittVersion}, defaults));
const sides = ['back', 'palm', 'thumb'];

function archive(side, version) {
  const view = 'first-base-' + side;
  const isCord = s => s.view===view && s.cat==='laces';
  return {
    stock: structuredClone(env.zproCrossLaceHistory(view,version)).map(s=>({...s,view,cat:'laces'})),
    outline: defaults.find(s => s.view===view && s.cat==='outline'),
    isCord,
  };
}

test('untouched cross-web contours upgrade in all three views along with the first thumb trace', () => {
  for (const [side,version] of [...sides.map(side=>[side,36]),['thumb',11]]) {
    const {stock,outline,isCord}=archive(side,version);
    const authored={...outline,pts:outline.pts.map(([x,y])=>[x+1,y])};
    const saved=current([authored,...stock],version);
    assert.deepEqual(saved.filter(isCord),defaults.filter(isCord));
    assert.deepEqual(saved.find(s=>s.view===outline.view&&s.cat==='outline'),authored);
  }
});

test('older contour edits and removals retain their geometry and source baseline', () => {
  for (const side of sides) {
    const {stock,outline,isCord}=archive(side,36);
    stock.shift();
    stock[0].name='Eigen veter';
    stock[0].pts[0][0]+=3;
    const updated=current([outline,...stock],36);
    assert.deepEqual(updated.filter(isCord).map(({legacyZproCrossCords,...s})=>s),stock);
    assert(updated.filter(isCord).every(s=>s.legacyZproCrossCords===36));
    assert.deepEqual(current(updated,37),updated);
    const web=defaults.find(s=>s.view===outline.view&&s.cat==='web');
    const removed=current([outline,web],36);
    assert.deepEqual(removed.filter(isCord),[]);
    assert.equal(removed.find(s=>s.view===outline.view&&s.cat==='outline').legacyZproCrossCords,36);
  }
});
