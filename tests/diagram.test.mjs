// Standalone tests for static/diagram.js — run: node --test tests/diagram.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const D = require('../static/diagram.js');

const catalog = {
  CS1337: { title: 'CS I', credits: 3, prereqs: [['CS1436']] },
  CS2336: { title: 'CS II', credits: 3, prereqs: [['CS1337', 'SE1337']] },
  CS3345: { title: 'DSA', credits: 3, prereqs: [['CS2336'], ['CS2305']] },
  CS2305: { title: 'Discrete', credits: 3, prereqs: [] },
  PHYS2325: { title: 'Mechanics', credits: 3, prereqs: [] },
  PHYS2125: { title: 'Lab I', credits: 1, prereqs: [['PHYS2325']] },
  EXT1000: { title: 'External', credits: 3, prereqs: [['NOPE9999']] },
};
const row = (courseId, extra = {}) => ({ courseId, grade: '', ...extra });
const terms = (...lists) => lists.map(rows => ({ rows }));

test('edges link prereq in earlier term; external prereq has no dangling edge', () => {
  const nodes = D.buildNodes(terms([row('CS1337')], [row('CS2336')], [row('EXT1000')]), [], catalog);
  const edges = D.buildEdges(nodes, catalog);
  assert.equal(edges.length, 1);
  assert.equal(edges[0].fromCourse, 'CS1337');
  assert.equal(edges[0].toCourse, 'CS2336');
  assert.equal(edges[0].orderOk, true);
});

test('OR clause picks the satisfying planned option', () => {
  const nodes = D.buildNodes(terms([row('SE1337')], [row('CS2336')]), [], catalog);
  const edges = D.buildEdges(nodes, catalog);
  assert.equal(edges[0].fromCourse, 'SE1337');
});

test('prior credit satisfies and connects', () => {
  const nodes = D.buildNodes(terms([row('CS2336')]),
    [{ courseId: 'CS1337', source: 'transfer' }], catalog);
  const edges = D.buildEdges(nodes, catalog);
  assert.equal(edges.length, 1);
  assert.equal(edges[0].orderOk, true);
  const w = D.detectWarnings(nodes, edges, catalog, {});
  assert.equal(w.filter(x => x.type.startsWith('prereq')).length, 0);
});

test('chainFor returns ancestors and dependents', () => {
  const nodes = D.buildNodes(
    terms([row('CS1337'), row('CS2305')], [row('CS2336')], [row('CS3345')]), [], catalog);
  const edges = D.buildEdges(nodes, catalog);
  const mid = nodes.find(n => n.courseId === 'CS2336');
  const chain = D.chainFor(mid.key, edges);
  assert.ok(Object.keys(chain.ancestors).length >= 1);
  assert.ok(Object.keys(chain.dependents).length >= 1);
  const leaf = nodes.find(n => n.courseId === 'CS3345');
  assert.ok(chain.all[leaf.key]);
});

test('same-term prereq warns prereq-order; below-C prereq also warns', () => {
  let nodes = D.buildNodes(terms([row('CS1337'), row('CS2336')]), [], catalog);
  let w = D.detectWarnings(nodes, D.buildEdges(nodes, catalog), catalog, {});
  assert.ok(w.some(x => x.type === 'prereq-order' && x.courseId === 'CS2336'));
  nodes = D.buildNodes(terms([row('CS1337', { grade: 'C-' })], [row('CS2336')]), [], catalog);
  w = D.detectWarnings(nodes, D.buildEdges(nodes, catalog), catalog, {});
  assert.ok(w.some(x => x.type === 'prereq-order'));
  assert.ok(w.some(x => x.type === 'below-c' && x.courseId === 'CS1337'));
});

test('override suppresses prereq warnings', () => {
  const nodes = D.buildNodes(terms([row('CS2336', { overridePrereqs: true })]), [], catalog);
  const w = D.detectWarnings(nodes, D.buildEdges(nodes, catalog),
    catalog, { planCourseIds: new Set(['CS1337']) });
  assert.equal(w.filter(x => x.type.startsWith('prereq')).length, 0);
});

test('coreq split warns; same-term lab is fine', () => {
  let nodes = D.buildNodes(terms([row('PHYS2125', { corequisiteOf: 'PHYS2325' })],
    [row('PHYS2325')]), [], catalog);
  let w = D.detectWarnings(nodes, D.buildEdges(nodes, catalog), catalog, {});
  assert.ok(w.some(x => x.type === 'coreq-split'));
  nodes = D.buildNodes(terms([row('PHYS2325'),
    row('PHYS2125', { corequisiteOf: 'PHYS2325' })]), [], catalog);
  w = D.detectWarnings(nodes, D.buildEdges(nodes, catalog), catalog, {});
  assert.equal(w.filter(x => x.type === 'coreq-split').length, 0);
});

