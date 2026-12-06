import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const files = ['details-01-35.json', 'details-36-70.json', 'details-71-100.json'];
const details = {};

for (const name of files) {
  const entries = JSON.parse(await fs.readFile(path.join(here, name), 'utf8'));
  for (const [id, value] of Object.entries(entries)) {
    if (details[id]) throw new Error(`重复知识点：${id}`);
    if (!Array.isArray(value.facts) || value.facts.length < 3 || value.facts.some(fact => typeof fact !== 'string' || !fact.trim())) {
      throw new Error(`${id} 缺少具体知识`);
    }
    if (typeof value.logic !== 'string' || !value.logic.trim() || typeof value.exam !== 'string' || !value.exam.trim()) {
      throw new Error(`${id} 缺少原理或做题判断`);
    }
    details[id] = value;
  }
}

const expected = Array.from({ length: 100 }, (_, index) => `MN${String(index + 1).padStart(3, '0')}`);
const actual = Object.keys(details).sort();
if (JSON.stringify(actual) !== JSON.stringify(expected)) {
  throw new Error(`知识点覆盖不完整：${expected.filter(id => !details[id]).join('、')}`);
}

await fs.writeFile(path.join(here, 'detail-data.js'), `window.WRONG_WORKBENCH_DETAILS = ${JSON.stringify(details).replaceAll('<', '\\u003c')};\n`, 'utf8');
console.log(`已生成 ${actual.length} 个知识点的具体讲解。`);
