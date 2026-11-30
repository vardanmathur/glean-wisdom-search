import { useEffect, useState, useRef, useLayoutEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { refreshFingerprintAfterEdit, type FingerprintFields } from "@/lib/refreshFingerprint";
import { inspireShows } from "@/lib/inspire";
import DuplicateHighlightPairs, { type DupRow } from "@/components/admin/DuplicateHighlightPairs";
import InspireStatsLine from "@/components/admin/InspireStatsLine";
import { filterOptions, multiSelectLabel, toggleId, type SelectOption } from "@/lib/multiSelect";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, AlertCircle, ChevronLeft, ChevronRight, Pencil, X, ChevronDown, Search, ArrowUpDown, ArrowUp, ArrowDown, Trash2, Copy, Loader2, Sparkles, Download, Image as ImageIcon, ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useSessionStorageState } from "@/hooks/useSessionStorageState";
import { useAllTags } from "@/hooks/useAllTags";
import { useAuthGate } from "@/hooks/useAuthGate";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { toTitleCase } from "@/lib/utils";
import FetchCoversDialog from "@/components/admin/FetchCoversDialog";
import AdminMetaFields from "@/components/admin/AdminMetaFields";
import { useAdminMeta } from "@/hooks/useAdminMeta";
import { fetchAdminMetaByIds, fetchAllAdminMeta } from "@/lib/adminMetaStore";
import { buildHighlightsCsv, type ExportRow } from "@/lib/highlightCsv";
import { BOOKED_FILTER_OPTIONS, applyBookedFilter, bookedSelect, withAdminMeta, type BookedFilter } from "@/lib/adminMeta";

const ADMIN_EDIT_DRAFT_PREFIX = "glean_admin_studio_edit_draft";

const PAGE_SIZE = 20;

type SortOption = "recent" | "oldest" | "no_notes" | "no_tags" | "oldest_embedding" | "inspire_least" | "inspire_most";
type ColumnSortState = { col: string; dir: "asc" | "desc" } | null;

interface HighlightRow {
  id: string;
  quote: string;
  tags: string[] | null;
  my_notes: string | null;
  visibility: string | null;
  created_at: string;
  book_id: string | null;
  embedding_refreshed_at: string | null;
  books: { title: string } | null;
  // Inspire Me stats (admin-only); null/absent = never shown
  highlight_inspire_stats?: { times_shown: number } | { times_shown: number }[] | null;
}

const NO_TAGS_SENTINEL = "__no_tags__";

interface MultiTagFilterProps {
  allTags: string[];
  selected: string[];
  onChange: (tags: string[]) => void;
}

