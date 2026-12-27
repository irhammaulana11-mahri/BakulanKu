'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { parseOrderTokenFromHash, type BuyerOrder } from '@/lib/buyer/order-status';

/** Loads one order for the buyer and handles substitute answers. The secret token comes from the URL fragment. */
export function useBuyerOrder(orderId: string, initialToken?: string) {
  const [tokenReady, setTokenReady] = useState(Boolean(initialToken));
  const [orderToken, setOrderToken] = useState<string | undefined>(initialToken);

  const [order, setOrder] = useState<BuyerOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [refreshing, setRefreshing] = useState(false);

  const [answering, setAnswering] = useState<{ id: string; approve: boolean } | null>(null);
  const [actionError, setActionError] = useState<{ itemId: string; error: unknown } | null>(null);

  // Read the secret token only on the client from the URL fragment (#t=...), unless provided directly.
  useEffect(() => {
    if (initialToken) {
      setOrderToken(initialToken);
      setTokenReady(true);
      return;
    }
    setOrderToken(parseOrderTokenFromHash(window.location.hash));
    setTokenReady(true);
  }, [initialToken]);

  const fetchOrder = useCallback(async (signal?: AbortSignal, isManualRefresh = false) => {
    if (isManualRefresh) {
      setRefreshing(true);
      setActionError(null);
    } else {
      setLoading(true);
    }
    setLoadError(null);

    try {
      const data = await api.request('getOrder', {
        params: { orderId },
        ...(orderToken ? { orderToken } : {}),
        signal,
      });
      setOrder(data);
    } catch (error) {
      if (signal?.aborted) return;
      setLoadError(error);
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [orderId, orderToken]);

  useEffect(() => {
    if (!tokenReady) return;
    const controller = new AbortController();
    void fetchOrder(controller.signal, false);
    return () => controller.abort();
  }, [tokenReady, fetchOrder]);

  async function handleAnswerSubstitute(substituteItemId: string, approve: boolean) {
    setAnswering({ id: substituteItemId, approve });
    setActionError(null);
    try {
      const updated = await api.request('answerSubstitutions', {
        params: { orderId },
        body: { answers: [{ itemId: substituteItemId, approve }] },
        ...(orderToken ? { orderToken } : {}),
      });
      setOrder(updated);
    } catch (error) {
      setActionError({ itemId: substituteItemId, error });
      if (error instanceof ApiError && error.status === 409) {
        void fetchOrder(undefined, true);
      }
    } finally {
      setAnswering(null);
    }
  }

  return {
    orderToken, order, setOrder, loading, loadError, refreshing,
    answering, actionError, fetchOrder, handleAnswerSubstitute,
  };
}
