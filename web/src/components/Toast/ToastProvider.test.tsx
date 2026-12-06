import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ToastProvider, useToast } from "./ToastProvider";

function Trigger() {
  const { showToast } = useToast();
  return (
    <>
      <button type="button" onClick={() => showToast({ message: "已更新設定。" })}>
        first
      </button>
      <button
        type="button"
        onClick={() => showToast({ message: "交易已刪除。", actionLabel: "復原" })}
      >
        second
      </button>
    </>
  );
}

describe("toasts", () => {
  it("shows one notice at a time, the newest replacing the last", async () => {
    render(
      <ToastProvider>
        <Trigger />
      </ToastProvider>,
    );
    act(() => fireEvent.click(screen.getByRole("button", { name: "first" })));
    expect(await screen.findByText("已更新設定。")).toBeInTheDocument();
    act(() => fireEvent.click(screen.getByRole("button", { name: "second" })));
    expect(await screen.findByText("交易已刪除。")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "復原" })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("已更新設定。")).toBeNull());
    expect(screen.getAllByRole("dialog", { name: "通知" })).toHaveLength(1);
  });
});
