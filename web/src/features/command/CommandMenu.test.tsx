import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Settings } from "../../api/types";
import { ToastProvider } from "../../components/Toast/ToastProvider";
import { CommandMenu } from "./CommandMenu";

const settings: Settings = {
  currencyCode: "TWD",
  currencyExponent: 0,
  timezone: "Asia/Taipei",
  locale: "zh-TW",
  theme: "system",
  automaticLocationEnabled: false,
};
const categories = [
  { id: 1, kind: "expense", name: "飲食", iconKey: "food", sortOrder: 0 },
  { id: 2, kind: "expense", name: "交通", iconKey: "transport", sortOrder: 1 },
];

function renderMenu(onOpenChange = vi.fn(), onRecordForm = vi.fn()) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ToastProvider>
          <CommandMenu
            open
            onOpenChange={onOpenChange}
            settings={settings}
            onRecordForm={onRecordForm}
          />
        </ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { onOpenChange, onRecordForm };
}

afterEach(() => vi.unstubAllGlobals());

describe("CommandMenu", () => {
  it("records “item amount #category” on enter without opening the form", async () => {
    const bodies: Array<Record<string, unknown>> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/categories")) return Response.json({ data: categories });
        if (url.includes("/recurring-occurrences")) return Response.json({ data: [] });
        if (url.includes("/budgets?"))
          return Response.json({ data: { month: "2026-12", currencyCode: "TWD", items: [] } });
        if (url.startsWith("/api/v1/transactions?q=")) return Response.json({ data: [] });
        if (url === "/api/v1/transactions" && init?.method === "POST") {
          const body = JSON.parse(String(init.body)) as Record<string, unknown>;
          bodies.push(body);
          return Response.json({
            data: { ...body, id: 9, category: categories[0], locationStatus: "none" },
          });
        }
        throw new Error(url);
      }),
    );
    const { onOpenChange, onRecordForm } = renderMenu();
    const input = await screen.findByRole("combobox", { name: "輸入指令或直接記帳" });
    fireEvent.change(input, { target: { value: "牛肉麵 180 #飲食" } });
    const option = await screen.findByRole("option", { name: /記一筆支出.*牛肉麵 · 飲食/ });
    expect(option).toHaveAttribute("aria-selected", "true");
    expect(option).toHaveTextContent("−NT$ 180");
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toMatchObject({
      kind: "expense",
      amountMinor: 180,
      categoryId: 1,
      title: "牛肉麵",
      locationIntent: "none",
    });
    expect(typeof bodies[0]?.clientRequestId).toBe("string");
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(onRecordForm).not.toHaveBeenCalled();
  });

  it("completes a category with tab and falls back to the form without an amount", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/categories")) return Response.json({ data: categories });
        if (url.includes("/recurring-occurrences")) return Response.json({ data: [] });
        if (url.includes("/budgets?"))
          return Response.json({ data: { month: "2026-12", currencyCode: "TWD", items: [] } });
        if (url.startsWith("/api/v1/transactions?q=")) return Response.json({ data: [] });
        throw new Error(url);
      }),
    );
    const { onRecordForm } = renderMenu();
    const input = await screen.findByRole("combobox", { name: "輸入指令或直接記帳" });
    await screen.findByRole("option", { name: /開啟完整表單/ });
    fireEvent.change(input, { target: { value: "公車 #交" } });
    await screen.findByRole("option", { name: /記一筆支出.*加上金額/ });
    fireEvent.keyDown(input, { key: "Tab" });
    expect(input).toHaveValue("公車 #交通");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onRecordForm).toHaveBeenCalledTimes(1);
  });
});
