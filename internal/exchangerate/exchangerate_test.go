package exchangerate

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

const sampleJPY = `{"result":"success","provider":"https://www.exchangerate-api.com",
"time_last_update_unix":1796515351,"time_next_update_unix":1796601981,
"base_code":"JPY","rates":{"JPY":1,"TWD":0.210517,"USD":0.0067,"IDR":1.2e+02}}`

func TestClientFetchParsesProviderTable(t *testing.T) {
	var path string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		path = r.URL.Path
		_, _ = w.Write([]byte(sampleJPY))
	}))
	defer server.Close()
	table, err := NewClient(server.URL+"/v6/latest").Fetch(context.Background(), "JPY")
	if err != nil {
		t.Fatal(err)
	}
	if path != "/v6/latest/JPY" {
		t.Fatalf("path = %q", path)
	}
	if table.Base != "JPY" || table.Rates["TWD"] != "0.210517" || table.Rates["IDR"] != "1.2e+02" {
		t.Fatalf("table = %+v", table)
	}
	if !table.AsOf.Equal(time.Unix(1796515351, 0)) || !table.NextUpdate.Equal(time.Unix(1796601981, 0)) {
		t.Fatalf("times = %v %v", table.AsOf, table.NextUpdate)
	}
}

func TestClientFetchRejectsBadResponses(t *testing.T) {
	cases := map[string]func(http.ResponseWriter){
		"http error": func(w http.ResponseWriter) { w.WriteHeader(http.StatusTooManyRequests) },
		"provider error": func(w http.ResponseWriter) {
			_, _ = w.Write([]byte(`{"result":"error","error-type":"unsupported-code"}`))
		},
		"bad json": func(w http.ResponseWriter) { _, _ = w.Write([]byte(`<html>challenge</html>`)) },
		"base mismatch": func(w http.ResponseWriter) {
			_, _ = w.Write([]byte(strings.Replace(sampleJPY, `"base_code":"JPY"`, `"base_code":"USD"`, 1)))
		},
		"empty rates": func(w http.ResponseWriter) {
			_, _ = w.Write([]byte(`{"result":"success","base_code":"JPY","time_last_update_unix":1,"rates":{}}`))
		},
	}
	for name, respond := range cases {
		t.Run(name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { respond(w) }))
			defer server.Close()
			if _, err := NewClient(server.URL+"/").Fetch(context.Background(), "JPY"); err == nil {
				t.Fatal("expected an error")
			}
		})
	}
}

func TestClientFetchHonorsContextCancellation(t *testing.T) {
	release := make(chan struct{})
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		select {
		case <-release:
		case <-r.Context().Done():
		}
	}))
	defer server.Close()
	defer close(release)
	ctx, cancel := context.WithTimeout(context.Background(), 50*time.Millisecond)
	defer cancel()
	if _, err := NewClient(server.URL+"/").Fetch(ctx, "JPY"); err == nil {
		t.Fatal("expected a timeout")
	}
}

type mutableClock struct{ now time.Time }

func (c *mutableClock) Now() time.Time { return c.now }

type stubFetcher struct {
	calls atomic.Int32
	fail  atomic.Bool
	table Table
}

func (f *stubFetcher) Fetch(_ context.Context, base string) (Table, error) {
	f.calls.Add(1)
	if f.fail.Load() {
		return Table{}, fmt.Errorf("provider down for %s", base)
	}
	return f.table, nil
}

func TestCacheServesFreshTableWithoutRefetching(t *testing.T) {
	clock := &mutableClock{now: time.Date(2026, 12, 6, 9, 0, 0, 0, time.UTC)}
	fetcher := &stubFetcher{table: Table{Base: "JPY", Rates: map[string]string{"TWD": "0.210517", "USD": "6.7e-03"},
		AsOf: clock.now.Add(-time.Hour), NextUpdate: clock.now.Add(6 * time.Hour), Provider: ProviderName}}
	cache := NewCache(fetcher, clock)
	quote, err := cache.Rate(context.Background(), "JPY", "TWD")
	if err != nil {
		t.Fatal(err)
	}
	if quote.Rate != "0.210517" || quote.Stale || !quote.FetchedAt.Equal(clock.now) || quote.Provider != ProviderName {
		t.Fatalf("quote = %+v", quote)
	}
	clock.now = clock.now.Add(5 * time.Hour)
	usd, err := cache.Rate(context.Background(), "JPY", "USD")
	if err != nil || usd.Rate != "0.0067" {
		t.Fatalf("usd = %+v, %v", usd, err)
	}
	if fetcher.calls.Load() != 1 {
		t.Fatalf("calls = %d, want 1", fetcher.calls.Load())
	}
	clock.now = clock.now.Add(2 * time.Hour)
	if _, err := cache.Rate(context.Background(), "JPY", "TWD"); err != nil {
		t.Fatal(err)
	}
	if fetcher.calls.Load() != 2 {
		t.Fatalf("calls after expiry = %d, want 2", fetcher.calls.Load())
	}
}

func TestCacheFallsBackToStaleTableAndBacksOff(t *testing.T) {
	clock := &mutableClock{now: time.Date(2026, 12, 6, 9, 0, 0, 0, time.UTC)}
	fetcher := &stubFetcher{table: Table{Base: "JPY", Rates: map[string]string{"TWD": "0.21"},
		AsOf: clock.now, NextUpdate: clock.now.Add(time.Hour)}}
	cache := NewCache(fetcher, clock)
	if _, err := cache.Rate(context.Background(), "JPY", "TWD"); err != nil {
		t.Fatal(err)
	}
	fetcher.fail.Store(true)
	clock.now = clock.now.Add(2 * time.Hour)
	quote, err := cache.Rate(context.Background(), "JPY", "TWD")
	if err != nil || !quote.Stale || quote.Rate != "0.21" {
		t.Fatalf("stale quote = %+v, %v", quote, err)
	}
	clock.now = clock.now.Add(5 * time.Minute)
	if _, err := cache.Rate(context.Background(), "JPY", "TWD"); err != nil {
		t.Fatal(err)
	}
	if fetcher.calls.Load() != 2 {
		t.Fatalf("calls during back-off = %d, want 2", fetcher.calls.Load())
	}
	fetcher.fail.Store(false)
	clock.now = clock.now.Add(retryAfter)
	quote, err = cache.Rate(context.Background(), "JPY", "TWD")
	if err != nil || quote.Stale || fetcher.calls.Load() != 3 {
		t.Fatalf("recovered quote = %+v, %v, calls %d", quote, err, fetcher.calls.Load())
	}
}

func TestCacheReportsUnavailableWithoutTable(t *testing.T) {
	clock := &mutableClock{now: time.Date(2026, 12, 6, 9, 0, 0, 0, time.UTC)}
	fetcher := &stubFetcher{}
	fetcher.fail.Store(true)
	cache := NewCache(fetcher, clock)
	if _, err := cache.Rate(context.Background(), "JPY", "TWD"); !errors.Is(err, ErrUnavailable) {
		t.Fatalf("err = %v", err)
	}
	fetcher.fail.Store(false)
	fetcher.table = Table{Base: "JPY", Rates: map[string]string{"USD": "0.0067"}, AsOf: clock.now}
	clock.now = clock.now.Add(retryAfter)
	if _, err := cache.Rate(context.Background(), "JPY", "TWD"); !errors.Is(err, ErrUnavailable) {
		t.Fatalf("missing pair err = %v", err)
	}
}
