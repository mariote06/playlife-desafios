import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sinaisSonoros } from '../src/ui/som.js';

test('countdown: short beep at 3, 2, 1', () => {
  assert.deepEqual(sinaisSonoros({ fase: 'contagem', duracaoMs: 3000 }), [
    { emMs: 0, tipo: 'contagem' }, { emMs: 1000, tipo: 'contagem' }, { emMs: 2000, tipo: 'contagem' },
  ]);
});

test('work: start beep, then warnings in the last 3 s', () => {
  assert.deepEqual(sinaisSonoros({ fase: 'trabalho', duracaoMs: 30000 }), [
    { emMs: 0, tipo: 'inicio' },
    { emMs: 27000, tipo: 'aviso' }, { emMs: 28000, tipo: 'aviso' }, { emMs: 29000, tipo: 'aviso' },
  ]);
});

test('short work: only the warnings that fit after the start', () => {
  assert.deepEqual(sinaisSonoros({ fase: 'trabalho', duracaoMs: 2500 }).map((s) => s.emMs), [0, 500, 1500]);
});

test('time-to-N work has no end, so only the start beep', () => {
  assert.deepEqual(sinaisSonoros({ fase: 'trabalho', duracaoMs: null }), [{ emMs: 0, tipo: 'inicio' }]);
});

test('rest: end-of-block beep, then countdown to the next block', () => {
  assert.deepEqual(sinaisSonoros({ fase: 'descanso', duracaoMs: 10000 }), [
    { emMs: 0, tipo: 'fim' },
    { emMs: 7000, tipo: 'contagem' }, { emMs: 8000, tipo: 'contagem' }, { emMs: 9000, tipo: 'contagem' },
  ]);
});

test('finished attempt: end beep; interrupted: nothing', () => {
  assert.deepEqual(sinaisSonoros({ fase: 'fim', estado: 'concluida' }), [{ emMs: 0, tipo: 'fim' }]);
  assert.deepEqual(sinaisSonoros({ fase: 'fim', estado: 'interrompida' }), []);
});
