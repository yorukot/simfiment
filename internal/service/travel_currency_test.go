package service

import (
	"context"
	"errors"
	"testing"
	"time"

	"simfiment/internal/domain"
	"simfiment/internal/exchangerate"
)

type stubRateFetcher struct {
	table exchangerate.Table
	err   error
}

func (f stubRateFetcher) Fetch(context.Context, string) (exchangerate.Table, error) {
	return f.table, f.err
}

func domainErrorCode(t *testing.T, err error) (*domain.Error, string) {
	t.Helper()
	var domainErr *domain.Error
	if !errors.As(err, &domainErr) {
		t.Fatalf("expected domain error, got %v", err)
	}
	return domainErr, domainErr.Code
}

func TestForeignTransactionLocksConvertedAmount(t *testing.T) {
	now := time.Date(2026, 12, 6, 3, 0, 0, 0, time.UTC)
	svc, closeDB := newTestService(t, now)
	defer closeDB()
	ctx := context.Background()
	categories, _ := svc.ListCategories(ctx, "expense", false)
	asOf := now.Add(-3 * time.Hour)
	input := TransactionInput{ClientRequestID: "foreign-ramen-entry", Kind: "expense", CategoryID: categories[0].ID,
		Title: "Ramen", OccurredAt: now, LocationIntent: "none",
		Foreign: &ForeignAmountInput{AmountMinor: 1200, CurrencyCode: "jpy", Rate: "0.2105",
			RateSource: domain.RateSourceLive, RateAsOf: &asOf}}
	created, err := svc.CreateTransaction(ctx, input)
	if err != nil {
		t.Fatal(err)
	}
	if created.AmountMinor != 253 || created.CurrencyCode != "TWD" || created.Foreign == nil {
		t.Fatalf("created = %+v", created)
	}
	foreign := created.Foreign
	if foreign.AmountMinor != 1200 || foreign.CurrencyCode != "JPY" || foreign.Exponent != 0 ||
		foreign.Rate != "0.2105" || foreign.RateSource != "live" || foreign.RateAsOf == nil || !foreign.RateAsOf.Equal(asOf) {
		t.Fatalf("foreign = %+v", foreign)
	}

	retried, err := svc.CreateTransaction(ctx, input)
	if err != nil || retried.ID != created.ID {
		t.Fatalf("retry = %d, %v", retried.ID, err)
	}
	changed := input
	changedForeign := *input.Foreign
	changedForeign.Rate = "0.22"
	changed.Foreign = &changedForeign
	if _, err := svc.CreateTransaction(ctx, changed); err == nil {
		t.Fatal("different rate reused the request id")
	} else if _, code := domainErrorCode(t, err); code != "idempotency_conflict" {
		t.Fatalf("code = %s", code)
	}

	invalid := TransactionInput{ClientRequestID: "foreign-invalid-entry", Kind: "expense", CategoryID: categories[0].ID,
		OccurredAt: now, LocationIntent: "none",
		Foreign: &ForeignAmountInput{AmountMinor: 100, CurrencyCode: "TWD", Rate: "1e-3", RateSource: "guess"}}
	_, err = svc.CreateTransaction(ctx, invalid)
	domainErr, _ := domainErrorCode(t, err)
	for _, field := range []string{"foreign.currencyCode", "foreign.rate", "foreign.rateSource"} {
		if domainErr.Fields[field] == "" {
			t.Fatalf("missing %s error: %+v", field, domainErr.Fields)
		}
	}
	if _, ok := domainErr.Fields["amountMinor"]; ok {
		t.Fatalf("derived amount error leaked: %+v", domainErr.Fields)
	}
	tiny := invalid
	tiny.ClientRequestID = "foreign-tiny-entry"
	tiny.Foreign = &ForeignAmountInput{AmountMinor: 1, CurrencyCode: "JPY", Rate: "0.2", RateSource: "manual"}
	_, err = svc.CreateTransaction(ctx, tiny)
	if domainErr, _ := domainErrorCode(t, err); domainErr.Fields["foreign.amountMinor"] == "" {
		t.Fatalf("tiny conversion accepted: %+v", domainErr.Fields)
	}

	update := TransactionUpdate{Kind: "expense", AmountMinor: 999, CategoryID: categories[0].ID,
		Title: "Ramen dinner", OccurredAt: now}
	kept, err := svc.UpdateTransaction(ctx, created.ID, update)
	if err != nil || kept.AmountMinor != 253 || kept.Foreign == nil || kept.Foreign.Rate != "0.2105" || kept.Title != "Ramen dinner" {
		t.Fatalf("preserved update = %+v, %v", kept, err)
	}
	update.Foreign = &ForeignAmountInput{AmountMinor: 1500, CurrencyCode: "JPY", Rate: "0.2", RateSource: "manual"}
	replaced, err := svc.UpdateTransaction(ctx, created.ID, update)
	if err != nil || replaced.AmountMinor != 300 || replaced.Foreign.RateSource != "manual" || replaced.Foreign.RateAsOf != nil {
		t.Fatalf("replaced update = %+v, %v", replaced, err)
	}
	update.Foreign = &ForeignAmountInput{AmountMinor: 1050, CurrencyCode: "USD", Rate: "32.5", RateSource: "manual"}
	switched, err := svc.UpdateTransaction(ctx, created.ID, update)
	if err != nil || switched.AmountMinor != 341 || switched.Foreign.CurrencyCode != "USD" || switched.Foreign.Exponent != 2 {
		t.Fatalf("switched update = %+v, %v", switched, err)
	}
	update.Foreign = &ForeignAmountInput{}
	update.AmountMinor = 400
	cleared, err := svc.UpdateTransaction(ctx, created.ID, update)
	if err != nil || cleared.AmountMinor != 400 || cleared.Foreign != nil {
		t.Fatalf("cleared update = %+v, %v", cleared, err)
	}
}

