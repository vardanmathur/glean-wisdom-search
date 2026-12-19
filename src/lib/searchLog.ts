import { supabase } from "@/integrations/supabase/client";

// One row in search_logs per search that actually ran. Called from the search query function, not from an
// effect, so a page that is rebuilt from cached results (Back button, remount) does not log the search again.
// Never throws and never blocks the search.
export function logSearch(query: string, resultCount: number, coverage: string): void {
  const q = query.trim();
  if (!q) return;
  void supabase
    .from("search_logs")
    .insert({ query: q, result_count: resultCount, coverage })
    .then(
      () => {},
      () => {},
    );
}
