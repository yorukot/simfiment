package database

import (
	"context"
	"database/sql"
	"path/filepath"
	"testing"
	"time"
)

func TestVersionTwoBackupUpgradesWithoutForeignAmounts(t *testing.T) {
	ctx := context.Background()
	path := filepath.Join(t.TempDir(), "v2.db")
	db, err := sql.Open("sqlite", "file:"+path)
	if err != nil {
		t.Fatal(err)
	}
	definitions, err := embeddedMigrations()
	if err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(`CREATE TABLE schema_migrations(version INTEGER PRIMARY KEY, name TEXT NOT NULL, checksum TEXT NOT NULL, applied_at INTEGER NOT NULL) STRICT`); err != nil {
		t.Fatal(err)
	}
	for _, definition := range definitions[:2] {
		if _, err := db.Exec(definition.body); err != nil {
			t.Fatal(err)
		}
		if _, err := db.Exec("INSERT INTO schema_migrations VALUES (?, ?, ?, 1)", definition.version, definition.name, definition.checksum); err != nil {
			t.Fatal(err)
		}
	}
	now := time.Now()
	seedInitializedDatabase(t, db, now, "old-password")
	insertCategoryMarker(t, db, now, "expense", "Old expense")
	if _, err := db.Exec(`INSERT INTO transactions(client_request_id, request_fingerprint, kind, amount_minor, currency_code, category_id,
        occurred_at_utc_ms, occurred_local_date, occurred_timezone, created_at, updated_at, settlement_counterparty)
        VALUES ('v2-entry', 'v2-fingerprint', 'expense', 450, 'TWD', 1, 1, '2026-10-01', 'Asia/Taipei', 1, 1, 'Alex')`); err != nil {
		t.Fatal(err)
	}
	if err := db.Close(); err != nil {
		t.Fatal(err)
	}
	if err := PrepareRestoreFile(ctx, path); err != nil {
		t.Fatal(err)
	}
	upgraded, err := sql.Open("sqlite", "file:"+path)
	if err != nil {
		t.Fatal(err)
	}
	defer upgraded.Close()
	var amount int64
	var fingerprint, person string
	var foreignAmount sql.NullInt64
	var foreignCurrency, rate, source sql.NullString
	var asOf sql.NullInt64
	if err := upgraded.QueryRow(`SELECT amount_minor, request_fingerprint, settlement_counterparty,
		foreign_amount_minor, foreign_currency_code, exchange_rate, exchange_rate_source, exchange_rate_as_of
		FROM transactions`).Scan(&amount, &fingerprint, &person, &foreignAmount, &foreignCurrency, &rate, &source, &asOf); err != nil {
		t.Fatal(err)
	}
	if amount != 450 || fingerprint != "v2-fingerprint" || person != "Alex" {
		t.Fatal("migration changed old transaction")
	}
	if foreignAmount.Valid || foreignCurrency.Valid || rate.Valid || source.Valid || asOf.Valid {
		t.Fatal("migration invented foreign amount data")
	}
	var travel string
	if err := upgraded.QueryRow("SELECT travel_currency_code FROM app_settings WHERE id = 1").Scan(&travel); err != nil || travel != "" {
		t.Fatalf("travel currency = %q, %v", travel, err)
	}
}
