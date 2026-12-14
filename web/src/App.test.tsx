import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, expect, it } from "vitest"

import App from "@/App"

afterEach(cleanup)

function setup() {
  const user = userEvent.setup()
  render(<App />)
  return user
}

async function click(
  user: ReturnType<typeof userEvent.setup>,
  names: string[]
) {
  for (const name of names) {
    await user.click(screen.getByRole("button", { name }))
  }
}

const status = () => screen.getByRole("status").textContent

it("clicking 2 + 3 × 4 = shows 14", async () => {
  const user = setup()
  await click(user, ["2", "plus", "3", "times", "4", "equals"])
  expect(screen.getByText("2+3×4")).toBeTruthy()
  expect(status()).toBe("14")
})

it("typing 1/0 and Enter shows the divide-by-zero message", async () => {
  const user = setup()
  await user.keyboard("1/0{Enter}")
  expect(screen.getByText("1÷0")).toBeTruthy()
  expect(status()).toBe("Cannot divide by zero")
})

it("typing (2 and Enter shows a parse error with a caret under the end", async () => {
  const user = setup()
  await user.keyboard("(2{Enter}")
  expect(status()).toBe("Expected ')'")
  expect(
    screen.getByText("^", { exact: false }).textContent?.indexOf("^")
  ).toBe(2)
})

it("shows a live preview while the input evaluates, and none when it does not", async () => {
  const user = setup()
  await user.keyboard("12*12")
  expect(screen.getByText("144")).toBeTruthy()
  await user.keyboard("+")
  expect(screen.queryByText("144")).toBeNull()
  expect(status()).toBe("")
})

it("Enter after clicking a key evaluates instead of pressing that key again", async () => {
  const user = setup()
  await click(user, ["7"])
  await user.keyboard("{Enter}")
  expect(screen.getByText("7", { selector: "div" })).toBeTruthy()
  expect(status()).toBe("7")
})

it("ignores keys pressed with Control, and Escape clears", async () => {
  const user = setup()
  await user.keyboard("5{Control>}6{/Control}")
  expect(screen.getByText("5", { selector: "div" })).toBeTruthy()
  await user.keyboard("{Escape}")
  expect(screen.getByText("0", { selector: "div" })).toBeTruthy()
})
