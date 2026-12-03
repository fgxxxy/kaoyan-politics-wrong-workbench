import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const backupPath = process.argv[2];
if (!backupPath) {
  console.error('用法：node build-data.mjs <一页纸做题备份.json>');
  process.exit(1);
}

const backup = JSON.parse(await fs.readFile(backupPath, 'utf8'));
if (backup.format !== 'paladiyu-workbench-backup' || !backup.questions) {
  throw new Error('不是受支持的一页纸做题备份');
}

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
      knowledgePoints.push({
        id: point.id,
        part: part.name,
        theme: theme.name,
        point: point.prompt,
        text: point.text,
      });
      for (const id of point.questionIds || []) {
        if (!associations.has(id)) associations.set(id, []);
        associations.get(id).push({
          part: part.name,
          theme: theme.name,
          point: point.prompt,
          text: point.text,
          order: [partIndex, themeIndex, pointIndex],
        });
      }
    }
  }
}

const oldNotes = new Map();
const oldReportPath = process.argv[3] || path.resolve(here, '..', '错题逐题解析.md');
try {
  const report = await fs.readFile(oldReportPath, 'utf8');
  for (const line of report.split(/\r?\n/)) {
    const match = line.match(/^\d+\.\s+\*\*([^｜]+)｜[^*]+\*\*\s*(.+)$/);
    if (match) oldNotes.set(match[1], match[2]);
  }
} catch {
  // 旧报告不是构建网页的必需数据。
}

const questions = [];
let missing = 0;
for (const [id, record] of Object.entries(backup.questions)) {
  if (record.r !== 'wrong') continue;
  const source = questionBank[id];
  if (!source) { missing++; continue; }
  const points = associations.get(id) || [];
  const first = points[0] || { part: source.part || '未归类', theme: '其他', point: '未关联知识点', order: [99, 99, 99] };
  questions.push({
    id,
    label: source.displayLabel || source.label || id,
    kind: source.kind,
    sourceType: source.sourceType || '',
    part: first.part,
    theme: first.theme,
    point: first.point,
    order: first.order,
    stem: source.stem,
    options: source.options,
    answer: source.answer,
    explanation: source.explanation || '',
    previousAnswer: (record.sel || []).join(''),
    previousWrongCount: record.n?.wrong || 0,
    previousRightCount: record.n?.right || 0,
    lastAttemptAt: record.t || null,
    knowledge: points.map(({ part, theme, point, text }) => ({ part, theme, point, text })),
    oldNote: oldNotes.get(source.label) || '',
  });
}

questions.sort((a, b) => {
  for (let i = 0; i < 3; i++) {
    const difference = a.order[i] - b.order[i];
    if (difference) return difference;
  }
  return a.label.localeCompare(b.label, 'zh-CN', { numeric: true });
});
for (const question of questions) delete question.order;

const data = {
  format: 'one-page-wrong-workbench',
  version: 1,
  source: '帕拉迪宇一页纸工作台',
  exportedAt: backup.exportedAt,
  counts: backup.counts,
  missing,
  knowledgePoints,
  questions,
};
await fs.writeFile(path.join(here, 'data.js'), 'window.WRONG_WORKBENCH_DATA = ' + JSON.stringify(data).replaceAll('<', '\\u003c') + ';\n', 'utf8');
console.log(`已生成 data.js：${questions.length} 道当前错题，缺失 ${missing} 道，旧错因记录 ${questions.filter(q => q.oldNote).length} 条`);
