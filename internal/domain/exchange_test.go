package domain

import (
	"errors"
	"testing"
)

func TestParseRate(t *testing.T) {
	valid := []string{"1", "0.2105", "31.5", "0.000000000001", "999999999.123456789012"}
	for _, value := range valid {
		if _, _, ok := ParseRate(value); !ok {
			t.Errorf("ParseRate(%q) rejected a valid rate", value)
		}
	}
	invalid := []string{"", "0", "0.0", "-1", "01", "1.", ".5", "1e-5", "1,5", "1000000000",
		"0.0000000000001", " 1", "NaN"}
	for _, value := range invalid {
		if _, _, ok := ParseRate(value); ok {
			t.Errorf("ParseRate(%q) accepted an invalid rate", value)
		}
	}
}

func TestNormalizeRate(t *testing.T) {
	cases := map[string]string{
		"0.210517":            "0.210517",
		"0.2100":              "0.21",
		"4.75":                "4.75",
		"31.23456789123":      "31.23456789",
		"1.2e-05":             "0.000012",
		"0.00001234567891234": "0.000012345679",
		"105.6":               "105.6",
		"1":                   "1",
	}
	for input, want := range cases {
		got, ok := NormalizeRate(input)
		if !ok || got != want {
			t.Errorf("NormalizeRate(%q) = %q, %v; want %q", input, got, ok, want)
		}
	}
	for _, input := range []string{"0", "-2", "abc", "1e-20", "12345678901"} {
		if got, ok := NormalizeRate(input); ok {
			t.Errorf("NormalizeRate(%q) = %q, want rejection", input, got)
		}
	}
}

func TestConvertMinor(t *testing.T) {
	cases := []struct {
		name       string
		foreign    int64
		foreignExp int
		rate       string
		baseExp    int
		want       int64
	}{
		{"JPY to TWD", 1200, 0, "0.2105", 0, 253},
		{"JPY to TWD rounds half up", 1000, 0, "0.2105", 0, 211},
		{"JPY to TWD rounds down", 1000, 0, "0.2104", 0, 210},
		{"USD cents to TWD", 1234, 2, "32.5", 0, 401},
		{"TWD to USD cents", 1000, 0, "0.0307", 2, 3070},
		{"KWD fils to TWD", 1500, 3, "105.6", 0, 158},
		{"JPY to KWD fils", 10000, 0, "0.00203", 3, 20300},
	}
	for _, tc := range cases {
		got, err := ConvertMinor(tc.foreign, tc.foreignExp, tc.rate, tc.baseExp)
		if err != nil || got != tc.want {
			t.Errorf("%s: ConvertMinor = %d, %v; want %d", tc.name, got, err, tc.want)
		}
	}
}

func TestConvertMinorRejectsOutOfRangeResults(t *testing.T) {
	if _, err := ConvertMinor(1, 0, "0.2", 0); !errors.Is(err, ErrConvertedTooSmall) {
		t.Fatalf("tiny conversion error = %v", err)
	}
	if _, err := ConvertMinor(MaxAmountMinor, 0, "2", 0); !errors.Is(err, ErrConvertedTooLarge) {
		t.Fatalf("huge conversion error = %v", err)
	}
	if _, err := ConvertMinor(100, 0, "abc", 0); !errors.Is(err, ErrInvalidRate) {
		t.Fatalf("invalid rate error = %v", err)
	}
}