func TestTravelCurrencySettingAndLedgerCurrencyChange(t *testing.T) {
	now := time.Date(2026, 12, 6, 3, 0, 0, 0, time.UTC)
	svc, closeDB := newTestService(t, now)
	defer closeDB()
	ctx := context.Background()
	settings, err := svc.UpdateSettings(ctx, SettingsUpdate{TravelCurrencyCode: pointer(" jpy ")})
	if err != nil || settings.TravelCurrencyCode != "JPY" {
		t.Fatalf("travel = %+v, %v", settings, err)
	}
	for _, code := range []string{"TWD", "XXX"} {
		_, err := svc.UpdateSettings(ctx, SettingsUpdate{TravelCurrencyCode: pointer(code)})
		if domainErr, _ := domainErrorCode(t, err); domainErr.Fields["travelCurrencyCode"] == "" {
			t.Fatalf("travel %s accepted: %+v", code, domainErr)
		}
	}
	categories, _ := svc.ListCategories(ctx, "expense", false)
	create := func(id, currency, rate string, amount int64) domain.Transaction {
		t.Helper()
		item, err := svc.CreateTransaction(ctx, TransactionInput{ClientRequestID: id, Kind: "expense",
			CategoryID: categories[0].ID, OccurredAt: now, LocationIntent: "none",
			Foreign: &ForeignAmountInput{AmountMinor: amount, CurrencyCode: currency, Rate: rate, RateSource: "manual"}})
		if err != nil {
			t.Fatal(err)
		}
		return item
	}
	yen := create("travel-yen-entry", "JPY", "0.21", 1000)
	dollars := create("travel-usd-entry", "USD", "32", 500)

	settings, err = svc.UpdateSettings(ctx, SettingsUpdate{CurrencyCode: pointer("JPY"), ConfirmCurrencyChange: true})
	if err != nil || settings.TravelCurrencyCode != "" {
		t.Fatalf("ledger change kept travel currency: %+v, %v", settings, err)
	}
	yenAfter, _ := svc.GetTransaction(ctx, yen.ID)
	if yenAfter.Foreign != nil || yenAfter.AmountMinor != 210 || yenAfter.CurrencyCode != "JPY" {
		t.Fatalf("same-currency foreign amount kept: %+v", yenAfter)
	}
	dollarsAfter, _ := svc.GetTransaction(ctx, dollars.ID)
	if dollarsAfter.Foreign == nil || dollarsAfter.Foreign.Rate != "32" || dollarsAfter.AmountMinor != 160 {
		t.Fatalf("other foreign amount changed: %+v", dollarsAfter)
	}
	settings, err = svc.UpdateSettings(ctx, SettingsUpdate{TravelCurrencyCode: pointer("")})
	if err != nil || settings.TravelCurrencyCode != "" {
		t.Fatalf("travel off = %+v, %v", settings, err)
	}
}

func TestExchangeRateQuote(t *testing.T) {
	now := time.Date(2026, 12, 6, 3, 0, 0, 0, time.UTC)
	svc, closeDB := newTestService(t, now)
	defer closeDB()
	ctx := context.Background()
	if _, err := svc.ExchangeRate(ctx, "JPY"); err == nil {
		t.Fatal("disabled rates returned a quote")
	} else if domainErr, code := domainErrorCode(t, err); code != "exchange_rate_unavailable" || domainErr.Status != 503 {
		t.Fatalf("disabled error = %+v", domainErr)
	}
	svc.rates = exchangerate.NewCache(stubRateFetcher{table: exchangerate.Table{Base: "JPY",
		Rates: map[string]string{"TWD": "0.210517"}, AsOf: now.Add(-time.Hour), NextUpdate: now.Add(time.Hour),
		Provider: exchangerate.ProviderName}}, svc.clock)
	quote, err := svc.ExchangeRate(ctx, "jpy")
	if err != nil {
		t.Fatal(err)
	}
	if quote.From != "JPY" || quote.To != "TWD" || quote.Rate != "0.210517" || quote.Stale || !quote.FetchedAt.Equal(now) {
		t.Fatalf("quote = %+v", quote)
	}
	for _, code := range []string{"TWD", "XXX", ""} {
		_, err := svc.ExchangeRate(ctx, code)
		if domainErr, _ := domainErrorCode(t, err); domainErr.Fields["from"] == "" {
			t.Fatalf("from %q accepted: %+v", code, domainErr)
		}
	}
	svc.rates = exchangerate.NewCache(stubRateFetcher{err: errors.New("offline")}, svc.clock)
	if _, err := svc.ExchangeRate(ctx, "JPY"); err == nil {
		t.Fatal("failed provider returned a quote")
	} else if _, code := domainErrorCode(t, err); code != "exchange_rate_unavailable" {
		t.Fatalf("code = %s", code)
	}
}
