package domain

import (
	"errors"
	"math/big"
	"regexp"
	"strings"
	"time"
)

// Exchange-rate sources recorded with a foreign-currency transaction.
const (
	RateSourceLive   = "live"
	RateSourceManual = "manual"
)

// ForeignAmount records the original foreign-currency amount of a transaction
// and the exchange rate that was locked in when it was converted. Rate is a
// decimal string: one major unit of CurrencyCode equals Rate major units of the
// installation currency.
type ForeignAmount struct {
	AmountMinor  int64      `json:"amountMinor"`
	CurrencyCode string     `json:"currencyCode"`
	Exponent     int        `json:"exponent"`
	Rate         string     `json:"rate"`
	RateSource   string     `json:"rateSource"`
	RateAsOf     *time.Time `json:"rateAsOf,omitempty"`
}

// ExchangeRate is a quoted conversion rate from one currency into the installation currency.
type ExchangeRate struct {
	From      string    `json:"from"`
	To        string    `json:"to"`
	Rate      string    `json:"rate"`
	AsOf      time.Time `json:"asOf"`
	FetchedAt time.Time `json:"fetchedAt"`
	Stale     bool      `json:"stale"`
	Provider  string    `json:"provider"`
}

var (
	ErrConvertedTooSmall = errors.New("converted amount is below one minor unit")
	ErrConvertedTooLarge = errors.New("converted amount exceeds the amount limit")
	ErrInvalidRate       = errors.New("invalid exchange rate")
)

const (
	maxRateFractionDigits    = 12
	maxRateSignificantDigits = 10
)

var ratePattern = regexp.MustCompile(`^(0|[1-9][0-9]{0,8})(\.[0-9]{1,12})?$`)

// ParseRate validates a positive decimal rate and returns it as an integer
// numerator with the number of fractional digits it is scaled by.
func ParseRate(value string) (*big.Int, int, bool) {
	if !ratePattern.MatchString(value) {
		return nil, 0, false
	}
	whole, fraction, _ := strings.Cut(value, ".")
	numerator, ok := new(big.Int).SetString(whole+fraction, 10)
	if !ok || numerator.Sign() <= 0 {
		return nil, 0, false
	}
	return numerator, len(fraction), true
}

// NormalizeRate converts a provider number, which may use exponent notation,
// into a canonical rate string with at most ten significant digits.
func NormalizeRate(value string) (string, bool) {
	rate, ok := new(big.Rat).SetString(strings.TrimSpace(value))
	if !ok || rate.Sign() <= 0 {
		return "", false
	}
	digits := maxRateSignificantDigits
	one := big.NewRat(1, 1)
	if rate.Cmp(one) >= 0 {
		whole := new(big.Int).Quo(rate.Num(), rate.Denom())
		digits -= len(whole.String())
		if digits < 0 {
			digits = 0
		}
	} else {
		scaled := new(big.Rat).Set(rate)
		ten := big.NewRat(10, 1)
		for scaled.Mul(scaled, ten).Cmp(one) < 0 && digits < maxRateFractionDigits {
			digits++
		}
	}
	if digits > maxRateFractionDigits {
		digits = maxRateFractionDigits
	}
	formatted := rate.FloatString(digits)
	if strings.Contains(formatted, ".") {
		formatted = strings.TrimRight(strings.TrimRight(formatted, "0"), ".")
	}
	if _, _, valid := ParseRate(formatted); !valid {
		return "", false
	}
	return formatted, true
}

// ConvertMinor converts a foreign minor-unit amount into installation minor
// units using rate, rounding half up to the nearest installation minor unit.
func ConvertMinor(foreignMinor int64, foreignExponent int, rate string, baseExponent int) (int64, error) {
	numerator, scale, ok := ParseRate(rate)
	if !ok {
		return 0, ErrInvalidRate
	}
	if foreignMinor <= 0 {
		return 0, ErrConvertedTooSmall
	}
	value := new(big.Int).Mul(big.NewInt(foreignMinor), numerator)
	value.Mul(value, pow10(baseExponent))
	denominator := pow10(scale + foreignExponent)
	quotient, remainder := new(big.Int).QuoRem(value, denominator, new(big.Int))
	if remainder.Lsh(remainder, 1).Cmp(denominator) >= 0 {
		quotient.Add(quotient, big.NewInt(1))
	}
	if quotient.Sign() <= 0 {
		return 0, ErrConvertedTooSmall
	}
	if quotient.Cmp(big.NewInt(MaxAmountMinor)) > 0 {
		return 0, ErrConvertedTooLarge
	}
	return quotient.Int64(), nil
}

func pow10(exponent int) *big.Int {
	return new(big.Int).Exp(big.NewInt(10), big.NewInt(int64(exponent)), nil)
}
