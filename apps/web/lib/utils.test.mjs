// Pure-logic tests for date/avatar helpers (mirrors lib/utils.ts behavior).
// Kept dependency-free so `node --test` runs without a build step.
import { test } from 'node:test';
import assert from 'node:assert/strict';

function initials(name) {
  return name.split(' ').map((p) => p[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
}
function isOverdue(due, status) {
  return !!due && status !== 'DONE' && new Date(due).getTime() < Date.now();
}

test('initials', () => {
  assert.equal(initials('Ada Lovelace'), 'AL');
  assert.equal(initials('Prince'), 'P');
  assert.equal(initials('jean luc picard'), 'JL');
});

test('isOverdue', () => {
  assert.equal(isOverdue(new Date(Date.now() - 1000).toISOString(), 'TODO'), true);
  assert.equal(isOverdue(new Date(Date.now() - 1000).toISOString(), 'DONE'), false);
  assert.equal(isOverdue(new Date(Date.now() + 86400000).toISOString(), 'TODO'), false);
  assert.equal(isOverdue(null, 'TODO'), false);
});
