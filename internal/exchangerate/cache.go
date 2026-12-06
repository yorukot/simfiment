package exchangerate

import (
	"context"
	"errors"
	"fmt"
	"sync"
	"time"

	"simfiment/internal/domain"
	"simfiment/internal/platform"
)

// ErrUnavailable reports that no usable rate could be fetched or served from cache.
var ErrUnavailable = errors.New("exchange rate unavailable")

const (
	minFreshFor = time.Hour
	maxFreshFor = 24 * time.Hour
	retryAfter  = 15 * time.Minute
)

// Quote is one conversion rate served by the cache.
type Quote struct {
	Rate      string
	AsOf      time.Time
	FetchedAt time.Time
	Stale     bool
	Provider  string
}

type cacheEntry struct {
	table        Table
	hasTable     bool
	fetchedAt    time.Time
	freshUntil   time.Time
	lastFailedAt time.Time
}

// Cache keeps provider tables in memory, keyed by base currency. Fresh tables
// are served without network access; after a failed refresh the previous table
// is served as stale and the provider is not retried for a short period.
type Cache struct {
	fetcher Fetcher
	clock   platform.Clock
	mu      sync.Mutex
	entries map[string]*cacheEntry
}

// NewCache creates an empty in-memory rate cache.
func NewCache(fetcher Fetcher, clock platform.Clock) *Cache {
	return &Cache{fetcher: fetcher, clock: clock, entries: map[string]*cacheEntry{}}
}

// Rate returns how many units of to equal one unit of from. The lock is held
// while fetching so concurrent requests for the same table share one call.
func (c *Cache) Rate(ctx context.Context, from, to string) (Quote, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	now := c.clock.Now()
	entry := c.entries[from]
	if entry == nil {
		entry = &cacheEntry{}
		c.entries[from] = entry
	}
	stale := false
	if !entry.hasTable || !now.Before(entry.freshUntil) {
		if !entry.lastFailedAt.IsZero() && now.Sub(entry.lastFailedAt) < retryAfter {
			stale = true
		} else if table, err := c.fetcher.Fetch(ctx, from); err != nil {
			entry.lastFailedAt = now
			if !entry.hasTable {
				return Quote{}, fmt.Errorf("%w: %v", ErrUnavailable, err)
			}
			stale = true
		} else {
			entry.table, entry.hasTable = table, true
			entry.fetchedAt, entry.lastFailedAt = now, time.Time{}
			entry.freshUntil = freshUntil(table, now)
		}
	}
	if !entry.hasTable {
		return Quote{}, ErrUnavailable
	}
	raw, ok := entry.table.Rates[to]
	if !ok {
		return Quote{}, fmt.Errorf("%w: provider has no %s rate for %s", ErrUnavailable, to, from)
	}
	rate, ok := domain.NormalizeRate(raw)
	if !ok {
		return Quote{}, fmt.Errorf("%w: provider returned unusable rate %q", ErrUnavailable, raw)
	}
	return Quote{Rate: rate, AsOf: entry.table.AsOf, FetchedAt: entry.fetchedAt,
		Stale: stale, Provider: entry.table.Provider}, nil
}

func freshUntil(table Table, now time.Time) time.Time {
	until := table.NextUpdate
	if until.IsZero() || until.After(now.Add(maxFreshFor)) {
		until = now.Add(maxFreshFor)
	}
	if until.Before(now.Add(minFreshFor)) {
		until = now.Add(minFreshFor)
	}
	return until
}
