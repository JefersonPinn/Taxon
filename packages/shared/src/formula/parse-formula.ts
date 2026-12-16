import { ANALYTE_CODE_PATTERN } from '../catalog/analyte-code.js';

export type BinaryOperator = '+' | '-' | '*' | '/';

export type FormulaAst =
  | { readonly kind: 'num'; readonly value: string }
  | { readonly kind: 'ref'; readonly code: string }
  | {
      readonly kind: 'bin';
      readonly op: BinaryOperator;
      readonly left: FormulaAst;
      readonly right: FormulaAst;
    };

export interface FormulaSyntaxError {
  readonly code: 'FORMULA_SYNTAX';
  readonly position: number;
}

export type ParseFormulaResult =
  | { readonly ok: true; readonly ast: FormulaAst }
  | { readonly ok: false; readonly error: FormulaSyntaxError };

type Token =
  | { readonly kind: 'num'; readonly value: string; readonly position: number }
  | { readonly kind: 'ref'; readonly code: string; readonly position: number }
  | { readonly kind: 'op'; readonly op: BinaryOperator; readonly position: number }
  | { readonly kind: '(' | ')'; readonly position: number };

class SyntaxFailure extends Error {
  constructor(readonly position: number) {
    super(`erro de sintaxe na posição ${String(position)}`);
  }
}

const NUMBER = /\d+(?:\.\d+)?/y;
const REFERENCE = new RegExp(`\\{(${ANALYTE_CODE_PATTERN})\\}`, 'y');
const WHITESPACE = /\s+/y;

function matchAt(pattern: RegExp, source: string, position: number): RegExpExecArray | null {
  pattern.lastIndex = position;
  return pattern.exec(source);
}

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let position = 0;
  while (position < source.length) {
    const space = matchAt(WHITESPACE, source, position);
    if (space !== null) {
      position += space[0].length;
      continue;
    }
    const char = source.charAt(position);
    if (char === '+' || char === '-' || char === '*' || char === '/') {
      tokens.push({ kind: 'op', op: char, position });
      position += 1;
      continue;
    }
    if (char === '(' || char === ')') {
      tokens.push({ kind: char, position });
      position += 1;
      continue;
    }
    const number = matchAt(NUMBER, source, position);
    if (number !== null) {
      tokens.push({ kind: 'num', value: number[0], position });
      position += number[0].length;
      continue;
    }
    const reference = matchAt(REFERENCE, source, position);
    if (reference?.[1] !== undefined) {
      tokens.push({ kind: 'ref', code: reference[1], position });
      position += reference[0].length;
      continue;
    }
    throw new SyntaxFailure(position);
  }
  return tokens;
}

/** Descida recursiva: expr := term (('+'|'-') term)* ; term := factor (('*'|'/') factor)*. */
class Parser {
  private index = 0;

  constructor(
    private readonly tokens: readonly Token[],
    private readonly end: number,
  ) {}

  parse(): FormulaAst {
    const ast = this.expression();
    const leftover = this.tokens[this.index];
    if (leftover !== undefined) throw new SyntaxFailure(leftover.position);
    return ast;
  }

  private expression(): FormulaAst {
    return this.binary(() => this.term(), '+', '-');
  }

  private term(): FormulaAst {
    return this.binary(() => this.factor(), '*', '/');
  }

  private binary(operand: () => FormulaAst, ...operators: readonly BinaryOperator[]): FormulaAst {
    let left = operand();
    for (;;) {
      const token = this.tokens[this.index];
      if (token?.kind !== 'op' || !operators.includes(token.op)) return left;
      this.index += 1;
      left = { kind: 'bin', op: token.op, left, right: operand() };
    }
  }

  private factor(): FormulaAst {
    const token = this.tokens[this.index];
    if (token === undefined) throw new SyntaxFailure(this.end);
    this.index += 1;
    switch (token.kind) {
      case 'num':
        return { kind: 'num', value: token.value };
      case 'ref':
        return { kind: 'ref', code: token.code };
      case '(': {
        const inner = this.expression();
        const closing = this.tokens[this.index];
        if (closing?.kind !== ')') throw new SyntaxFailure(closing?.position ?? this.end);
        this.index += 1;
        return inner;
      }
      case ')':
      case 'op':
        throw new SyntaxFailure(token.position);
    }
  }
}

/** DSL restrita de fórmulas (PLANEJAMENTO §5): sem eval, sem identificadores livres. */
export function parseFormula(source: string): ParseFormulaResult {
  try {
    const ast = new Parser(tokenize(source), source.length).parse();
    return { ok: true, ast };
  } catch (failure) {
    if (failure instanceof SyntaxFailure) {
      return { ok: false, error: { code: 'FORMULA_SYNTAX', position: failure.position } };
    }
    throw failure;
  }
}

export function formulaReferences(ast: FormulaAst): readonly string[] {
  const codes = new Set<string>();
  const visit = (node: FormulaAst): void => {
    if (node.kind === 'ref') codes.add(node.code);
    if (node.kind === 'bin') {
      visit(node.left);
      visit(node.right);
    }
  };
  visit(ast);
  return [...codes];
}
