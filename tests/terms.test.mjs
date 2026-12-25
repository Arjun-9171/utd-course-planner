// Standalone tests for static/terms.js — run: node --test tests/terms.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const T = require('../static/terms.js');

test('catalog mapping Fall25-Summer26 -> 2025', () => {
  for (const id of ['2025FA','2026SP','2026SU']) {
    const c = T.catalogForStartTerm(id);
    assert.equal(c.catalogYear, 2025, id);
    assert.equal(c.provisional, false, id);
    assert.equal(c.mapKey, '25-26', id);
  }
});

test('catalog mapping Fall26-Summer27 -> 2026', () => {
  for (const id of ['2026FA','2027SP','2027SU']) {
    const c = T.catalogForStartTerm(id);
    assert.equal(c.catalogYear, 2026, id);
    assert.equal(c.mapKey, '26-27', id);
  }
});

test('Fall 2027 provisional on 2026, labelled', () => {
  const c = T.catalogForStartTerm('2027FA');
  assert.equal(c.governingCatalogYear, 2027);
  assert.equal(c.catalogYear, 2026);
  assert.equal(c.provisional, true);
  assert.match(c.label, /not yet published/);
});

test('sequence without summers: Fall/Spring only', () => {
  const seq = T.termSequence('2026FA', 4, false).map(t => t.label);
  assert.deepEqual(seq, ['Fall 2026','Spring 2027','Fall 2027','Spring 2028']);
});

test('sequence with summers opt-in', () => {
  const seq = T.termSequence('2026FA', 5, true).map(t => t.id);
  assert.deepEqual(seq, ['2026FA','2027SP','2027SU','2027FA','2028SP']);
});

test('spring start sequence', () => {
  const seq = T.termSequence('2026SP', 3, false).map(t => t.label);
  assert.deepEqual(seq, ['Spring 2026','Fall 2026','Spring 2027']);
});

test('unknown term throws', () => {
  assert.throws(() => T.termSequence('2026XX', 2, false), /Unknown term/);
});
