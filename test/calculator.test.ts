import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, format } from '../src/calculator.ts';

const values: Array<[string, number]> = [
  ['2+3', 5],
  ['1.5+2.25', 3.75],
  ['-2+-3', -5],
  ['7-2', 5],
  ['3-5', -2],
  ['2.5-0.75', 1.75],
  ['-3-4', -7],
  ['6*7', 42],
  ['1.5*4', 6],
  ['-3*4', -12],
  ['-3*-4', 12],
  ['10/4', 2.5],
  ['7.5/2.5', 3],
  ['-9/3', -3],
  ['2+3*4', 14],
  ['2*3+4', 10],
  ['8-3-2', 3],
  ['16/4/2', 2],
  ['(2+3)*4', 20],
  ['-(2+3)', -5],
  ['2*-3', -6],
  ['--2', 2],
  ['.5+.5', 1],
  ['  2 +\t3  ', 5],
  ['2 + 3 * (4 - 1) / 2', 6.5],
];

for (const [input, value] of values) {
  test(`evaluate ${JSON.stringify(input)} = ${value}`, () => {
    assert.deepEqual(evaluate(input), { ok: true, value });
  });
}

for (const input of ['1/0', '5/(2-2)', '0/0', '1/-0']) {
  test(`evaluate ${JSON.stringify(input)} is divide-by-zero`, () => {
    assert.deepEqual(evaluate(input), { ok: false, error: { kind: 'divide-by-zero' } });
  });
}

const parseErrors: Array<[string, number]> = [
  ['', 0],
  ['   ', 3],
  ['2+', 2],
  ['2 * ', 4],
  ['(2', 2],
  ['2)', 1],
  ['abc', 0],
  ['2+abc', 2],
  ['2 3', 2],
  ['1.2.3', 3],
  ['2+*3', 2],
  ['()', 1],
  ['+2', 0],
  ['.', 0],
];

for (const [input, at] of parseErrors) {
  test(`evaluate ${JSON.stringify(input)} is a parse error at column ${at}`, () => {
    const result = evaluate(input);
    assert.ok(!result.ok && result.error.kind === 'parse', JSON.stringify(result));
    assert.equal(result.error.at, at);
  });
}

const formats: Array<[number, string]> = [
  [14, '14'],
  [2.5, '2.5'],
  [-7, '-7'],
  [1 / 3, '0.333333333333'],
  [2 / 3, '0.666666666667'],
  [1e15, '1000000000000000'],
];

for (const [value, text] of formats) {
  test(`format ${value} prints ${text}`, () => {
    assert.equal(format(value), text);
  });
}

test('format -0 prints 0', () => {
  assert.equal(format(-0), '0');
});

test('evaluate then format "0.1+0.2" prints 0.3', () => {
  const result = evaluate('0.1+0.2');
  assert.ok(result.ok);
  assert.equal(format(result.value), '0.3');
});

for (const [name, input] of [
  ['deep parentheses', '('.repeat(100_000) + '1'],
  ['a long unary chain', '-'.repeat(100_000) + '1'],
]) {
  test(`evaluate returns a parse error instead of throwing for ${name}`, () => {
    assert.deepEqual(evaluate(input), {
      ok: false,
      error: { kind: 'parse', message: 'Expression is too long', at: 0 },
    });
  });
}
