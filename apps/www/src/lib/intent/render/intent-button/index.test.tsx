/**
 * @vitest-environment jsdom
 */

import { failed, idle, succeeded, working } from "@some-ui/intent-kit"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { IntentButton } from "."

afterEach(() => {
  cleanup()
})

describe("IntentButton", () => {
  it("idle: renders the idle label, enabled, and calls onPress", () => {
    const onPress = vi.fn()
    render(
      <IntentButton
        state={idle()}
        onPress={onPress}
        idleLabel="Save"
        workingLabel="Saving..."
      />
    )

    const button = screen.getByRole("button", { name: "Save" })
    expect(button.hasAttribute("disabled")).toBe(false)
    fireEvent.click(button)
    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it("working: disables and swaps the label, and no failure affordance is present", () => {
    render(
      <IntentButton
        state={working()}
        onPress={vi.fn()}
        idleLabel="Save"
        workingLabel="Saving..."
      />
    )

    const button = screen.getByRole("button", { name: "Saving..." })
    expect(button.hasAttribute("disabled")).toBe(true)
    expect(screen.queryByRole("alert")).toBeNull()
  })

  it("working with a step: workingStepLabel wins over the plain workingLabel", () => {
    render(
      <IntentButton
        state={working<never, "create" | "activate">("activate")}
        onPress={vi.fn()}
        idleLabel="Save & Play"
        workingLabel="Working..."
        workingStepLabel={(step) =>
          step === "create"
            ? "Saving..."
            : step === "activate"
              ? "Starting..."
              : undefined
        }
      />
    )

    expect(screen.getByRole("button", { name: "Starting..." })).toBeTruthy()
  })

  it("succeeded: re-enables to the idle label by default, still calls onPress (resubmittable)", () => {
    const onPress = vi.fn()
    render(
      <IntentButton
        state={succeeded("ok")}
        onPress={onPress}
        idleLabel="Save"
        workingLabel="Saving..."
      />
    )

    const button = screen.getByRole("button", { name: "Save" })
    expect(button.hasAttribute("disabled")).toBe(false)
    fireEvent.click(button)
    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it("failed and retryable: replaces the original action with one Try again control, and tells onRetry", () => {
    const retry = vi.fn()
    const onRetry = vi.fn()
    render(
      <IntentButton
        state={failed(
          {
            kind: "unreachable",
            retryable: true,
            summary: "Server unreachable",
            cause: null,
          },
          retry
        )}
        onPress={vi.fn()}
        onRetry={onRetry}
        idleLabel="Save"
        workingLabel="Saving..."
      />
    )

    expect(screen.queryByRole("button", { name: "Save" })).toBeNull()
    const alert = screen.getByRole("alert")
    expect(alert.textContent).toContain("Server unreachable")

    fireEvent.click(screen.getByRole("button", { name: "Try again" }))
    expect(retry).toHaveBeenCalledTimes(1)
    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it("failed, not retryable, resubmission not blocked: no retry control, but the original action still works", () => {
    const onPress = vi.fn()
    render(
      <IntentButton
        state={failed(
          {
            kind: "unavailable",
            retryable: false,
            summary: "This feature isn't available on this deployment.",
            cause: null,
          },
          vi.fn()
        )}
        onPress={onPress}
        idleLabel="Enable"
        workingLabel="Enabling..."
      />
    )

    expect(screen.getByRole("alert").textContent).toContain(
      "This feature isn't available on this deployment."
    )
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull()
    const button = screen.getByRole("button", { name: "Enable" })
    // This deployment lacking the feature never blocks resubmission - the
    // request definitely never took effect, so trying again (harmless,
    // if futile) is safe. Only `blocksResubmission: true` disables outright
    // - see the next test and this file's own header.
    expect(button.hasAttribute("disabled")).toBe(false)
    fireEvent.click(button)
    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it("failed, not retryable, resubmission blocked: no retry control, and the original action is disabled rather than resubmittable", () => {
    const onPress = vi.fn()
    render(
      <IntentButton
        state={failed(
          {
            kind: "unreachable",
            retryable: false,
            blocksResubmission: true,
            summary:
              "The study server didn't respond in time. It may have completed the request anyway - check before trying again.",
            cause: null,
          },
          vi.fn()
        )}
        onPress={onPress}
        idleLabel="Save & Play"
        workingLabel="Saving..."
      />
    )

    expect(screen.getByRole("alert").textContent).toContain(
      "It may have completed the request anyway"
    )
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull()
    const button = screen.getByRole("button", { name: "Save & Play" })
    // Disabled outright, not a fallback to onPress: the previous outcome is
    // unknown, so even a new attempt risks a duplicate write.
    expect(button.hasAttribute("disabled")).toBe(true)
    fireEvent.click(button)
    expect(onPress).not.toHaveBeenCalled()
  })

  it("composes an external disabled condition (e.g. a form's isDirty gate) with the intent's own state", () => {
    render(
      <IntentButton
        state={idle()}
        onPress={vi.fn()}
        idleLabel="Save"
        workingLabel="Saving..."
        disabled
      />
    )

    expect(
      screen.getByRole("button", { name: "Save" }).hasAttribute("disabled")
    ).toBe(true)
  })

  describe("wait (WT1, C2456)", () => {
    it("says nothing over the screen without wait, as before", () => {
      render(
        <IntentButton
          state={working()}
          onPress={vi.fn()}
          idleLabel="Pair"
          workingLabel="Pairing..."
        />
      )
      expect(screen.queryByRole("status")).toBeNull()
    })

    it("says the working words while working, with Not now that lets go", () => {
      const letGo = vi.fn()
      render(
        <IntentButton
          state={working()}
          onPress={vi.fn()}
          idleLabel="Pair"
          workingLabel="Pairing..."
          wait={{ letGo }}
        />
      )
      expect(screen.getByRole("status").textContent).toContain("Pairing...")
      fireEvent.click(screen.getByRole("button", { name: "Not now" }))
      expect(letGo).toHaveBeenCalledTimes(1)
    })

    it("says the call site's wait words over the screen, the button keeping its own (HS1, SHR1)", () => {
      render(
        <IntentButton
          state={working()}
          onPress={vi.fn()}
          idleLabel="Share"
          workingLabel="Sharing..."
          wait={{
            letGo: vi.fn(),
            said: "Waiting for the earlier share sheet to close…",
          }}
        />
      )
      expect(screen.getByRole("status").textContent).toContain(
        "Waiting for the earlier share sheet to close…"
      )
      expect(
        screen
          .getAllByRole("button")
          .some((b) => b.textContent === "Sharing...")
      ).toBe(true)
    })

    it("names the way out in the call site's words", () => {
      render(
        <IntentButton
          state={working()}
          onPress={vi.fn()}
          idleLabel="Sign out"
          workingLabel="Signing out..."
          wait={{ letGo: vi.fn(), letGoLabel: "Don't wait for home" }}
        />
      )
      expect(
        screen.getByRole("button", { name: "Don't wait for home" })
      ).toBeTruthy()
    })

    it("says a brief wait with no way out", () => {
      render(
        <IntentButton
          state={working()}
          onPress={vi.fn()}
          idleLabel="Copy"
          workingLabel="Copying..."
          wait={{ briefMs: 5_000 }}
        />
      )
      expect(screen.getByRole("status").textContent).toContain("Copying...")
      expect(screen.queryByRole("button", { name: "Not now" })).toBeNull()
    })

    it("refuses a brief wait longer than BRIEF_WAIT_MS", () => {
      vi.spyOn(console, "error").mockImplementation(() => undefined)
      expect(() =>
        render(
          <IntentButton
            state={working()}
            onPress={vi.fn()}
            idleLabel="Pair"
            workingLabel="Pairing..."
            wait={{ briefMs: 21_000 }}
          />
        )
      ).toThrow(RangeError)
    })

    it("says nothing once the wait ends", () => {
      for (const state of [idle(), succeeded(null)]) {
        render(
          <IntentButton
            state={state}
            onPress={vi.fn()}
            idleLabel="Pair"
            workingLabel="Pairing..."
            wait={{ letGo: vi.fn() }}
          />
        )
        expect(screen.queryByRole("status")).toBeNull()
        cleanup()
      }
    })
  })
})
