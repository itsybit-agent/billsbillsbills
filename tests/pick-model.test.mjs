import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// ollama.js pulls in the app's state and storage, so test the pure function on its own
const src = readFileSync(new URL('../js/ollama.js', import.meta.url), 'utf8');
const { pickModel } = await import('data:text/javascript,' + encodeURIComponent(
  src.slice(src.indexOf('export function pickModel'), src.indexOf('/** Settings with a model'))));
const have = ['qwen4:35b-a3b', 'gemma4:e4b', 'qwen3.8-64k:latest', 'lfm3:latest'];
test('keeps a model Ollama still has', () => assert.equal(pickModel('gemma4:e4b', have), 'gemma4:e4b'));
test('a removed model falls back to its family', () => assert.equal(pickModel('qwen3.8:27b', have), 'qwen3.8-64k:latest'));
test('no family match: the first model', () => assert.equal(pickModel('mistral:7b', have), 'qwen4:35b-a3b'));
test('nothing saved: the first model', () => assert.equal(pickModel('', have), 'qwen4:35b-a3b'));
test('no models at all', () => assert.equal(pickModel('qwen3:8b', []), null));
