import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ExchangeRate, Meta, Settings, Transaction } from "../../api/types";
import { ToastProvider } from "../../components/Toast/ToastProvider";
import { UIProvider } from "../../components/ui";
import { TransactionRow } from "../transactions/TransactionRow";
import { TransactionEntry } from "../transactions/TransactionEntry";
import { writeCachedRate } from "./rateCache";

const settings: Settings = {
  currencyCode: "TWD",
  currencyExponent: 0,
  timezone: "Asia/Taipei",
  locale: "zh-TW",
  theme: "system",
  automaticLocationEnabled: false,
  travelCurrencyCode: "",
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
const category = { id: 1, kind: "expense", name: "飲食", iconKey: "food", sortOrder: 0 };
const yenRate: ExchangeRate = {
  from: "JPY",
  to: "TWD",
  rate: "0.2105",
  asOf: "2026-12-06T00:02:31Z",
  fetchedAt: "2026-12-06T01:00:00Z",
  stale: false,
  provider: "ExchangeRate-API",
};

function renderEntry(overrides: Partial<Settings> = {}) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  client.setQueryData(["meta"], meta);
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <UIProvider>
          <ToastProvider>
            <TransactionEntry
              inline
              open
              settings={{ ...settings, ...overrides }}
              onClose={() => {}}
            />
          </ToastProvider>
        </UIProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function stubApi(rates: (url: string) => Response | Promise<Response>) {
  const bodies: Array<Record<string, unknown>> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/categories")) return Response.json({ data: [category] });
      if (url.includes("/budgets?"))
        return Response.json({ data: { month: "2026-12", currencyCode: "TWD", items: [] } });
      if (url.includes("/exchange-rates")) return rates(url);
      if (url === "/api/v1/transactions") {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        bodies.push(body);
        if (bodies.length === 1)
          return Response.json(
            { error: { code: "temporary", message: "Please retry" } },
            { status: 503 },
          );
        return Response.json({ data: { ...body, id: bodies.length, locationStatus: "none" } });
      }
      throw new Error(url);
    }),
  );
  return bodies;
}

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("travel currency entry", () => {
  it("defaults to the travel currency and locks the live rate into the saved entry", async () => {
    const bodies = stubApi(() => Response.json({ data: yenRate }));
    renderEntry({ travelCurrencyCode: "JPY" });
    expect(screen.getByRole("button", { name: /幣別：.*JPY/ })).toBeVisible();
    fireEvent.change(screen.getByRole("textbox", { name: /金額/ }), {
      target: { value: "1200" },
    });
    expect(await screen.findByText("≈ NT$ 253")).toBeVisible();
    expect(screen.getByRole("button", { name: /調整匯率/ })).toHaveTextContent(
      "1 JPY = 0.2105 TWD",
    );
    fireEvent.click(await screen.findByRole("button", { name: "飲食" }));
    fireEvent.click(screen.getByRole("button", { name: /儲存支出/ }));
    await screen.findByText("Please retry");
    fireEvent.click(screen.getByRole("button", { name: /儲存支出/ }));
    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies[1]).toEqual(bodies[0]);
    expect(bodies[0]).toMatchObject({
      amountMinor: 253,
      foreign: {
        amountMinor: 1200,
        currencyCode: "JPY",
        rate: "0.2105",
        rateSource: "live",
        rateAsOf: yenRate.asOf,
      },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: /幣別：.*JPY/ })).toBeVisible());
  });

  it("switches one entry to another currency with a manual rate when no live rate exists", async () => {
    const user = userEvent.setup();
    const bodies = stubApi(() =>
      Response.json(
        { error: { code: "exchange_rate_unavailable", message: "unavailable" } },
        { status: 503 },
      ),
    );
    renderEntry();
    // The form focuses the amount shortly after opening; let that settle before using the picker.
    await waitFor(() => expect(screen.getByRole("textbox", { name: /金額/ })).toHaveFocus());
    await user.click(screen.getByRole("button", { name: /幣別：.*TWD/ }));
    await user.type(screen.getByRole("searchbox", { name: "搜尋幣別" }), "USD");
    await user.click(screen.getByRole("option", { name: /USD/ }));
    const rate = await screen.findByRole("textbox", { name: "匯率（1 USD 等於多少 TWD）" });
    fireEvent.change(rate, { target: { value: "32.5" } });
    fireEvent.change(screen.getByRole("textbox", { name: /金額/ }), {
      target: { value: "10.5" },
    });
    expect(await screen.findByText("≈ NT$ 341")).toBeVisible();
    expect(screen.getByText("手動")).toBeVisible();
    fireEvent.click(await screen.findByRole("button", { name: "飲食" }));
    fireEvent.click(screen.getByRole("button", { name: /儲存支出/ }));
    await screen.findByText("Please retry");
    fireEvent.click(screen.getByRole("button", { name: /儲存支出/ }));
    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies[1]).toMatchObject({
      amountMinor: 341,
      foreign: { amountMinor: 1050, currencyCode: "USD", rate: "32.5", rateSource: "manual" },
    });
    expect(bodies[1]?.foreign).not.toHaveProperty("rateAsOf");
    await waitFor(() => expect(screen.getByRole("button", { name: /幣別：.*TWD/ })).toBeVisible());
  });

  it("uses the rate cached on this device while offline", async () => {
    writeCachedRate(yenRate);
    stubApi(() => Promise.reject(new TypeError("offline")));
    renderEntry({ travelCurrencyCode: "JPY" });
    fireEvent.change(screen.getByRole("textbox", { name: /金額/ }), {
      target: { value: "1000" },
    });
    expect(await screen.findByText("≈ NT$ 211")).toBeVisible();
    expect(await screen.findByText(/使用 .* 的匯率/)).toBeVisible();
  });
});

describe("transaction row", () => {
  it("shows the original foreign amount beside the ledger amount", () => {
    const transaction: Transaction = {
      id: 1,
      kind: "expense",
      amountMinor: 253,
      currencyCode: "TWD",
      category: { id: 1, kind: "expense", name: "飲食", iconKey: "food", sortOrder: 0 },
      title: "",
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
      },
    };
    render(
      <MemoryRouter>
        <TransactionRow transaction={transaction} />
      </MemoryRouter>,
    );
    expect(screen.getByText(/12:31 · ￥1,200|12:31 · ¥1,200/)).toBeVisible();
    expect(screen.getByText("−253")).toBeVisible();
  });
});
