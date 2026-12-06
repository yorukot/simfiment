package service

import (
	"context"
	"net/http"
	"strings"
	"time"

	"simfiment/internal/domain"
)

// ForeignAmountInput is an amount entered in a currency other than the
// installation currency, with the rate the client chose to lock in.
type ForeignAmountInput struct {
	AmountMinor  int64      `json:"amountMinor"`
	CurrencyCode string     `json:"currencyCode"`
	Rate         string     `json:"rate"`
	RateSource   string     `json:"rateSource"`
	RateAsOf     *time.Time `json:"rateAsOf,omitempty"`
}

// ExchangeRate quotes one unit of from in the installation currency.
func (s *Service) ExchangeRate(ctx context.Context, from string) (domain.ExchangeRate, error) {
	settings, err := s.store.GetSettings(ctx)
	if err != nil {
		return domain.ExchangeRate{}, internal("load exchange-rate settings", err)
	}
	currency, supported := domain.Currency(from)
	if !supported || currency.Code == settings.CurrencyCode {
		return domain.ExchangeRate{}, domain.ValidationError(map[string]string{
			"from": "請選擇帳本幣別以外的支援幣別。",
		})
	}
	if s.rates == nil {
		return domain.ExchangeRate{}, rateUnavailable()
	}
	quote, err := s.rates.Rate(ctx, currency.Code, settings.CurrencyCode)
	if err != nil {
		return domain.ExchangeRate{}, rateUnavailable()
	}
	return domain.ExchangeRate{From: currency.Code, To: settings.CurrencyCode, Rate: quote.Rate,
		AsOf: quote.AsOf, FetchedAt: quote.FetchedAt, Stale: quote.Stale, Provider: quote.Provider}, nil
}

func rateUnavailable() error {
	return domain.NewError(http.StatusServiceUnavailable, "exchange_rate_unavailable", "目前無法取得匯率，請手動輸入匯率。")
}

// normalizeForeign validates a foreign amount and converts it into the
// installation currency. It returns nil when input is nil or explicitly clears
// the foreign amount with an empty currency code.
func normalizeForeign(input *ForeignAmountInput, settings domain.Settings, now time.Time,
	fields map[string]string) (*domain.ForeignAmount, int64) {
	if input == nil || strings.TrimSpace(input.CurrencyCode) == "" {
		return nil, 0
	}
	currency, supported := domain.Currency(input.CurrencyCode)
	if !supported || currency.Code == settings.CurrencyCode {
		fields["foreign.currencyCode"] = "請選擇帳本幣別以外的支援幣別。"
	}
	if input.AmountMinor < 1 || input.AmountMinor > domain.MaxAmountMinor {
		fields["foreign.amountMinor"] = "金額必須大於零且不得超過上限。"
	}
	if _, _, ok := domain.ParseRate(input.Rate); !ok {
		fields["foreign.rate"] = "匯率必須是大於零的數字，最多 12 位小數。"
	}
	if input.RateSource != domain.RateSourceLive && input.RateSource != domain.RateSourceManual {
		fields["foreign.rateSource"] = "匯率來源必須是 live 或 manual。"
	}
	if input.RateAsOf != nil && (input.RateAsOf.IsZero() || input.RateAsOf.After(now.Add(5*time.Minute))) {
		fields["foreign.rateAsOf"] = "匯率時間無效。"
	}
	if len(fields) > 0 {
		return nil, 0
	}
	converted, err := domain.ConvertMinor(input.AmountMinor, currency.Exponent, input.Rate, settings.CurrencyExponent)
	if err != nil {
		fields["foreign.amountMinor"] = "換算後的金額必須大於零且不得超過上限。"
		return nil, 0
	}
	out := &domain.ForeignAmount{AmountMinor: input.AmountMinor, CurrencyCode: currency.Code,
		Exponent: currency.Exponent, Rate: input.Rate, RateSource: input.RateSource}
	if input.RateAsOf != nil {
		value := input.RateAsOf.UTC()
		out.RateAsOf = &value
	}
	return out, converted
}

// reconvertStoredForeign recomputes the installation amount of a stored
// foreign amount, keeping the rate that was locked in when it was entered.
func reconvertStoredForeign(foreign *domain.ForeignAmount, settings domain.Settings) (int64, bool) {
	if foreign == nil || foreign.CurrencyCode == settings.CurrencyCode {
		return 0, false
	}
	currency, ok := domain.Currency(foreign.CurrencyCode)
	if !ok {
		return 0, false
	}
	converted, err := domain.ConvertMinor(foreign.AmountMinor, currency.Exponent, foreign.Rate, settings.CurrencyExponent)
	return converted, err == nil
}