test('overload respects summer 12 SCH cap and term caps; duplicate warns', () => {
  const many = ['CS1337', 'CS2305', 'PHYS2325', 'CS2336', 'CS3345'].map(c => row(c));
  const nodes = D.buildNodes(terms(many, [row('CS2305')]), [], catalog);
  const w = D.detectWarnings(nodes, D.buildEdges(nodes, catalog), catalog,
    { termCaps: [18, 18], summerTerms: { 0: true } });
  assert.ok(w.some(x => x.type === 'overload' && x.termIndex === 0));
  assert.ok(w.some(x => x.type === 'duplicate' && x.courseId === 'CS2305'));
});

test('choice-unpicked is info, state styling distinct', () => {
  const nodes = D.buildNodes(terms(
    [{ courseId: '', grade: '', slotId: 'free-1', slotTitle: 'Free Elective', options: ['CS3345'] }],
    [row('CS2305', { grade: 'A' })], [row('CS1337')]), [], catalog);
  const w = D.detectWarnings(nodes, [], catalog, {});
  assert.ok(w.some(x => x.type === 'choice-unpicked' && x.severity === 'info'));
  assert.equal(D.courseState(nodes[0], 0, false), 'choice-unpicked');
  assert.equal(D.courseState(nodes[1], 0, false), 'completed');
  assert.equal(D.courseState(nodes[2], 2, false), 'in-progress');
  assert.equal(D.courseState(nodes[2], 0, true), 'warning');
});

test('critical path is longest remaining chain, completed excluded', () => {
  const nodes = D.buildNodes(terms(
    [row('CS1337', { grade: 'B' }), row('CS2305')],
    [row('CS2336')], [row('CS3345')]), [], catalog);
  const cp = D.criticalPath(nodes, D.buildEdges(nodes, catalog));
  assert.deepEqual(cp.courseIds, ['CS2336', 'CS3345']);
  assert.equal(cp.length, 2);
});

test('critical path survives a cycle', () => {
  const cyc = { A: { credits: 3, prereqs: [['B']] }, B: { credits: 3, prereqs: [['A']] } };
  const nodes = D.buildNodes(terms([row('A')], [row('B')]), [], cyc);
  const cp = D.criticalPath(nodes, D.buildEdges(nodes, cyc));
  assert.ok(cp.length >= 1 && cp.length <= 2);
});

test('summarize counts remaining SCH, unknown credits not guessed', () => {
  const nodes = D.buildNodes(terms(
    [row('CS1337', { grade: 'A' })], [row('CS2336'), row('ZZZ9999')]), [], catalog);
  const s = D.summarize(nodes);
  assert.equal(s.remainingCredits, 3);
  assert.equal(s.unknownCreditCourses, 1);
  assert.equal(s.lastTermIndex, 1);
  assert.equal(s.currentTermIndex, 1);
});

test('moveRow moves, keeps placeholder, drops lone empty target', () => {
  const t = terms([row('CS1337')], [{ courseId: '', grade: '' }], [row('CS2305')]);
  const moved = D.moveRow(t, 0, 0, 1);
  assert.equal(moved[1].rows.length, 1);
  assert.equal(moved[1].rows[0].courseId, 'CS1337');
  assert.equal(moved[0].rows[0].courseId, '');
  assert.equal(t[0].rows[0].courseId, 'CS1337'); // original untouched
});

test('group colors are stable and distinct per kind', () => {
  assert.equal(D.groupColor('core'), D.groupColor('core'));
  assert.notEqual(D.groupColor('core'), D.groupColor('major-core'));
  assert.equal(D.groupColor('major-technical-electives'),
    D.groupColor('guided-electives'));
  assert.ok(D.groupColor('some-new-group').startsWith('#'));
});

test('summaryText is copyable term-by-term', () => {
  const txt = D.summaryText(terms([row('CS1337', { grade: 'A' })], []),
    ['Fall 2026', 'Spring 2027'], catalog);
  assert.ok(txt.includes('Fall 2026'));
  assert.ok(txt.includes('CS1337'));
  assert.ok(txt.includes('(no courses)'));
});
