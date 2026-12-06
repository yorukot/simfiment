package httpapi

import (
	"encoding/csv"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"simfiment/internal/domain"
	"simfiment/internal/platform"
)

func TestExchangeRateEndpointAndForeignTransactions(t *testing.T) {
	var providerCalls int
	provider := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		providerCalls++
		if r.URL.Path != "/latest/JPY" {
			http.NotFound(w, r)
			return
		}
		now := time.Now().Unix()
		_, _ = fmt.Fprintf(w, `{"result":"success","base_code":"JPY","time_last_update_unix":%d,"time_next_update_unix":%d,"rates":{"JPY":1,"TWD":0.2105}}`, now-60, now+3600)
	}))
	defer provider.Close()
	handler, cfg, session, cleanup := newTestHandlerWith(t, func(cfg *platform.Config) {
		cfg.ExchangeRateURL = provider.URL + "/latest"
	})
	defer cleanup()
	cookie := &http.Cookie{Name: "simfiment_session", Value: session.Token}
	call := func(method, path, body string, authenticated bool) (*httptest.ResponseRecorder, testEnvelope) {
		t.Helper()
		req := authenticatedJSONRequest(method, path, []byte(body), cookie, session.CSRFToken, cfg.BaseURL)
		if !authenticated {
			req.Header.Del("Cookie")
		}
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, req)
		var envelope testEnvelope
		_ = json.Unmarshal(response.Body.Bytes(), &envelope)
		return response, envelope
	}

	if response, _ := call("GET", "/api/v1/exchange-rates?from=JPY", "", false); response.Code != http.StatusUnauthorized {
		t.Fatalf("unauthenticated rate: %d", response.Code)
	}
	response, envelope := call("GET", "/api/v1/exchange-rates?from=TWD", "", true)
	if response.Code != http.StatusUnprocessableEntity || envelope.Error.Fields["from"] == "" {
		t.Fatalf("same-currency rate: %d %s", response.Code, response.Body.String())
	}
	response, envelope = call("GET", "/api/v1/exchange-rates?from=jpy", "", true)
	if response.Code != http.StatusOK {
		t.Fatal(response.Body.String())
	}
	var quote domain.ExchangeRate
	if err := json.Unmarshal(envelope.Data, &quote); err != nil {
		t.Fatal(err)
	}
	if quote.From != "JPY" || quote.To != "TWD" || quote.Rate != "0.2105" || quote.Stale || quote.Provider == "" {
		t.Fatalf("quote = %+v", quote)
	}
	call("GET", "/api/v1/exchange-rates?from=JPY", "", true)
	if providerCalls != 1 {
		t.Fatalf("provider calls = %d, want cached", providerCalls)
	}
	response, envelope = call("GET", "/api/v1/exchange-rates?from=USD", "", true)
	if response.Code != http.StatusServiceUnavailable || envelope.Error.Code != "exchange_rate_unavailable" {
		t.Fatalf("unavailable rate: %d %s", response.Code, response.Body.String())
	}

	body := fmt.Sprintf(`{"clientRequestId":"http-foreign-expense","kind":"expense","amountMinor":0,"categoryId":1,"title":"Ramen","occurredAt":%q,"locationIntent":"none","foreign":{"amountMinor":1200,"currencyCode":"JPY","rate":%q,"rateSource":"live","rateAsOf":%q}}`,
		time.Now().UTC().Format(time.RFC3339), quote.Rate, quote.AsOf.Format(time.RFC3339))
	response, envelope = call("POST", "/api/v1/transactions", body, true)
	if response.Code != http.StatusCreated {
		t.Fatal(response.Body.String())
	}
	var created domain.Transaction
	if err := json.Unmarshal(envelope.Data, &created); err != nil {
		t.Fatal(err)
	}
	if created.AmountMinor != 253 || created.Foreign == nil || created.Foreign.AmountMinor != 1200 || created.Foreign.Exponent != 0 {
		t.Fatalf("created = %s", envelope.Data)
	}
	response, _ = call("GET", "/api/v1/transactions/export.csv", "", true)
	records, err := csv.NewReader(strings.NewReader(strings.TrimPrefix(response.Body.String(), "\xEF\xBB\xBF"))).ReadAll()
	if err != nil || len(records) != 2 {
		t.Fatalf("csv = %v, %v", records, err)
	}
	if got := strings.Join(records[1][len(records[1])-4:], ","); got != "1200,JPY,0.2105,live" {
		t.Fatalf("csv foreign columns = %q", got)
	}
	response, _ = call("PATCH", fmt.Sprintf("/api/v1/transactions/%d", created.ID),
		fmt.Sprintf(`{"kind":"expense","amountMinor":400,"categoryId":1,"title":"Ramen","occurredAt":%q,"foreign":{"currencyCode":""}}`,
			created.OccurredAt.Format(time.RFC3339)), true)
	if response.Code != http.StatusOK || strings.Contains(response.Body.String(), `"foreign"`) {
		t.Fatalf("clear foreign: %d %s", response.Code, response.Body.String())
	}

	response, envelope = call("PATCH", "/api/v1/settings", `{"travelCurrencyCode":"JPY"}`, true)
	if response.Code != http.StatusOK || !strings.Contains(string(envelope.Data), `"travelCurrencyCode":"JPY"`) {
		t.Fatalf("travel setting: %d %s", response.Code, response.Body.String())
	}
}

func TestExchangeRateEndpointDisabled(t *testing.T) {
	handler, cfg, session, cleanup := newTestHandler(t)
	defer cleanup()
	cookie := &http.Cookie{Name: "simfiment_session", Value: session.Token}
	request := authenticatedJSONRequest("GET", "/api/v1/exchange-rates?from=JPY", nil, cookie, session.CSRFToken, cfg.BaseURL)
	request.Header.Set("Accept-Language", "en")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusServiceUnavailable || !strings.Contains(response.Body.String(), "Enter the rate manually") {
		t.Fatalf("disabled: %d %s", response.Code, response.Body.String())
	}
}
