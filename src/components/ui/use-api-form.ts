"use client";

import { useCallback, useRef, useState } from "react";
import { ApiError, type FieldErrors } from "@/lib/client";

/**
 * Form state helper: field errors from the API, a top-level error, and a submitting flag that
 * also guards against double submission.
 */
export function useApiForm() {
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false);

  const run = useCallback(async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    if (inFlight.current) return undefined;
    inFlight.current = true;
    setSubmitting(true);
    setErrors({});
    setFormError(null);
    try {
      return await fn();
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fields);
        if (Object.keys(err.fields).length === 0 || err.code !== "VALIDATION_ERROR") setFormError(err.message);
      } else {
        setFormError("Something went wrong. Please try again.");
      }
      return undefined;
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }, []);

  const clearField = useCallback((name: string) => setErrors((e) => (e[name] ? { ...e, [name]: "" } : e)), []);

  return { errors, setErrors, formError, setFormError, submitting, run, clearField };
}
