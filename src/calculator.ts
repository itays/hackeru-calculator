type Op = '+' | '-' | '*' | '/';

type Expr =
  | { kind: 'num'; value: number }
  | { kind: 'neg'; operand: Expr }
  | { kind: 'bin'; op: Op; left: Expr; right: Expr };

export type CalcError =
  | { kind: 'parse'; message: string; at: number }
  | { kind: 'divide-by-zero' };

export type Result = { ok: true; value: number } | { ok: false; error: CalcError };

type Token = { text: string; at: number };

class Failure {
  error: CalcError;
  constructor(error: CalcError) {
    this.error = error;
  }
}

export function evaluate(input: string): Result {
  try {
    return { ok: true, value: evaluateExpr(parse(input)) };
  } catch (thrown) {
    if (thrown instanceof Failure) return { ok: false, error: thrown.error };
    if (thrown instanceof RangeError) return { ok: false, error: { kind: 'parse', message: 'Expression is too long', at: 0 } };
    throw thrown;
  }
}

export function format(value: number): string {
  return String(Number(value.toPrecision(12)));
}

function tokenize(input: string): Token[] {
  return Array.from(input.matchAll(/\d+\.?\d*|\.\d+|[-+*/()]|\S/g), (m) => ({ text: m[0], at: m.index }));
}

function parse(input: string): Expr {
  const tokens = tokenize(input);
  let pos = 0;

  const fail = (message: string): never => {
    throw new Failure({ kind: 'parse', message, at: tokens[pos]?.at ?? input.length });
  };
  const unexpected = (): never => fail(pos < tokens.length ? `Unexpected '${tokens[pos].text}'` : 'Unexpected end of input');
  const accept = (text: string): boolean => {
    if (tokens[pos]?.text !== text) return false;
    pos++;
    return true;
  };
  const acceptOp = (...ops: Op[]): Op | undefined => {
    const op = ops.find((candidate) => candidate === tokens[pos]?.text);
    if (op) pos++;
    return op;
  };

  function expr(): Expr {
    let left = term();
    let op: Op | undefined;
    while ((op = acceptOp('+', '-'))) left = { kind: 'bin', op, left, right: term() };
    return left;
  }

  function term(): Expr {
    let left = unary();
    let op: Op | undefined;
    while ((op = acceptOp('*', '/'))) left = { kind: 'bin', op, left, right: unary() };
    return left;
  }

  function unary(): Expr {
    return accept('-') ? { kind: 'neg', operand: unary() } : primary();
  }

  function primary(): Expr {
    const token = tokens[pos];
    if (token && /^\.?\d/.test(token.text)) {
      pos++;
      return { kind: 'num', value: Number(token.text) };
    }
    if (!accept('(')) return unexpected();
    const inner = expr();
    if (!accept(')')) fail("Expected ')'");
    return inner;
  }

  const tree = expr();
  if (pos < tokens.length) unexpected();
  return tree;
}

function evaluateExpr(expr: Expr): number {
  switch (expr.kind) {
    case 'num':
      return expr.value;
    case 'neg':
      return -evaluateExpr(expr.operand);
    case 'bin':
      return apply(expr.op, evaluateExpr(expr.left), evaluateExpr(expr.right));
  }
}

function apply(op: Op, left: number, right: number): number {
  switch (op) {
    case '+':
      return left + right;
    case '-':
      return left - right;
    case '*':
      return left * right;
    case '/':
      if (right === 0) throw new Failure({ kind: 'divide-by-zero' });
      return left / right;
  }
}
