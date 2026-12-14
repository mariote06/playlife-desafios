import { test } from 'node:test';
import assert from 'node:assert/strict';
import { serializar } from '../src/pods/transport.js';

test('writes to one pod never overlap and keep their order', async () => {
  let ativo = 0;
  const feitos = [];
  const escrever = async (v) => {
    if (ativo) throw new Error('GATT operation already in progress');
    ativo++;
    await new Promise((r) => setTimeout(r, 5));
    feitos.push(v);
    ativo--;
  };
  const fila = serializar(escrever);
  await Promise.all([fila(1), fila(2), fila(3)]);
  assert.deepEqual(feitos, [1, 2, 3]);
});

test('a failed write does not block the next one', async () => {
  const fila = serializar(async (v) => { if (v === 'x') throw new Error('boom'); return v; });
  await assert.rejects(fila('x'), /boom/);
  assert.equal(await fila('ok'), 'ok');
});
