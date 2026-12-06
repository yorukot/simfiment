// Package exchangerate fetches and caches currency exchange rates from an
// external provider. Only ISO currency codes are sent to the provider.
package exchangerate

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// ProviderName identifies the default provider in API responses and attribution.
const ProviderName = "ExchangeRate-API"

const (
	requestTimeout = 5 * time.Second
	maxBodyBytes   = 1 << 20
)

// Table contains every rate quoted against one base currency.
type Table struct {
	Base       string
	Rates      map[string]string
	AsOf       time.Time
	NextUpdate time.Time
	Provider   string
}

// Fetcher loads the latest rate table for a base currency.
type Fetcher interface {
	Fetch(ctx context.Context, base string) (Table, error)
}

// Client fetches rate tables from an ExchangeRate-API compatible endpoint.
type Client struct {
	baseURL string
	http    *http.Client
}

// NewClient creates a provider client; the base currency code is appended to baseURL.
func NewClient(baseURL string) *Client {
	if !strings.HasSuffix(baseURL, "/") {
		baseURL += "/"
	}
	return &Client{baseURL: baseURL, http: &http.Client{Timeout: requestTimeout}}
}

type latestResponse struct {
	Result             string                 `json:"result"`
	ErrorType          string                 `json:"error-type"`
	BaseCode           string                 `json:"base_code"`
	TimeLastUpdateUnix int64                  `json:"time_last_update_unix"`
	TimeNextUpdateUnix int64                  `json:"time_next_update_unix"`
	Rates              map[string]json.Number `json:"rates"`
}

// Fetch loads the latest rates quoted against base.
func (c *Client) Fetch(ctx context.Context, base string) (Table, error) {
	ctx, cancel := context.WithTimeout(ctx, requestTimeout)
	defer cancel()
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, c.baseURL+url.PathEscape(base), nil)
	if err != nil {
		return Table{}, fmt.Errorf("build exchange-rate request: %w", err)
	}
	request.Header.Set("Accept", "application/json")
	request.Header.Set("User-Agent", "simfiment")
	response, err := c.http.Do(request)
	if err != nil {
		return Table{}, fmt.Errorf("fetch exchange rates: %w", err)
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		_, _ = io.Copy(io.Discard, io.LimitReader(response.Body, maxBodyBytes))
		return Table{}, fmt.Errorf("fetch exchange rates: provider returned HTTP %d", response.StatusCode)
	}
	decoder := json.NewDecoder(io.LimitReader(response.Body, maxBodyBytes))
	decoder.UseNumber()
	var payload latestResponse
	if err := decoder.Decode(&payload); err != nil {
		return Table{}, fmt.Errorf("decode exchange rates: %w", err)
	}
	if payload.Result != "success" {
		return Table{}, fmt.Errorf("exchange-rate provider error: %s", payload.ErrorType)
	}
	if !strings.EqualFold(payload.BaseCode, base) {
		return Table{}, fmt.Errorf("exchange-rate provider returned base %q for %q", payload.BaseCode, base)
	}
	if len(payload.Rates) == 0 || payload.TimeLastUpdateUnix <= 0 {
		return Table{}, errors.New("exchange-rate provider returned an incomplete table")
	}
	rates := make(map[string]string, len(payload.Rates))
	for code, value := range payload.Rates {
		rates[strings.ToUpper(code)] = value.String()
	}
	table := Table{
		Base: strings.ToUpper(payload.BaseCode), Rates: rates,
		AsOf:     time.Unix(payload.TimeLastUpdateUnix, 0).UTC(),
		Provider: ProviderName,
	}
	if payload.TimeNextUpdateUnix > 0 {
		table.NextUpdate = time.Unix(payload.TimeNextUpdateUnix, 0).UTC()
	}
	return table, nil
}
