import { supabase } from '@/lib/supabase';
import { useCallback, useEffect, useState } from 'react';
import { usePaymentProofs } from '@/hooks/usePaymentProofs';
import { useAuthStore } from '@/store';
import type { PaymentProof } from '@/types';

export function usePaymentProof(orderId?: string) {
    const { getPaymentProof } = usePaymentProofs();
    const userId = useAuthStore((state) => state.user?.id);

    const [paymentProof, setPaymentProof] = useState<PaymentProof | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<Error | null>(null);

    const refresh = useCallback(async () => {
        if (!orderId || !userId) {
            setPaymentProof(null);
            setLoading(false);
            return;
        }

        try {
            setLoading(true);
            setError(null);

            const proof = await getPaymentProof(orderId);
            setPaymentProof(proof);
        } catch (err) {
            setError(err as Error);
        } finally {
            setLoading(false);
        }
    }, [orderId, getPaymentProof, userId]);

    useEffect(() => {
        if (!orderId || !userId) {
            setPaymentProof(null);
            setError(null);
            setLoading(false);
            return;
        }

        const timeoutId = window.setTimeout(() => {
            void refresh();
        }, 0);

        return () => window.clearTimeout(timeoutId);
    }, [orderId, userId, refresh]);

    useEffect(() => {
        if (!orderId || !userId) return;

        const channel = supabase
            .channel(`payment-proof:${orderId}`)
            .on(
                'postgres_changes',
                {
                    event: '*',
                    schema: 'public',
                    table: 'payment_proofs',
                    filter: `order_id=eq.${orderId}`,
                },
                (payload) => {
                    setPaymentProof(payload.new as PaymentProof);
                    setError(null);
                }
            )
            .subscribe();

        return () => {
            void supabase.removeChannel(channel);
        };
    }, [orderId, userId]);

    return {
        paymentProof,
        loading,
        error,
        refresh,
    };
}