const MultiTagFilter = ({ allTags, selected, onChange }: MultiTagFilterProps) => {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const input = search.toLowerCase();
  const filtered = allTags
    .filter((t) => t !== NO_TAGS_SENTINEL && t.toLowerCase().includes(input))
    .sort((a, b) => {
      const aStarts = a.toLowerCase().startsWith(input);
      const bStarts = b.toLowerCase().startsWith(input);
      if (aStarts && !bStarts) return -1;
      if (!aStarts && bStarts) return 1;
      return a.localeCompare(b);
    });

  const noTagsSelected = selected.includes(NO_TAGS_SENTINEL);

  const toggle = (tag: string) => {
    if (tag === NO_TAGS_SENTINEL) {
      onChange(noTagsSelected ? [] : [NO_TAGS_SENTINEL]);
      return;
    }
    const withoutSentinel = selected.filter((t) => t !== NO_TAGS_SENTINEL);
    onChange(
      withoutSentinel.includes(tag)
        ? withoutSentinel.filter((t) => t !== tag)
        : [...withoutSentinel, tag],
    );
  };

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen(!open)}
        className="flex h-10 w-[180px] items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
      >
        <span className="truncate text-muted-foreground">
          {selected.length === 0
            ? "All tags"
            : noTagsSelected
              ? "No tags"
              : `Tags (${selected.length})`}
        </span>
        <div className="flex items-center gap-1">
          {selected.length > 0 && (
            <X
              className="h-3.5 w-3.5 text-muted-foreground hover:text-foreground"
              onClick={(e) => { e.stopPropagation(); onChange([]); }}
            />
          )}
          <ChevronDown className="h-4 w-4 opacity-50" />
        </div>
      </button>
      {open && (
        <div className="absolute z-50 top-full left-0 mt-1 w-[240px] rounded-md border bg-popover shadow-md">
          <div className="p-2 border-b">
            <div className="flex items-center gap-2 rounded-md border px-2">
              <Search className="h-3.5 w-3.5 text-muted-foreground" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search tags…"
                className="h-8 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                autoFocus
              />
            </div>
          </div>
          <div className="max-h-56 overflow-y-auto p-1">
            <button
              key={NO_TAGS_SENTINEL}
              className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent transition-colors"
              onClick={() => toggle(NO_TAGS_SENTINEL)}
            >
              <Checkbox checked={noTagsSelected} className="pointer-events-none" />
              <span className="italic text-muted-foreground">No tags</span>
            </button>
            {filtered.length === 0 ? (
              <p className="px-3 py-2 text-sm text-muted-foreground">No tags found</p>
            ) : (
              filtered.map((tag) => (
                <button
                  key={tag}
                  className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent transition-colors"
                  onClick={() => toggle(tag)}
                >
                  <Checkbox checked={selected.includes(tag)} className="pointer-events-none" />
                  <span>{tag}</span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

// --- Multi-select filter (Books) ---
interface MultiSelectFilterProps {
  options: SelectOption[];
  selected: string[];
  onChange: (ids: string[]) => void;
  emptyLabel: string;
  manyPrefix: string;
  searchPlaceholder: string;
  noResults: string;
}

const MultiSelectFilter = ({ options, selected, onChange, emptyLabel, manyPrefix, searchPlaceholder, noResults }: MultiSelectFilterProps) => {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  // Slides the panel left when it would run off the right edge of a small screen
  const [shift, setShift] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  useLayoutEffect(() => {
    if (!open || !panelRef.current) return;
    const rect = panelRef.current.getBoundingClientRect();
    const over = rect.right - (window.innerWidth - 16);
    setShift(over > 0 ? -over : 0);
  }, [open]);

  const shown = filterOptions(options, search);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex h-10 w-[200px] items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
      >
        <span className="truncate text-muted-foreground">{multiSelectLabel(selected, options, emptyLabel, manyPrefix)}</span>
        <div className="flex items-center gap-1">
          {selected.length > 0 && (
            <X
              className="h-3.5 w-3.5 text-muted-foreground hover:text-foreground"
              onClick={(e) => { e.stopPropagation(); onChange([]); }}
            />
          )}
          <ChevronDown className="h-4 w-4 opacity-50" />
        </div>
      </button>
      {open && (
        <div
          ref={panelRef}
          style={{ marginLeft: shift }}
          className="absolute z-50 top-full left-0 mt-1 w-[260px] max-w-[calc(100vw-2rem)] rounded-md border bg-popover shadow-md"
        >
          <div className="p-2 border-b">
            <div className="flex items-center gap-2 rounded-md border px-2">
              <Search className="h-3.5 w-3.5 text-muted-foreground" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={searchPlaceholder}
                className="h-8 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                autoFocus
              />
            </div>
          </div>
          <div className="max-h-56 overflow-y-auto p-1">
            {shown.length === 0 ? (
              <p className="px-3 py-2 text-sm text-muted-foreground">{noResults}</p>
            ) : (
              shown.map((o) => (
                <button
                  type="button"
                  key={o.id}
                  className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm hover:bg-accent transition-colors"
                  onClick={() => onChange(toggleId(selected, o.id))}
                >
                  <Checkbox checked={selected.includes(o.id)} className="pointer-events-none shrink-0" />
                  <span className="min-w-0 break-words">{o.label}</span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

// --- Column sort header ---
interface SortableHeaderProps {
  label: string;
  colKey: string;
  columnSort: ColumnSortState;
  onSort: (col: string) => void;
  className?: string;
}

const SortableHeader = ({ label, colKey, columnSort, onSort, className }: SortableHeaderProps) => {
  const active = columnSort?.col === colKey;
  const Icon = active ? (columnSort.dir === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;
  return (
    <th
      className={`text-left p-3 font-medium cursor-pointer select-none hover:bg-muted/70 transition-colors ${active ? "text-primary" : "text-muted-foreground"} ${className ?? ""}`}
      onClick={() => onSort(colKey)}
    >
      <span className="inline-flex items-center gap-1">
        {label}
        <Icon className="h-3.5 w-3.5" />
      </span>
    </th>
  );
};

// --- Main page ---
const AdminStudioHighlights = () => {
  const { user, authLoading } = useAuth();
  const { isAdmin, loading: adminLoading } = useIsAdmin();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [page, setPage] = useState(0);
  const [filterBooks, setFilterBooks] = useState<string[]>([]);
  const [filterTags, setFilterTags] = useState<string[]>([]);
  const [filterNoNotes, setFilterNoNotes] = useState(false);
  const [filterUnrefreshed, setFilterUnrefreshed] = useState(false);
  const [filterNeverInspired, setFilterNeverInspired] = useState(false);
  const [filterBooked, setFilterBooked] = useState<BookedFilter>("all");
  const [sortBy, setSortBy] = useState<SortOption>("recent");
  const [columnSort, setColumnSort] = useState<ColumnSortState>(null);
  const [feedback, setFeedback] = useState<Record<string, "success" | "error">>({});
  const [editingHighlight, setEditingHighlight] = useState<HighlightRow | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [showDuplicates, setShowDuplicates] = useState(false);
  const [loadingDuplicates, setLoadingDuplicates] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [dupRows, setDupRows] = useState<DupRow[]>([]);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [generatingEmbeddings, setGeneratingEmbeddings] = useState(false);
  const [forceRegenerating, setForceRegenerating] = useState(false);
  const [pageInput, setPageInput] = useState("1");
  const [showCoversDialog, setShowCoversDialog] = useState(false);
  useEffect(() => { setPageInput(String(page + 1)); }, [page]);

  useAuthGate("/auth", (u) => !!u);

  useEffect(() => {
    if (!authLoading && !adminLoading && user && !isAdmin) {
      navigate("/", { replace: true });
    }
  }, [authLoading, adminLoading, user, isAdmin, navigate]);

  const { data: books } = useQuery({
    queryKey: ["studio-books"],
    queryFn: async () => {
      const { data } = await supabase.from("books").select("id, title").order("title");
      return data ?? [];
    },
    enabled: isAdmin,
  });

  const allTags = useAllTags();

  const { data: highlightsData, isLoading } = useQuery({
    queryKey: ["studio-highlights", page, filterBooks, filterTags, filterNoNotes, filterUnrefreshed, filterNeverInspired, filterBooked, sortBy, searchQuery],
    queryFn: async () => {
      let query = supabase
        .from("highlights")
        .select(
          ("id, quote, tags, my_notes, visibility, created_at, book_id, embedding_refreshed_at, books(title), highlight_inspire_stats(times_shown)" +
            bookedSelect(filterBooked)) as "*",
          { count: "exact" },
        );

      if (filterBooks.length > 0) query = query.in("book_id", filterBooks);
      if (filterTags.includes(NO_TAGS_SENTINEL)) {
        query = query.or("tags.eq.{},tags.is.null");
      } else if (filterTags.length > 0) {
        query = query.contains("tags", filterTags);
      }
      if (filterNoNotes) query = query.or("my_notes.is.null,my_notes.eq.");
      if (filterUnrefreshed) query = query.is("embedding_refreshed_at", null);
      // Only public highlights can be served by Inspire Me, so "never shown" means public and no stats row.
      if (filterNeverInspired) query = query.eq("visibility", "public").is("highlight_inspire_stats", null);
      query = applyBookedFilter(query as never, filterBooked) as typeof query;

      const trimmedSearch = searchQuery.trim();
      if (trimmedSearch) {
        // Escape PostgREST special chars in ilike pattern
        const escaped = trimmedSearch.replace(/[,()]/g, " ");
        const pattern = `%${escaped}%`;
        // Look up matching book_ids by title so we can include them in the OR
        const { data: matchingBooks } = await supabase
          .from("books")
          .select("id")
          .ilike("title", pattern);
        const bookIds = (matchingBooks ?? []).map((b) => b.id);
        const orParts = [`quote.ilike.${pattern}`, `my_notes.ilike.${pattern}`];
        if (bookIds.length > 0) {
          orParts.push(`book_id.in.(${bookIds.join(",")})`);
        }
        query = query.or(orParts.join(","));
      }

      switch (sortBy) {
        case "recent":
          query = query.order("created_at", { ascending: false });
          break;
        case "oldest":
          query = query.order("created_at", { ascending: true });
          break;
        case "no_notes":
          // NULL my_notes first, then oldest-empty/newest non-empty by created_at
          query = query
            .order("my_notes", { ascending: true, nullsFirst: true })
            .order("created_at", { ascending: false });
          break;
        case "no_tags":
          // Postgres compares arrays element-wise, so empty arrays sort first
          // when ordering ascending — gives "no tags first" across the full DB.
          query = query
            .order("tags", { ascending: true, nullsFirst: true })
            .order("created_at", { ascending: false });
          break;
        case "oldest_embedding":
          // NULL-refreshed first, then oldest refresh date — surfaces highlights
          // that need re-embedding the most.
          query = query
            .order("embedding_refreshed_at", { ascending: true, nullsFirst: true })
            .order("created_at", { ascending: true });
          break;
        case "inspire_least":
          // Never-shown (no stats row) first, then fewest shows
          query = query
            .order("highlight_inspire_stats(times_shown)", { ascending: true, nullsFirst: true })
            .order("created_at", { ascending: false });
          break;
        case "inspire_most":
          query = query
            .order("highlight_inspire_stats(times_shown)", { ascending: false, nullsFirst: false })
            .order("created_at", { ascending: false });
          break;
      }

      query = query.range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);
      const { data, count, error } = await query;
      if (error) throw error;

      const rows = (data as unknown as HighlightRow[]) ?? [];
      return { rows, total: count ?? 0 };
    },
    enabled: isAdmin,
  });

  // Lightweight query for which currently-visible IDs lack embeddings.
  // We never SELECT the embedding vector itself — just IDs filtered by IS NULL.
  const visibleIds = (highlightsData?.rows ?? []).map((r) => r.id);
  const { data: missingEmbeddingIds } = useQuery({
    queryKey: ["studio-missing-embeddings", visibleIds],
    queryFn: async () => {
      if (visibleIds.length === 0) return new Set<string>();
      const { data, error } = await supabase
        .from("highlights")
        .select("id")
        .in("id", visibleIds)
        .is("embedding", null);
      if (error) throw error;
      return new Set((data ?? []).map((r) => r.id));
    },
    enabled: isAdmin && visibleIds.length > 0,
  });

  // Admin-only Booked status and Location for the rows on screen. If this read fails the list still shows, without them.
  const { data: adminMetaById, isError: adminMetaFailed } = useQuery({
    queryKey: ["studio-admin-meta", visibleIds],
    queryFn: () => fetchAdminMetaByIds(visibleIds),
    enabled: isAdmin && visibleIds.length > 0,
    retry: 1,
  });
  const showAdminMeta = !adminMetaFailed;
  const columnCount = showAdminMeta ? 10 : 8;

  const selectedMissingCount = Array.from(selectedIds).filter((id) => missingEmbeddingIds?.has(id)).length;

  const generateEmbeddingsForSelected = async () => {
    const ids = Array.from(selectedIds).filter((id) => missingEmbeddingIds?.has(id));
    if (ids.length === 0) return;
    setGeneratingEmbeddings(true);
    try {
      const { data, error } = await supabase.functions.invoke("generate-embeddings", {
        body: { ids },
      });
      if (error) throw error;
      const processed = (data as { processed?: number })?.processed ?? ids.length;
      toast.success(`Embeddings generated for ${processed} highlight${processed === 1 ? "" : "s"}`);
      setSelectedIds(new Set());
      queryClient.invalidateQueries({ queryKey: ["studio-missing-embeddings"] });
      queryClient.invalidateQueries({ queryKey: ["studio-highlights"] });
    } catch (err) {
      console.error(err);
      toast.error("Failed to generate embeddings — please try again");
    } finally {
      setGeneratingEmbeddings(false);
    }
  };

  const forceRegenerateForSelected = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    setForceRegenerating(true);
    try {
      const { data, error } = await supabase.functions.invoke("generate-embeddings", {
        body: { ids, force: true },
      });
      if (error) throw error;
      const processed = (data as { processed?: number })?.processed ?? ids.length;
      toast.success(`Force-regenerated embeddings for ${processed} highlight${processed === 1 ? "" : "s"}`);
      setSelectedIds(new Set());
      queryClient.invalidateQueries({ queryKey: ["studio-missing-embeddings"] });
      queryClient.invalidateQueries({ queryKey: ["studio-highlights"] });
    } catch (err) {
      console.error(err);
      toast.error("Failed to force regenerate — please try again");
    } finally {
      setForceRegenerating(false);
    }
  };

  const toggleRowSelection = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAllVisible = (checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) visibleIds.forEach((id) => next.add(id));
      else visibleIds.forEach((id) => next.delete(id));
      return next;
    });
  };

  // Apply client-side column sort
  const applyColumnSort = (rows: HighlightRow[]): HighlightRow[] => {
    if (!columnSort) return rows;
    const { col, dir } = columnSort;
    const mult = dir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      switch (col) {
        case "quote":
          return mult * a.quote.localeCompare(b.quote);
        case "book":
          return mult * (a.books?.title ?? "").localeCompare(b.books?.title ?? "");
        case "tags":
          return mult * ((a.tags?.length ?? 0) - (b.tags?.length ?? 0));
        case "notes": {
          if (!a.my_notes && !b.my_notes) return 0;
          if (!a.my_notes) return 1;
          if (!b.my_notes) return -1;
          return mult * a.my_notes.localeCompare(b.my_notes);
        }
        case "visibility":
          return mult * (a.visibility ?? "").localeCompare(b.visibility ?? "");
        case "inspire":
          return mult * (inspireShows(a.highlight_inspire_stats) - inspireShows(b.highlight_inspire_stats));
        default:
          return 0;
      }
    });
  };

  const highlights = withAdminMeta(applyColumnSort(highlightsData?.rows ?? []), adminMetaById);
  const totalCount = highlightsData?.total ?? 0;
  const totalPages = Math.ceil(totalCount / PAGE_SIZE);

  const handleColumnSort = (col: string) => {
    setColumnSort((prev) => {
      if (!prev || prev.col !== col) return { col, dir: "asc" };
      if (prev.dir === "asc") return { col, dir: "desc" };
      return null;
    });
  };

  const updateMutation = useMutation({
    mutationFn: async ({ id, updates }: { id: string; updates: Record<string, unknown>; before?: FingerprintFields }) => {
      const { error } = await supabase.from("highlights").update(updates).eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_, { id, updates, before }) => {
      showFeedback(id, "success");
      queryClient.invalidateQueries({ queryKey: ["studio-highlights"] });
      if (before) refreshFingerprintAfterEdit(id, before, updates);
    },
    onError: (_, { id }) => {
      showFeedback(id, "error");
    },
  });

  const showFeedback = (id: string, type: "success" | "error") => {
    setFeedback((prev) => ({ ...prev, [id]: type }));
    setTimeout(() => setFeedback((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    }), 2000);
  };

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const PAGE = 1000;
      let from = 0;
      const all: ExportRow[] = [];

      while (true) {
        const { data, error } = await supabase
          .from("highlights")
          .select(
            "id, quote, tags, my_notes, visibility, source, created_at, embedding_refreshed_at, user_id, books(title, author)",
          )
          // A fixed order, so paging can't repeat or skip a highlight
          .order("id")
          .range(from, from + PAGE - 1);
        if (error) throw error;
        if (!data || data.length === 0) break;
        all.push(...(data as any));
        if (data.length < PAGE) break;
        from += PAGE;
      }

      // The export covers every highlight, so the admin fields are read in full too, not just for the rows on screen
      let exportMeta: Awaited<ReturnType<typeof fetchAllAdminMeta>> | null = null;
      try {
        exportMeta = await fetchAllAdminMeta();
      } catch (err) {
        console.error("Couldn't read booked status / location for export", err);
      }
      const csv = buildHighlightsCsv(all, exportMeta);
      const blob = new Blob(['\uFEFF' + csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const today = new Date().toISOString().slice(0, 10);
      const a = document.createElement("a");
      a.href = url;
      a.download = `glean_highlights_export_${today}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      if (exportMeta) toast.success(`Exported ${all.length} highlights`);
      else toast.warning(`Exported ${all.length} highlights without Booked status and Location (couldn't read them)`);
    } catch (err) {
      console.error("CSV export failed", err);
      toast.error("Export failed — please try again");
    } finally {
      setExporting(false);
    }
  };

  const loadDuplicates = async () => {
    setLoadingDuplicates(true);
    try {
      const PAGE = 1000;
      let from = 0;
      const all: Array<{
        id: string;
        quote: string;
        book_id: string | null;
        tags: string[] | null;
        my_notes: string | null;
        created_at: string;
        books: { title: string | null; author: string | null } | null;
      }> = [];
      // Paginated fetch — explicit columns only, never SELECT *, never embedding
      // eslint-disable-next-line no-constant-condition
      while (true) {
        const { data, error } = await supabase
          .from("highlights")
          .select("id, quote, book_id, tags, my_notes, created_at, books(title, author)")
          .order("id", { ascending: true })
          .range(from, from + PAGE - 1);
        if (error) throw error;
        const batch = (data ?? []) as typeof all;
        all.push(...batch);
        if (batch.length < PAGE) break;
        from += PAGE;
      }

      setDupRows(
        all.map((r) => ({
          id: r.id,
          quote: r.quote,
          book_id: r.book_id,
          tags: r.tags,
          my_notes: r.my_notes,
          created_at: r.created_at,
          book_title: r.books?.title ?? null,
          book_author: r.books?.author ?? null,
        })),
      );
      setShowDuplicates(true);
    } catch (err) {
      console.error("Failed to load duplicates:", err);
      toast.error("Failed to load duplicates");
    } finally {
      setLoadingDuplicates(false);
    }
  };

  const deleteHighlight = async (id: string) => {
    setDeletingId(id);
    try {
      const { error } = await supabase.from("highlights").delete().eq("id", id);
      if (error) throw error;
      queryClient.invalidateQueries({ queryKey: ["studio-highlights"] });
      toast.success("Highlight deleted");
      return true;
    } catch (err) {
      console.error("Delete failed:", err);
      toast.error("Delete failed — please try again");
      return false;
    } finally {
      setDeletingId(null);
    }
  };

  useEffect(() => {
    setPage(0);
  }, [filterBooks, filterTags, filterNoNotes, filterUnrefreshed, filterNeverInspired, filterBooked, sortBy, searchQuery]);

  const truncate = (text: string, max: number) =>
    text.length > max ? text.slice(0, max) + "…" : text;

  const formatRelativeTime = (iso: string | null): string => {
    if (!iso) return "Never";
    const then = new Date(iso).getTime();
    const now = Date.now();
    const diffSec = Math.max(0, Math.floor((now - then) / 1000));
    if (diffSec < 60) return "just now";
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    const diffDay = Math.floor(diffHr / 24);
    if (diffDay < 30) return `${diffDay}d ago`;
    const diffMo = Math.floor(diffDay / 30);
    if (diffMo < 12) return `${diffMo}mo ago`;
    return `${Math.floor(diffMo / 12)}y ago`;
  };

  if (authLoading || adminLoading || !user || !isAdmin) return null;

  return (
    <div className="container mx-auto px-4 py-8 max-w-7xl">
      <Link
        to="/admin"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-6 transition-colors"
      >
        <ArrowLeft className="h-4 w-4" /> Admin
      </Link>
      <h1 className="font-display text-3xl font-semibold text-foreground mb-2">Admin Studio</h1>
      <p className="text-muted-foreground mb-6">Curate highlights — edit tags, notes, and visibility.</p>

      {/* Filter & Sort Bar */}
      <div className="flex flex-wrap items-center gap-3 mb-6 p-4 rounded-lg border bg-card">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search quotes, books, notes..."
            className="h-10 w-72 rounded-md border border-input bg-background pl-9 pr-8 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <MultiSelectFilter
          options={(books ?? []).map((b) => ({ id: b.id, label: b.title }))}
          selected={filterBooks}
          onChange={setFilterBooks}
          emptyLabel="All books"
          manyPrefix="Books"
          searchPlaceholder="Search books…"
          noResults="No books found"
        />

        <MultiTagFilter allTags={allTags} selected={filterTags} onChange={setFilterTags} />

        <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer">
          <Checkbox checked={filterNoNotes} onCheckedChange={(v) => setFilterNoNotes(v === true)} />
          No notes only
        </label>

        <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer">
          <Checkbox checked={filterUnrefreshed} onCheckedChange={(v) => setFilterUnrefreshed(v === true)} />
          Unrefreshed only
        </label>

        <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer">
          <Checkbox checked={filterNeverInspired} onCheckedChange={(v) => setFilterNeverInspired(v === true)} />
          Never shown in Inspire
        </label>

        <Select value={filterBooked} onValueChange={(v) => setFilterBooked(v as BookedFilter)}>
          <SelectTrigger className="w-[180px]" aria-label="Booked status filter"><SelectValue /></SelectTrigger>
          <SelectContent>
            {BOOKED_FILTER_OPTIONS.map((o) => (
              <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Separator orientation="vertical" className="h-8 hidden sm:block" />

        <Select value={sortBy} onValueChange={(v) => setSortBy(v as SortOption)}>
          <SelectTrigger className="w-[180px]"><SelectValue placeholder="Sort by" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="recent">Most recent</SelectItem>
            <SelectItem value="oldest">Oldest first</SelectItem>
            <SelectItem value="no_notes">No notes first</SelectItem>
            <SelectItem value="no_tags">No tags first</SelectItem>
            <SelectItem value="oldest_embedding">Oldest embedding first</SelectItem>
            <SelectItem value="inspire_least">Least shown in Inspire</SelectItem>
            <SelectItem value="inspire_most">Most shown in Inspire</SelectItem>
          </SelectContent>
        </Select>

        <Button
          variant="outline"
          size="sm"
          onClick={loadDuplicates}
          disabled={loadingDuplicates}
          className="gap-2"
        >
          {loadingDuplicates ? <Loader2 className="h-4 w-4 animate-spin" /> : <Copy className="h-4 w-4" />}
          Find Duplicates
        </Button>

        <Button
          variant="outline"
          size="sm"
          onClick={handleExportCsv}
          disabled={exporting}
          className="gap-2"
        >
          {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          {exporting ? "Exporting…" : "Export CSV"}
        </Button>

        <Button
          variant="outline"
          size="sm"
          onClick={() => setShowCoversDialog(true)}
          disabled={showCoversDialog}
          className="gap-2"
        >
          <ImageIcon className="h-4 w-4" />
          Fetch Missing Covers
        </Button>

        {selectedIds.size > 0 && (
          <>
            <Button
              variant="default"
              size="sm"
              onClick={generateEmbeddingsForSelected}
              disabled={generatingEmbeddings || forceRegenerating || selectedMissingCount === 0}
              className="gap-2"
            >
              {generatingEmbeddings ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {generatingEmbeddings ? "Generating…" : `Generate embeddings (${selectedMissingCount})`}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={forceRegenerateForSelected}
              disabled={generatingEmbeddings || forceRegenerating}
              className="gap-2"
            >
              {forceRegenerating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {forceRegenerating ? "Regenerating…" : `Force regenerate (${selectedIds.size})`}
            </Button>
          </>
        )}

        <span className="ml-auto text-xs text-muted-foreground whitespace-nowrap">
          {totalCount} highlights
        </span>
      </div>

      {!showDuplicates && <InspireStatsLine />}

      {showDuplicates ? (
        <DuplicateHighlightPairs
          rows={dupRows}
          refreshing={loadingDuplicates}
          onRefresh={loadDuplicates}
          onClose={() => setShowDuplicates(false)}
        />
      ) : (
      <>
      {adminMetaFailed && (
        <p role="status" className="mb-2 text-xs text-destructive">
          Couldn't load Booked status and Location, so they are hidden.
        </p>
      )}
      {/* Mobile card list */}
      <div className="md:hidden space-y-2">
        {isLoading ? (
          Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="rounded-lg border bg-card p-3">
              <div className="h-5 bg-muted/50 rounded animate-pulse" />
            </div>
          ))
        ) : highlights.length === 0 ? (
          <p className="rounded-lg border bg-card p-8 text-center text-sm text-muted-foreground">
            No highlights found.
          </p>
        ) : (
          highlights.map((h) => {
            const isMissingEmbedding = missingEmbeddingIds?.has(h.id);
            return (
              <div
                key={h.id}
                className="rounded-lg border bg-card p-3 space-y-2 cursor-pointer"
                onClick={() => setEditingHighlight(h)}
              >
                <p className="text-sm text-foreground leading-relaxed">
                  {truncate(h.quote, 80)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {h.books?.title ?? "—"}
                </p>
                {showAdminMeta && h.admin.booked_status && (
                  <Badge variant="outline" className="text-xs border-primary/40 text-primary">{h.admin.booked_status}</Badge>
                )}
                {(h.tags ?? []).length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {h.tags!.map((tag) => (
                      <Badge key={tag} variant="secondary" className="text-xs">{tag}</Badge>
                    ))}
                  </div>
                )}
                <div
                  className="flex items-center justify-between pt-1"
                  onClick={(e) => e.stopPropagation()}
                >
                  <Checkbox
                    checked={selectedIds.has(h.id)}
                    onCheckedChange={() => toggleRowSelection(h.id)}
                    aria-label="Select row"
                  />
                  <div className="flex items-center gap-1 text-[10px] text-muted-foreground/70">
                    {isMissingEmbedding && (
                      <Sparkles className="h-3 w-3 text-destructive" aria-label="Missing embedding" />
                    )}
                    <span>{formatRelativeTime(h.embedding_refreshed_at)}</span>
                    {h.visibility === "public" && <span>· Inspire {inspireShows(h.highlight_inspire_stats)}</span>}
                  </div>
                  <div className="flex items-center gap-1">
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setEditingHighlight(h)}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10"
                      onClick={() => setConfirmDeleteId(h.id)}
                      disabled={deletingId === h.id}
                      aria-label="Delete highlight"
                    >
                      {deletingId === h.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                    </Button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Table */}
      <div className="hidden md:block rounded-lg border bg-card overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b bg-muted/50">
              <th className="p-3 w-[40px]">
                <Checkbox
                  checked={visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id))}
                  onCheckedChange={(v) => toggleAllVisible(v === true)}
                  aria-label="Select all visible"
                />
              </th>
              <SortableHeader label="Quote" colKey="quote" columnSort={columnSort} onSort={handleColumnSort} className="w-[27%]" />
              <SortableHeader label="Book" colKey="book" columnSort={columnSort} onSort={handleColumnSort} className="w-[14%]" />
              <SortableHeader label="Tags" colKey="tags" columnSort={columnSort} onSort={handleColumnSort} className="w-[16%]" />
              <SortableHeader label="Notes" colKey="notes" columnSort={columnSort} onSort={handleColumnSort} className="w-[12%]" />
              <SortableHeader label="Visibility" colKey="visibility" columnSort={columnSort} onSort={handleColumnSort} className="w-[9%]" />
              <SortableHeader label="Inspire" colKey="inspire" columnSort={columnSort} onSort={handleColumnSort} className="w-[9%]" />
              {showAdminMeta && (
                <>
                  <th className="text-left p-3 font-medium text-muted-foreground w-[8%]">Booked</th>
                  <th className="text-left p-3 font-medium text-muted-foreground w-[10%]">Location</th>
                </>
              )}
              <th className="text-center p-3 font-medium text-muted-foreground w-[13%]"></th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <tr key={i} className="border-b">
                  <td colSpan={columnCount} className="p-3"><div className="h-5 bg-muted/50 rounded animate-pulse" /></td>
                </tr>
              ))
            ) : highlights.length === 0 ? (
              <tr>
                <td colSpan={columnCount} className="p-8 text-center text-muted-foreground">No highlights found.</td>
              </tr>
            ) : (
              highlights.map((h) => {
                const isMissingEmbedding = missingEmbeddingIds?.has(h.id);
                return (
                <tr key={h.id} className="border-b hover:bg-muted/30 cursor-pointer" onDoubleClick={() => setEditingHighlight(h)}>
                  <td className="p-3" onClick={(e) => e.stopPropagation()}>
                    <Checkbox
                      checked={selectedIds.has(h.id)}
                      onCheckedChange={() => toggleRowSelection(h.id)}
                      aria-label="Select row"
                    />
                  </td>
                  <td className="p-3 text-foreground leading-relaxed">{truncate(h.quote, 100)}</td>
                  <td className="p-3 text-muted-foreground">{h.books?.title ?? "—"}</td>
                  <td className="p-3">
                    <div className="flex flex-wrap gap-1">
                      {(h.tags ?? []).length > 0
                        ? h.tags!.map((tag) => <Badge key={tag} variant="secondary" className="text-xs">{tag}</Badge>)
                        : <span className="text-xs text-muted-foreground/60 italic">no tags</span>}
                    </div>
                  </td>
                  <td className="p-3 text-xs text-muted-foreground">
                    {h.my_notes ? truncate(h.my_notes, 50) : <span className="text-muted-foreground/60 italic">no notes</span>}
                  </td>
                  <td className="p-3">
                    <Badge variant={h.visibility === "public" ? "outline" : "secondary"} className="text-xs">
                      {h.visibility === "public" ? "Public" : "Private"}
                    </Badge>
                  </td>
                  <td className="p-3 text-xs text-muted-foreground tabular-nums">
                    {h.visibility === "public" ? inspireShows(h.highlight_inspire_stats) : "—"}
                  </td>
                  {showAdminMeta && (
                    <>
                      <td className="p-3 text-xs text-muted-foreground">{h.admin.booked_status ?? ""}</td>
                      <td className="p-3 text-xs text-muted-foreground">
                        <span className="block max-w-[140px] truncate" title={h.admin.location ?? undefined}>
                          {h.admin.location ?? ""}
                        </span>
                      </td>
                    </>
                  )}
                  <td className="p-3 text-center">
                    {feedback[h.id] === "success" ? (
                      <Check className="h-4 w-4 text-primary mx-auto" />
                    ) : feedback[h.id] === "error" ? (
                      <AlertCircle className="h-4 w-4 text-destructive mx-auto" />
                    ) : (
                      <div className="flex items-center justify-center gap-1">
                        {isMissingEmbedding && (
                          <Sparkles className="h-3.5 w-3.5 text-destructive" aria-label="Missing embedding" />
                        )}
                        <span
                          className="text-[10px] text-muted-foreground/70 whitespace-nowrap"
                          title={h.embedding_refreshed_at ? new Date(h.embedding_refreshed_at).toLocaleString() : "Never refreshed"}
                        >
                          {formatRelativeTime(h.embedding_refreshed_at)}
                        </span>
                        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setEditingHighlight(h)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-destructive hover:text-destructive hover:bg-destructive/10"
                          onClick={(e) => { e.stopPropagation(); setConfirmDeleteId(h.id); }}
                          disabled={deletingId === h.id}
                          aria-label="Delete highlight"
                        >
                          {deletingId === h.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                        </Button>
                      </div>
                    )}
                  </td>
                </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-3 mt-6">
          <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}>
            <ChevronLeft className="h-4 w-4 mr-1" /> Prev
          </Button>
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <span>Page</span>
            <input
              type="number"
              min={1}
              max={totalPages}
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  const n = parseInt(pageInput, 10);
                  if (Number.isFinite(n)) {
                    const clamped = Math.max(1, Math.min(totalPages, n));
                    setPage(clamped - 1);
                    setPageInput(String(clamped));
                  } else {
                    setPageInput(String(page + 1));
                  }
                  (e.target as HTMLInputElement).blur();
                }
              }}
              onBlur={() => {
                const n = parseInt(pageInput, 10);
                if (Number.isFinite(n)) {
                  const clamped = Math.max(1, Math.min(totalPages, n));
                  setPage(clamped - 1);
                  setPageInput(String(clamped));
                } else {
                  setPageInput(String(page + 1));
                }
              }}
              className="h-8 w-16 rounded-md border border-input bg-background px-2 text-center text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <span>of {totalPages}</span>
          </div>
          <Button variant="outline" size="sm" disabled={page >= totalPages - 1} onClick={() => setPage(page + 1)}>
            Next <ChevronRight className="h-4 w-4 ml-1" />
          </Button>
        </div>
      )}
      </>
      )}

      {/* Row delete confirmation */}
      <AlertDialog open={!!confirmDeleteId} onOpenChange={(open) => { if (!open) setConfirmDeleteId(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this highlight?</AlertDialogTitle>
            <AlertDialogDescription>This cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                if (confirmDeleteId) {
                  const id = confirmDeleteId;
                  setConfirmDeleteId(null);
                  await deleteHighlight(id);
                }
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Edit Panel */}
      <EditPanel
        highlight={editingHighlight}
        allTags={allTags}
        onClose={() => setEditingHighlight(null)}
        onSave={(id, updates) => {
          updateMutation.mutate({
            id,
            updates,
            before: editingHighlight
              ? { quote: editingHighlight.quote, tags: editingHighlight.tags, my_notes: editingHighlight.my_notes }
              : undefined,
          }, {
            onSuccess: () => setEditingHighlight(null),
          });
        }}
        saving={updateMutation.isPending}
      />
      <FetchCoversDialog open={showCoversDialog} onOpenChange={setShowCoversDialog} />
    </div>
  );
};

// --- Slide-out edit panel ---

/**
 * EditPanel persisted state (sessionStorage) — survives window switch / PWA backgrounding.
 * Keys derived from `${ADMIN_EDIT_DRAFT_PREFIX}_${highlight.id}`:
 *   • _quote, _tags, _notes, _visibility, _tagInput
 * Cleared on: save success and cancel (via clearDraft()).
 * Hydrated from the `highlight` prop on mount / id change.
 */
interface EditPanelProps {
  highlight: HighlightRow | null;
  allTags: string[];
  onClose: () => void;
  onSave: (id: string, updates: Record<string, unknown>) => void;
  saving: boolean;
}

const EditPanel = ({ highlight, allTags, onClose, onSave, saving }: EditPanelProps) => {
  const queryClient = useQueryClient();
  const draftKey = `${ADMIN_EDIT_DRAFT_PREFIX}_${highlight?.id ?? "none"}`;

  const [quote, setQuote, clearQuote] = useSessionStorageState<string>(`${draftKey}_quote`, "");
  const [tags, setTags, clearTags] = useSessionStorageState<string[]>(`${draftKey}_tags`, []);
  const [notes, setNotes, clearNotes] = useSessionStorageState<string>(`${draftKey}_notes`, "");
  const [visibility, setVisibility, clearVisibility] = useSessionStorageState<string>(`${draftKey}_visibility`, "public");
  const [tagInput, setTagInput, clearTagInput] = useSessionStorageState<string>(`${draftKey}_tagInput`, "");

  const [pendingTaxonomyTag, setPendingTaxonomyTag] = useState<string | null>(null);
  const [suggestedTags, setSuggestedTags] = useState<string[]>([]);
  const [suggesting, setSuggesting] = useState(false);
  const [hasFetchedSuggestions, setHasFetchedSuggestions] = useState(false);
  const [lastSuggestedQuote, setLastSuggestedQuote] = useState<string>("");
  // This page is admin-only, so the fields are on whenever a highlight is open
  const adminMeta = useAdminMeta(highlight?.id, !!highlight);

  // Always hydrate from the highlight prop on open / id change. sessionStorage
  // is for surviving window switches mid-edit, not for restoring a previous
  // session's draft over fresh server data.
  useEffect(() => {
    if (!highlight) return;
    setQuote(highlight.quote);
    setTags(highlight.tags ?? []);
    setNotes(highlight.my_notes ?? "");
    setVisibility(highlight.visibility ?? "public");
    setTagInput("");
    setPendingTaxonomyTag(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlight?.id, open]);

  const clearDraft = () => {
    clearQuote();
    clearTags();
    clearNotes();
    clearVisibility();
    clearTagInput();
    setSuggestedTags([]);
    setHasFetchedSuggestions(false);
    setLastSuggestedQuote("");
    setPendingTaxonomyTag(null);
  };

  const handleSuggestTags = async () => {
    const q = quote.trim();
    if (q.length < 20 || suggesting) return;
    setSuggesting(true);
    try {
      const { data, error } = await supabase.functions.invoke("suggest-tags", {
        body: {
          quote: q,
          bookTitle: highlight?.books?.title ?? undefined,
          tags: allTags,
        },
      });
      if (error) throw error;
      const returned = Array.isArray(data?.tags) ? (data.tags as string[]) : [];
      setSuggestedTags(returned);
      setLastSuggestedQuote(q);
      setHasFetchedSuggestions(true);
    } catch (err) {
      console.error(err);
      toast.error("Couldn't fetch suggestions");
    } finally {
      setSuggesting(false);
    }
  };

  useEffect(() => {
    if (!hasFetchedSuggestions) return;
    if (Math.abs(quote.length - lastSuggestedQuote.length) > 10) {
      setSuggestedTags([]);
      setHasFetchedSuggestions(false);
      setLastSuggestedQuote("");
    }
  }, [quote, hasFetchedSuggestions, lastSuggestedQuote]);

  const addTag = (tag: string) => {
    const t = tag.trim();
    if (!t) { setTagInput(""); return; }
    const canonical = allTags.find(
      (existing) => existing.toLowerCase() === t.toLowerCase()
    ) ?? toTitleCase(t);
    if (!tags.some((existing) => existing.toLowerCase() === canonical.toLowerCase())) {
      setTags([...tags, canonical]);
    }
    // Check if tag is off-taxonomy (not in allTags)
    const isOffTaxonomy = !allTags.some(
      (existing) => existing.toLowerCase() === canonical.toLowerCase()
    );
    if (isOffTaxonomy) {
      setPendingTaxonomyTag(canonical);
    }
    setTagInput("");
  };

  const removeTag = (tag: string) => setTags(tags.filter((t) => t !== tag));

  const input = tagInput.toLowerCase();
  const filteredSuggestions = allTags
    .filter((t) =>
      !tags.some((existing) => existing.toLowerCase() === t.toLowerCase())
      && t.toLowerCase().includes(input)
    )
    .sort((a, b) => {
      const aLower = a.toLowerCase();
      const bLower = b.toLowerCase();
      const aStarts = aLower.startsWith(input);
      const bStarts = bLower.startsWith(input);
      if (aStarts && !bStarts) return -1;
      if (!aStarts && bStarts) return 1;
      return aLower.localeCompare(bLower);
    })
    .slice(0, 20);

  const handleSave = async () => {
    if (!highlight) return;
    try {
      await adminMeta.save();
      // The table, badges and booked filter show the new values without a reload
      queryClient.invalidateQueries({ queryKey: ["studio-admin-meta"] });
    } catch (err) {
      console.error(err);
      toast.error("Location and booked status didn't save. Nothing was changed.");
      return;
    }
    onSave(highlight.id, {
      quote,
      tags,
      my_notes: notes || null,
      visibility,
    });
    clearDraft();
  };

  const handleClose = () => {
    clearDraft();
    onClose();
  };

  return (
    <Sheet open={!!highlight} onOpenChange={(open) => { if (!open) handleClose(); }}>
      <SheetContent side="right" className="w-full sm:w-[480px] sm:max-w-[480px] overflow-y-auto">
        <SheetHeader>
          <SheetTitle>Edit Highlight</SheetTitle>
          <SheetDescription className="text-xs">
            {highlight?.books?.title ?? "Unknown book"}
          </SheetDescription>
        </SheetHeader>

        <div className="space-y-6 mt-6">
          <div className="space-y-2">
            <label className="text-sm font-medium text-foreground">Quote</label>
            <Textarea value={quote} onChange={(e) => setQuote(e.target.value)} rows={6} className="text-sm leading-relaxed" />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium text-foreground">Tags</label>
              <button
                type="button"
                onClick={handleSuggestTags}
                disabled={quote.trim().length < 20 || suggesting}
                className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:text-primary/80 disabled:text-muted-foreground disabled:cursor-not-allowed transition-colors"
              >
                {suggesting
                  ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  : <Sparkles className="h-3.5 w-3.5" />}
                {suggesting ? "Suggesting…" : "Suggest tags"}
              </button>
            </div>
            {!suggesting && suggestedTags.filter(s => !tags.includes(s)).length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {suggestedTags.filter(s => !tags.includes(s)).map(s => (
                  <button key={s} type="button"
                    onClick={() => { addTag(s); setSuggestedTags(p => p.filter(x => x !== s)); }}
                    className="rounded-full bg-primary/10 text-primary hover:bg-primary/20 px-3 py-1 text-xs font-medium transition-colors">
                    + {s}
                  </button>
                ))}
              </div>
            )}
            {!suggesting && hasFetchedSuggestions && suggestedTags.filter(s => !tags.includes(s)).length === 0 && (
              <span className="block text-xs text-muted-foreground italic">
                No suggestions available
              </span>
            )}
            <div className="flex flex-wrap gap-1.5 mb-2">
              {tags.map((tag) => (
                <Badge key={tag} variant="secondary" className="gap-1 cursor-pointer" onClick={() => removeTag(tag)}>
                  {tag}
                  <X className="h-3 w-3" />
                </Badge>
              ))}
            </div>
            {pendingTaxonomyTag && (
              <div className="flex items-center gap-2 mt-2 p-2 rounded-md bg-primary/5 border border-primary/20">
                <p className="text-xs text-muted-foreground flex-1">
                  '{pendingTaxonomyTag}' is a new tag. Add to taxonomy?
                </p>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const { error } = await supabase
                        .from("tags")
                        .insert({ name: pendingTaxonomyTag });
                      if (error) throw error;
                      queryClient.invalidateQueries({ queryKey: ["tags-table"] });
                      toast.success(`'${pendingTaxonomyTag}' added to taxonomy`);
                    } catch {
                      toast.error("Failed to add to taxonomy");
                    }
                    setPendingTaxonomyTag(null);
                  }}
                  className="text-xs text-primary font-medium hover:text-primary/80 transition-colors"
                >
                  Add
                </button>
                <button
                  type="button"
                  onClick={() => setPendingTaxonomyTag(null)}
                  className="text-xs text-muted-foreground hover:text-foreground transition-colors"
                >
                  Dismiss
                </button>
              </div>
            )}
            <div className="relative flex items-center gap-2">
              <input
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.key === "Enter" || e.key === "," || e.keyCode === 13) && tagInput.trim()) {
                    e.preventDefault();
                    addTag(tagInput);
                  }
                }}
                enterKeyHint="done"
                placeholder="Add tag…"
                className="h-8 min-w-0 flex-1 rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              />
              {tagInput.trim() && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 shrink-0 px-3 text-xs"
                  onClick={() => addTag(tagInput)}
                >
                  Add
                </Button>
              )}
              {tagInput && filteredSuggestions.length > 0 && (
                <div className="absolute z-10 top-full left-0 mt-1 w-full bg-card border rounded-md shadow-md max-h-40 overflow-y-auto">
                  {filteredSuggestions.map((s) => (
                    <button
                      key={s}
                      className="block w-full text-left px-3 py-1.5 text-sm hover:bg-muted transition-colors"
                      onMouseDown={(e) => { e.preventDefault(); addTag(s); }}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium text-foreground">Personal Notes</label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={4} placeholder="Add your notes…" className="text-sm" />
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium text-foreground">Visibility</label>
            <div className="flex gap-2">
              <Button variant={visibility === "public" ? "default" : "outline"} size="sm" onClick={() => setVisibility("public")}>Public</Button>
              <Button variant={visibility === "private" ? "default" : "outline"} size="sm" onClick={() => setVisibility("private")}>Private</Button>
            </div>
          </div>

          <AdminMetaFields meta={adminMeta} />

          <Separator />

          <div className="flex gap-3">
            <Button onClick={handleSave} disabled={saving || adminMeta.saving} className="flex-1">{saving ? "Saving…" : "Save"}</Button>
            <Button variant="outline" onClick={handleClose} className="flex-1">Cancel</Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
};

export default AdminStudioHighlights;
