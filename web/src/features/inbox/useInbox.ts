import { useQuery } from "@tanstack/react-query";
import { api } from "../../api/client";
import type { RecurringOccurrence, RecurringPreview, Transaction } from "../../api/types";
import { addDays } from "../../lib/date";

export function usePendingOccurrences(enabled = true) {
  return useQuery({
    queryKey: ["recurring-occurrences", "pending"],
    queryFn: ({ signal }) =>
      api.get<RecurringOccurrence[]>("/api/v1/recurring-occurrences?status=pending", signal),
    enabled,
  });
}

export function usePendingSettlements(enabled = true) {
  return useQuery({
    queryKey: ["transactions", "inbox-settlements"],
    queryFn: ({ signal }) =>
      api.get<Transaction[]>("/api/v1/transactions?settlementStatus=pending&limit=100", signal),
    enabled,
  });
}

export function useUpcoming(today: string, enabled = true) {
  return useQuery({
    queryKey: ["recurring-preview", today, addDays(today, 31)],
    queryFn: ({ signal }) =>
      api.get<RecurringPreview[]>(
        `/api/v1/recurring-preview?from=${today}&to=${addDays(today, 31)}`,
        signal,
      ),
    enabled,
  });
}

/** Items that wait for a decision: recurring occurrences to confirm and open settlements. */
export function useInboxCount(enabled = true) {
  const occurrences = usePendingOccurrences(enabled);
  const settlements = usePendingSettlements(enabled);
  return (occurrences.data?.length ?? 0) + (settlements.data?.length ?? 0);
}
