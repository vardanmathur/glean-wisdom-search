import { useCallback, useEffect, useState } from "react";
import type { AdminMeta, BookedStatus } from "@/lib/adminMeta";
import { fetchAdminMeta, saveAdminMeta } from "@/lib/adminMetaStore";

interface State {
  id: string;
  location: string;
  status: BookedStatus | null;
  original: AdminMeta;
}

// Location and Booked status for the highlight being edited. Loads each time the editor opens; nothing can be
// changed or written until those values have arrived, so a blank form never overwrites what is stored.
export function useAdminMeta(highlightId: string | undefined, enabled: boolean) {
  const [state, setState] = useState<State | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setState(null);
    setFailed(false);
    if (!enabled || !highlightId) return;
    let cancelled = false;
    fetchAdminMeta(highlightId).then(
      (v) => {
        if (!cancelled) setState({ id: highlightId, location: v.location ?? "", status: v.booked_status, original: v });
      },
      (e) => {
        console.error("Couldn't load location / booked status:", e);
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [highlightId, enabled]);

  const loaded = enabled && !!state && state.id === highlightId;
  const dirty =
    loaded &&
    (state.location.trim() !== (state.original.location ?? "").trim() || state.status !== state.original.booked_status);

  const setLocation = useCallback((location: string) => setState((s) => (s ? { ...s, location } : s)), []);
  const setStatus = useCallback((status: BookedStatus | null) => setState((s) => (s ? { ...s, status } : s)), []);

  // A separate write from the highlight itself. Does nothing unless loaded and changed. Throws if the write fails.
  const save = async () => {
    if (!loaded || !dirty) return;
    const next: AdminMeta = { location: state.location.trim() || null, booked_status: state.status };
    setSaving(true);
    try {
      await saveAdminMeta(state.id, next);
      setState((s) => (s ? { ...s, original: next } : s));
    } finally {
      setSaving(false);
    }
  };

  return {
    enabled,
    loaded,
    failed,
    saving,
    dirty,
    location: loaded ? state.location : "",
    status: loaded ? state.status : null,
    setLocation,
    setStatus,
    save,
  };
}
