import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterTransactions, monthsOf, statusOf } from '../js/all-filter.js';

const txs = [
  { id: 'a', date: '2026-11-03', description: 'ICA Nära', location: 'Göteborg', amount: 412, category: 'Mat', source: 'rule', paid: true, excluded: false },
  { id: 'b', date: '2026-12-01', description: 'Spotify', location: '', amount: 129, category: 'Prenumerationer', source: 'manual', paid: false, excluded: false },
  { id: 'c', date: '2026-12-05', description: 'Okänd butik', location: 'Borås', amount: 89, category: 'Other', source: null, paid: false, excluded: false },
  { id: 'd', date: '2026-12-07', description: 'Inbetalning', location: '', amount: -5000, category: null, paid: false, excluded: true },
];
const ids = (r) => r.map(t => t.id);

test('no filter: everything, newest first', () => assert.deepEqual(ids(filterTransactions(txs)), ['d', 'c', 'b', 'a']));
test('a month keeps only that month', () => assert.deepEqual(ids(filterTransactions(txs, { month: '2026-11' })), ['a']));
test('unpaid: sorted expenses not yet paid', () => assert.deepEqual(ids(filterTransactions(txs, { status: 'unpaid' })), ['b']));
test('paid', () => assert.deepEqual(ids(filterTransactions(txs, { status: 'paid' })), ['a']));
test('unsorted: filed under Other by default, never sorted', () => assert.deepEqual(ids(filterTransactions(txs, { status: 'unsorted' })), ['c']));
test('not an expense', () => assert.deepEqual(ids(filterTransactions(txs, { status: 'excluded' })), ['d']));
test('category, month and status combine', () => assert.deepEqual(ids(filterTransactions(txs, { month: '2026-12', status: 'unpaid', category: 'Prenumerationer' })), ['b']));
test('search still works with the filters', () => assert.deepEqual(ids(filterTransactions(txs, { q: 'borås', month: '2026-12' })), ['c']));
test('months newest first', () => assert.deepEqual(monthsOf(txs), ['2026-12', '2026-11']));
test('status of each row', () => assert.deepEqual(txs.map(statusOf), ['paid', 'unpaid', 'unsorted', 'excluded']));
