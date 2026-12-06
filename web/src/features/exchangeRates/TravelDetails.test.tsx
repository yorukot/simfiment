import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Meta, Settings, Transaction } from "../../api/types";
import { ToastProvider } from "../../components/Toast/ToastProvider";
import { UIProvider } from "../../components/ui";
import { TransactionDetails } from "../transactions/TransactionDetails";

const settings: Settings = {
  currencyCode: "TWD",
  currencyExponent: 0,
  timezone: "Asia/Taipei",
  locale: "zh-TW",
  theme: "system",
  automaticLocationEnabled: false,
  travelCurrencyCode: "JPY",
};
const meta: Meta = {
  name: "Simfiment",
  version: "test",
  initialized: true,
  defaultLocale: "zh-TW",
  currencies: [
    { code: "TWD", exponent: 0 },
    { code: "JPY", exponent: 0 },
    { code: "USD", exponent: 2 },
  ],
};
const category = { id: 1, kind: "expense" as const, name: "飲食", iconKey: "food", sortOrder: 0 };
const transaction: Transaction = {
  id: 1,
  kind: "expense",
  amountMinor: 253,
  currencyCode: "TWD",
  category,
  title: "Ramen",
  occurredAt: "2026-12-06T04:31:00Z",
  occurredLocalDate: "2026-12-06",
  source: "manual",
  locationStatus: "none",
  createdAt: "2026-12-06T04:31:00Z",
  updatedAt: "2026-12-06T04:31:00Z",
  foreign: {
    amountMinor: 1200,
    currencyCode: "JPY",
    exponent: 0,
    rate: "0.2105",
    rateSource: "live",
    rateAsOf: "2026-12-06T00:02:31Z",
  },
};

function renderDetails() {
  const patches: Array<Record<string, unknown>> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/categories")) return Response.json({ data: [category] });
      if (url.includes("/exchange-rates"))
        return Response.json({
          data: {
            from: "JPY",
            to: "TWD",
            rate: "0.22",
            asOf: "2026-12-07T00:02:31Z",
            fetchedAt: "2026-12-07T01:00:00Z",
            stale: false,
            provider: "ExchangeRate-API",
          },
        });
      if (url === "/api/v1/transactions/1" && init?.method === "PATCH") {
        patches.push(JSON.parse(String(init.body)) as Record<string, unknown>);
        return Response.json({ data: transaction });
      }
      if (url === "/api/v1/transactions/1") return Response.json({ data: transaction });
      throw new Error(url);
    }),
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  client.setQueryData(["meta"], meta);
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/transactions/1"]}>
        <UIProvider>
          <ToastProvider>
            <Routes>
              <Route
                path="/transactions/:id"
                element={<TransactionDetails settings={settings} />}
              />
            </Routes>
          </ToastProvider>
        </UIProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return patches;
}

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("foreign transaction details", () => {
  it("shows the original amount and keeps the locked rate while editing", async () => {
    const patches = renderDetails();
    expect(await screen.findByText("外幣金額")).toBeVisible();
    expect(screen.getByText(/1 JPY = 0\.2105 TWD · 即時/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /編輯交易/ }));
    expect(screen.getByRole("textbox", { name: /匯率/ })).toHaveValue("0.2105");
    fireEvent.change(screen.getByRole("textbox", { name: /^金額/ }), {
      target: { value: "1500" },
    });
    expect(screen.getByText("≈ NT$ 316")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "儲存變更" }));
    await waitFor(() => expect(patches).toHaveLength(1));
    expect(patches[0]).toMatchObject({
      amountMinor: 316,
      foreign: {
        amountMinor: 1500,
        currencyCode: "JPY",
        rate: "0.2105",
        rateSource: "live",
        rateAsOf: "2026-12-06T00:02:31Z",
      },
    });
  });

  it("changes a foreign transaction back to the ledger currency", async () => {
    const user = userEvent.setup();
    const patches = renderDetails();
    await user.click(await screen.findByRole("button", { name: /編輯交易/ }));
    await user.click(screen.getByRole("button", { name: "幣別" }));
    await user.type(screen.getByRole("searchbox", { name: "搜尋幣別" }), "TWD");
    await user.click(screen.getByRole("option", { name: /TWD/ }));
    expect(screen.queryByRole("textbox", { name: /匯率/ })).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: /^金額/ }), {
      target: { value: "260" },
    });
    await user.click(screen.getByRole("button", { name: "儲存變更" }));
    await waitFor(() => expect(patches).toHaveLength(1));
    expect(patches[0]).toMatchObject({ amountMinor: 260, foreign: { currencyCode: "" } });
  });
});
