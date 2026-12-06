import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

async function getJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response.json();
}

const [questionBank, knowledge] = await Promise.all([
  getJson('https://www.markji.com/public/one-page/shared/questions.json'),
  getJson('https://www.markji.com/public/one-page/knowledge/knowledge.json'),
]);

const associations = new Map();
const knowledgePoints = [];
for (const [partIndex, part] of knowledge.parts.entries()) {
  for (const [themeIndex, theme] of part.themes.entries()) {
    for (const [pointIndex, point] of theme.points.entries()) {
      knowledgePoints.push({ id: point.id, part: part.name, theme: theme.name, point: point.prompt, text: point.text });
      for (const id of point.questionIds || []) {
        if (!associations.has(id)) associations.set(id, []);
        associations.get(id).push({ id: point.id, order: [partIndex, themeIndex, pointIndex] });
      }
    }
  }
}

const catalog = {};
for (const [id, source] of Object.entries(questionBank)) {
  const points = associations.get(id) || [];
  catalog[id] = {
    id,
    label: source.displayLabel || source.label || id,
    kind: source.kind,
    sourceType: source.sourceType || '',
    part: source.part || '未归类',
    order: points[0]?.order || [99, 99, 99],
    stem: source.stem,
    options: source.options,
    answer: source.answer,
    explanation: source.explanation || '',
    knowledgeIds: points.map(point => point.id),
  };
}

const data = {
  format: 'one-page-wrong-workbench',
  version: 2,
  source: '帕拉迪宇一页纸工作台公开题库',
  knowledgePoints,
  catalog,
  questions: [],
};
await fs.writeFile(path.join(here, 'data.js'), 'window.WRONG_WORKBENCH_DATA = ' + JSON.stringify(data).replaceAll('<', '\\u003c') + ';\n', 'utf8');
console.log(`已生成无个人记录的 data.js：${Object.keys(catalog).length} 道题，${knowledgePoints.length} 个知识点。`);
