package httpapi

import "net/http"

func (a *API) getExchangeRate(w http.ResponseWriter, r *http.Request) {
	rate, err := a.service.ExchangeRate(r.Context(), r.URL.Query().Get("from"))
	if err != nil {
		a.writeError(w, r, err)
		return
	}
	a.writeData(w, http.StatusOK, rate)
}
