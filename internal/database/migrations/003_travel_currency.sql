ALTER TABLE app_settings ADD COLUMN travel_currency_code TEXT NOT NULL DEFAULT '' CHECK (travel_currency_code = '' OR length(travel_currency_code) = 3);

ALTER TABLE transactions ADD COLUMN foreign_amount_minor INTEGER CHECK (foreign_amount_minor IS NULL OR (foreign_amount_minor > 0 AND foreign_amount_minor <= 9000000000000));
ALTER TABLE transactions ADD COLUMN foreign_currency_code TEXT CHECK (foreign_currency_code IS NULL OR length(foreign_currency_code) = 3);
ALTER TABLE transactions ADD COLUMN exchange_rate TEXT CHECK (exchange_rate IS NULL OR length(exchange_rate) BETWEEN 1 AND 32);
ALTER TABLE transactions ADD COLUMN exchange_rate_source TEXT CHECK (exchange_rate_source IS NULL OR exchange_rate_source IN ('live', 'manual'));
ALTER TABLE transactions ADD COLUMN exchange_rate_as_of INTEGER;
