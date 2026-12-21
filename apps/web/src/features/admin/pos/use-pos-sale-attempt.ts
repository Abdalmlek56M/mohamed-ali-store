"use client";

import { ApiError } from "@mas/api-client";
import { useRef, useState } from "react";
import { newSubmission, sameSubmission, type Submission } from "@/lib/submission-rules";
import { createSale, type PosSaleRequest } from "./pos-api";

export function usePosSaleAttempt() {
  const recordedAttempt = useRef<Submission<PosSaleRequest> | null>(null);
  const sending = useRef(false);
  const [uncertain, setUncertain] = useState(false);

  async function send(body?: PosSaleRequest) {
    if (sending.current || (body && uncertain)) return null;
    let attempt = recordedAttempt.current;
    if (body) {
      const signature = JSON.stringify(body);
      attempt = sameSubmission(attempt, signature) ?? newSubmission(signature, body);
    }
    if (!attempt) return null;

    recordedAttempt.current = attempt;
    sending.current = true;
    try {
      const { idempotencyKey, ...payload } = attempt.body;
      const order = await createSale(payload, idempotencyKey);
      recordedAttempt.current = null;
      setUncertain(false);
      return order;
    } catch (error) {
      const noResponse = !(error instanceof ApiError) || error.status >= 500 || error.status === 408;
      // An authentication or rate limit error can stop an otherwise valid replay before it reaches the sale.
      const retryBlocked = uncertain && error instanceof ApiError && [401, 403, 429].includes(error.status);
      setUncertain(noResponse || retryBlocked);
      throw error;
    } finally {
      sending.current = false;
    }
  }

  return { send, uncertain };
}
