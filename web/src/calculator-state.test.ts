import { describe, expect, it } from "vitest"

import {
  actionForKey,
  initialState,
  preview,
  reduce,
  type Action,
  type Key,
  type State,
} from "@/calculator-state"

const editing = (input: string): State => ({ mode: "editing", input })
const result = (input: string, value: number): State => ({
  mode: "result",
  input,
  value,
})
const press = (key: Key): Action => ({ type: "press", key })
const backspace: Action = { type: "backspace" }
const clear: Action = { type: "clear" }
const equals: Action = { type: "equals" }
const divideByZero = (input: string): State => ({
  mode: "error",
  input,
  error: { kind: "divide-by-zero" },
})
const parseError = (input: string, at: number): State => ({
  mode: "error",
  input,
  error: { kind: "parse", message: expect.any(String), at },
})

const cases: {
  name: string
  from: State
  actions: Action[]
  expected: State
}[] = [
  {
    name: "press appends a digit",
    from: editing(""),
    actions: [press("7")],
    expected: editing("7"),
  },
  {
    name: "press appends an operator",
    from: editing("2"),
    actions: [press("+")],
    expected: editing("2+"),
  },
  {
    name: "press builds a whole expression",
    from: editing(""),
    actions: [
      press("("),
      press("1"),
      press("."),
      press("5"),
      press(")"),
      press("/"),
      press("3"),
    ],
    expected: editing("(1.5)/3"),
  },
  {
    name: "backspace removes the last character",
    from: editing("12"),
    actions: [backspace],
    expected: editing("1"),
  },
  {
    name: "backspace on empty input stays empty",
    from: editing(""),
    actions: [backspace],
    expected: editing(""),
  },
  {
    name: "clear empties the input",
    from: editing("12+3"),
    actions: [clear],
    expected: initialState,
  },
  {
    name: "equals evaluates with precedence",
    from: editing("2+3*4"),
    actions: [equals],
    expected: result("2+3*4", 14),
  },
  {
    name: "equals on 1/0 is a divide-by-zero error",
    from: editing("1/0"),
    actions: [equals],
    expected: divideByZero("1/0"),
  },
  {
    name: "equals on (2 is a parse error at the end",
    from: editing("(2"),
    actions: [equals],
    expected: parseError("(2", 2),
  },
  {
    name: "equals on empty input does nothing",
    from: editing(""),
    actions: [equals],
    expected: editing(""),
  },
  {
    name: "equals twice keeps the result",
    from: editing("6/4"),
    actions: [equals, equals],
    expected: result("6/4", 1.5),
  },
  {
    name: "after = a digit starts a new expression",
    from: result("2+3*4", 14),
    actions: [press("5")],
    expected: editing("5"),
  },
  {
    name: "after = a point starts a new expression",
    from: result("2+3*4", 14),
    actions: [press(".")],
    expected: editing("."),
  },
  {
    name: "after = an open parenthesis starts a new expression",
    from: result("2+3*4", 14),
    actions: [press("(")],
    expected: editing("("),
  },
  {
    name: "after = a close parenthesis starts a new expression",
    from: result("2+3*4", 14),
    actions: [press(")")],
    expected: editing(")"),
  },
  {
    name: "after = plus continues from the result",
    from: result("2+3*4", 14),
    actions: [press("+")],
    expected: editing("14+"),
  },
  {
    name: "after = minus continues from a negative result",
    from: result("2-12", -10),
    actions: [press("-")],
    expected: editing("-10-"),
  },
  {
    name: "after = an operator continues from the unrounded result",
    from: result("1/3", 1 / 3),
    actions: [press("*")],
    expected: editing(`${1 / 3}*`),
  },
  {
    name: "chaining after = keeps full precision",
    from: editing("1/3"),
    actions: [equals, press("*"), press("3"), equals],
    expected: result(`${1 / 3}*3`, 1),
  },
  {
    name: "after = backspace edits the expression",
    from: result("2+3", 5),
    actions: [backspace],
    expected: editing("2+"),
  },
  {
    name: "after = clear empties the input",
    from: result("2+3", 5),
    actions: [clear],
    expected: initialState,
  },
  {
    name: "continuing a result evaluates again",
    from: editing("2+3*4"),
    actions: [equals, press("/"), press("7"), equals],
    expected: result("14/7", 2),
  },
  {
    name: "error: press appends to the previous input",
    from: divideByZero("1/0"),
    actions: [press("+")],
    expected: editing("1/0+"),
  },
  {
    name: "error: backspace edits the previous input",
    from: divideByZero("1/0"),
    actions: [backspace],
    expected: editing("1/"),
  },
  {
    name: "error: clear empties the input",
    from: parseError("(2", 2),
    actions: [clear],
    expected: initialState,
  },
  {
    name: "error: fixing the input then = gives a result",
    from: editing("(2"),
    actions: [equals, press(")"), equals],
    expected: result("(2)", 2),
  },
]

describe("reduce", () => {
  it.each(cases)("$name", ({ from, actions, expected }) => {
    expect(actions.reduce(reduce, from)).toEqual(expected)
  })
})

describe("preview", () => {
  it.each([
    { state: editing("2+3"), expected: "5" },
    { state: editing("0.1+0.2"), expected: "0.3" },
    { state: editing("2+"), expected: undefined },
    { state: editing("1/0"), expected: undefined },
    { state: editing(""), expected: undefined },
    { state: result("2+3", 5), expected: undefined },
  ])("$state.mode $state.input -> $expected", ({ state, expected }) => {
    expect(preview(state)).toBe(expected)
  })
})

describe("actionForKey", () => {
  it.each([
    { key: "7", expected: press("7") },
    { key: ".", expected: press(".") },
    { key: "*", expected: press("*") },
    { key: "/", expected: press("/") },
    { key: "(", expected: press("(") },
    { key: "Enter", expected: equals },
    { key: "=", expected: equals },
    { key: "Backspace", expected: backspace },
    { key: "Escape", expected: clear },
    { key: "d", expected: undefined },
    { key: "x", expected: undefined },
  ])("$key", ({ key, expected }) => {
    expect(actionForKey(key)).toEqual(expected)
  })
})
