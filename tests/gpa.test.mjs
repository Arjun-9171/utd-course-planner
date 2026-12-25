// Standalone tests for static/gpa.js — run: node --test tests/gpa.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const GPA = require('../static/gpa.js');

const att = (courseId, credits, grade, termIndex = 0, extra = {}) =>
  ({ courseId, credits, grade, termIndex, source: 'utd', ...extra });

test('A- counts at 3.670 (regression: was silently dropped)', () => {
  const r = GPA.cumulativeGPA([att('CS2336', 3, 'A-')]);
  assert.equal(r.display, '3.670');
  assert.equal(r.credits, 3);
});

test('A+ equals A at 4.000', () => {
  assert.equal(GPA.cumulativeGPA([att('CS1200', 2, 'A+')]).display, '4.000');
});

test('full points table', () => {
  const cases = { 'A+':'4.000','A':'4.000','A-':'3.670','B+':'3.330','B':'3.000','B-':'2.670',
    'C+':'2.330','C':'2.000','C-':'1.670','D+':'1.330','D':'1.000','D-':'0.670','F':'0.000' };
  for (const [g, want] of Object.entries(cases)) {
    assert.equal(GPA.cumulativeGPA([att('X1000', 3, g)]).display, want, g);
  }
});

test('credit weighting', () => {
  // A (4.0) x4cr + C (2.0) x2cr = (16+4)/6 = 3.333...
  const r = GPA.cumulativeGPA([att('MATH2413', 4, 'A'), att('RHET1302', 2, 'C')]);
  assert.equal(r.display, '3.333');
  assert.equal(r.credits, 6);
});

test('exact rounding half-up from fourth digit', () => {
  // B+ 3.330 x1 + B 3.000 x1 ... construct exact .xxx5: points 3670*1 + 3000*? 
  // A- (3670) 1cr + B (3000) 1cr = 6670/2 = 3335 exactly -> 3.335
  assert.equal(GPA.cumulativeGPA([att('A1000',1,'A-'), att('B1000',1,'B')]).display, '3.335');
  // 2.0005 tie: C 2000*? use milli math directly
  assert.equal(GPA.roundedMilli(4001, 2), 2001); // 2000.5 -> 2001 half-up
  assert.equal(GPA.roundedMilli(4000, 2), 2000);
});

test('CR/NC/I/W/AU excluded from denominator', () => {
  const r = GPA.cumulativeGPA([
    att('CS2336', 3, 'A'), att('UNIV1010', 1, 'CR'), att('UNIV1011', 1, 'NC'),
    att('CS3345', 3, 'I'), att('CS3377', 3, 'W'), att('CS4390', 3, 'AU')]);
  assert.equal(r.display, '4.000');
  assert.equal(r.credits, 3);
});

test('F stays in denominator at zero', () => {
  const r = GPA.cumulativeGPA([att('CS2336', 3, 'A'), att('CS3345', 3, 'F')]);
  assert.equal(r.display, '2.000');
  assert.equal(r.credits, 6);
});

test('transfer excluded even with letter grade; T excluded', () => {
  const r = GPA.cumulativeGPA([
    att('MATH2413', 4, 'A', 0, { source: 'transfer' }),
    att('PHYS2325', 3, 'T'), att('CS2336', 3, 'B')]);
  assert.equal(r.display, '3.000');
  assert.equal(r.credits, 3);
});

test('first repeat substitutes original', () => {
  const r = GPA.cumulativeGPA([
    att('CS2336', 3, 'F', 0), att('CS2336', 3, 'B', 1), att('MATH2413', 4, 'A', 0)]);
  // F excluded: (3000*3 + 4000*4)/7 = 25000/7 = 3571.4 -> 3.571
  assert.equal(r.display, '3.571');
  assert.equal(r.credits, 7);
});

test('second repeat: both repeats count, original excluded', () => {
  const r = GPA.cumulativeGPA([
    att('CS2336', 3, 'F', 0), att('CS2336', 3, 'D', 1), att('CS2336', 3, 'B', 2)]);
  // (1000*3 + 3000*3)/6 = 2.000
  assert.equal(r.display, '2.000');
  assert.equal(r.credits, 6);
});

test('cross-listed canonicalId repeats together', () => {
  const r = GPA.cumulativeGPA([
    att('CS2336', 3, 'C', 0, { canonicalId: 'CS2336' }),
    att('SE2336', 3, 'A', 1, { canonicalId: 'CS2336' })]);
  assert.equal(r.display, '4.000');
  assert.equal(r.credits, 3);
});

test('repeatable-for-credit counts every attempt', () => {
  const r = GPA.cumulativeGPA([
    att('CS4390', 3, 'B', 0, { repeatable: true }),
    att('CS4390', 3, 'A', 1, { repeatable: true })]);
  assert.equal(r.display, '3.500');
  assert.equal(r.credits, 6);
});

test('term GPA as taken, cumulative with substitution', () => {
  const attempts = [att('CS2336', 3, 'F', 0), att('CS2336', 3, 'B', 1)];
  assert.equal(GPA.termGPA(attempts, 0).display, '0.000');
  assert.equal(GPA.termGPA(attempts, 1).display, '3.000');
  assert.equal(GPA.cumulativeGPA(attempts).display, '3.000');
});

test('major GPA only major attempts', () => {
  const r = GPA.majorGPA([
    att('CS2336', 3, 'B', 0, { major: true }),
    att('RHET1302', 3, 'A', 0, { major: false })]);
  assert.equal(r.display, '3.000');
});

test('unknown grade throws, never silently dropped', () => {
  assert.throws(() => GPA.cumulativeGPA([att('CS2336', 3, 'P')]), /Unknown grade/);
  assert.throws(() => GPA.cumulativeGPA([att('CS2336', 3, 'Z')]), /Unknown grade/);
});

test('C- is GPA-bearing but not passing (C-or-better rule)', () => {
  assert.equal(GPA.isPassingGrade('C-'), false);
  assert.equal(GPA.isPassingGrade('C'), true);
  assert.equal(GPA.isPassingGrade('CR'), true);
  assert.equal(GPA.isGpaBearing('C-', 'utd'), true);
});

test('no GPA-bearing hours -> null', () => {
  const r = GPA.cumulativeGPA([att('UNIV1010', 1, 'CR')]);
  assert.equal(r.display, null);
  assert.equal(r.credits, 0);
});
