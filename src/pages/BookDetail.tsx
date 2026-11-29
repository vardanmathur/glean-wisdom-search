import { useEffect, useMemo, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type Highlight, getAmazonUrl, getBookByTitle, getGoodreadsUrl, getHighlightsByBook } from "@/lib/data";
import HighlightCard from "@/components/HighlightCard";
import BookCover from "@/components/BookCover";
import SortFilterBar, { SortOption } from "@/components/SortFilterBar";
import { useHighlightSaveCounts } from "@/hooks/useHighlightSaves";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { useAuth } from "@/context/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { BookOpen, ArrowLeft, Loader2, ShoppingCart, Pencil, RefreshCw, Plus, Trash2 } from "lucide-react";
import AddHighlightModal from "@/components/studio/AddHighlightModal";
import { useAllTags } from "@/hooks/useAllTags";
import QuoteSearchBox from "@/components/QuoteSearchBox";
import { filterByQuote } from "@/lib/quoteSearch";

const MIN_HIGHLIGHTS_FOR_SUMMARY = 10;
const SEARCH_DEBOUNCE_MS = 150;

const BookDetail = () => {
  const { title } = useParams();
  const decodedTitle = decodeURIComponent(title || "");
  const { isAdmin } = useIsAdmin();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const allTags = useAllTags();
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const { data: book, isLoading } = useQuery({
    queryKey: ["book", decodedTitle],
    queryFn: () => getBookByTitle(decodedTitle),
    enabled: !!decodedTitle,
  });

  const { data: bookHighlights = [] } = useQuery({
    queryKey: ["book-highlights", book?.id],
    queryFn: () => getHighlightsByBook(book!.id),
    enabled: !!book?.id,
  });

  const [sort, setSort] = useState<SortOption>("most-saved");
  const highlightIds = useMemo(() => bookHighlights.map((h) => h.id), [bookHighlights]);
  const { data: saveCounts } = useHighlightSaveCounts(highlightIds);
  const [addHighlightOpen, setAddHighlightOpen] = useState(false);

  // Search within this book: filters what is already loaded, a moment after typing stops
  const [searchText, setSearchText] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const clearSearch = () => {
    setSearchText("");
    setSearchQuery("");
  };
  useEffect(() => {
    const timer = setTimeout(() => setSearchQuery(searchText), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchText]);
  useEffect(clearSearch, [decodedTitle]);

  const initialBook = useMemo(() => {
    if (!book) return undefined;
    return {
      id: book.id,
      title: book.title,
      author: book.author,
      coverImageUrl: book.coverImageUrl ?? undefined,
      coverCachedUrl: book.coverCachedUrl,
      coverCachedFrom: book.coverCachedFrom,
      isbn: book.isbn ?? undefined,
      pending: false,
    };
  }, [book]);

  // --- Summary state ---
  const [summary, setSummary] = useState<string>("");
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [manuallyEdited, setManuallyEdited] = useState(false);
  const [summaryFailed, setSummaryFailed] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editText, setEditText] = useState("");
  const [saving, setSaving] = useState(false);

  const enoughHighlights = bookHighlights.length >= MIN_HIGHLIGHTS_FOR_SUMMARY;

  const fetchSummary = useMemo(
    () => async () => {
      if (!book?.id || !enoughHighlights) return;
      setSummaryLoading(true);
      setSummaryFailed(false);
      try {
        // Read cache for manually_edited flag
        const { data: cached } = await supabase
          .from("book_summaries")
          .select("summary, manually_edited")
          .eq("book_id", book.id)
          .maybeSingle();

        if (cached?.manually_edited) {
          setSummary(cached.summary);
          setManuallyEdited(true);
          setSummaryLoading(false);
          return;
        }

        const quotes = bookHighlights.slice(0, 20).map((h) => h.text);
        const { data, error } = await supabase.functions.invoke("generate-book-summary", {
          body: {
            bookId: book.id,
            bookTitle: book.title,
            author: book.author,
            highlights: quotes,
          },
        });

        if (error || !data?.summary) {
          setSummaryFailed(true);
          setSummary("");
          setManuallyEdited(false);
        } else {
          setSummary(data.summary);
          setManuallyEdited(false);
        }
      } catch (e) {
        console.error("Summary fetch failed:", e);
        setSummaryFailed(true);
      } finally {
        setSummaryLoading(false);
      }
    },
    [book?.id, book?.title, book?.author, bookHighlights, enoughHighlights]
  );

  useEffect(() => {
    if (book?.id && bookHighlights.length > 0 && enoughHighlights) {
      fetchSummary();
    } else if (book?.id && bookHighlights.length > 0 && !enoughHighlights) {
      setSummary("");
      setSummaryFailed(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book?.id, bookHighlights.length, enoughHighlights]);

  const handleRegenerate = async () => {
    if (!book?.id) return;
    setSummary("");
    setSummaryLoading(true);
    const { error: deleteError } = await supabase
      .from("book_summaries")
      .delete()
      .eq("book_id", book.id);
    if (deleteError) {
      toast({ title: "Could not clear cache", description: deleteError.message, variant: "destructive" });
      setSummaryLoading(false);
      return;
    }
    await fetchSummary();
  };

  const openEdit = () => {
    setEditText(summary);
    setEditOpen(true);
  };

  const handleSaveEdit = async () => {
    if (!book?.id) return;
    setSaving(true);
    const trimmed = editText.trim();

    // Try update first; if no row, insert.
    const { data: existing } = await supabase
      .from("book_summaries")
      .select("id")
      .eq("book_id", book.id)
      .maybeSingle();

    let dbError: string | null = null;
    if (existing) {
      const { error } = await supabase
        .from("book_summaries")
        .update({ summary: trimmed, manually_edited: true })
        .eq("book_id", book.id);
      if (error) dbError = error.message;
    } else {
      const { error } = await supabase
        .from("book_summaries")
        .insert({ book_id: book.id, summary: trimmed, manually_edited: true });
      if (error) dbError = error.message;
    }

    setSaving(false);
    if (dbError) {
      toast({ title: "Save failed", description: dbError, variant: "destructive" });
      return;
    }
    setSummary(trimmed);
    setManuallyEdited(true);
    setSummaryFailed(false);
    setEditOpen(false);
    toast({ title: "Summary updated" });
  };

  const handleDeleteHighlight = async (highlightId: string) => {
    if (!window.confirm("Delete this highlight?")) return;
    setDeletingId(highlightId);
    const { error } = await supabase.from("highlights").delete().eq("id", highlightId);
    if (error) {
      console.error(error);
      toast({ title: "Failed to delete highlight", variant: "destructive" });
      setDeletingId(null);
      return;
    }
    queryClient.setQueryData<Highlight[]>(["book-highlights", book?.id], (prev) =>
      prev ? prev.filter((hl) => hl.id !== highlightId) : prev
    );
    setDeletingId(null);
  };

  const sortedHighlights = useMemo(() => {
    const list = [...bookHighlights];
    switch (sort) {
      case "most-saved":
        return list.sort(
          (a, b) => (saveCounts?.get(b.id) ?? 0) - (saveCounts?.get(a.id) ?? 0)
        );
      case "longest":
        return list.sort((a, b) => b.text.length - a.text.length);
      case "shortest":
        return list.sort((a, b) => a.text.length - b.text.length);
      default:
        return list;
    }
  }, [bookHighlights, sort, saveCounts]);

  const shownHighlights = useMemo(() => filterByQuote(sortedHighlights, searchQuery), [sortedHighlights, searchQuery]);
  const searching = searchQuery.trim() !== "";

  if (isLoading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  if (!book) {
    return (
      <div className="container mx-auto max-w-2xl px-4 py-8 text-center">
        <p className="text-muted-foreground">Book not found.</p>
        <Link to="/books" className="text-primary hover:underline text-sm mt-2 inline-block">
          Go home
        </Link>
      </div>
    );
  }

  const showFallback = !enoughHighlights || summaryFailed;
  const goodreadsSearchUrl = `https://www.goodreads.com/search?q=${encodeURIComponent(
    `${book.title} ${book.author}`
  )}`;

  return (
    <div className="container mx-auto max-w-2xl px-4 py-8">
      <Link
        to="/books"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-6 transition-colors"
      >
        <ArrowLeft className="h-4 w-4" /> Back
      </Link>

      <div className="flex gap-6 mb-8">
        <BookCover
          title={book.title}
          author={book.author}
          sourceUrl={book.coverImageUrl}
          cachedUrl={book.coverCachedUrl}
          cachedFrom={book.coverCachedFrom}
          bookId={book.id}
          className="h-32 w-24 shrink-0 rounded-lg bg-primary/10"
          textClassName="text-xs"
        />
        <div>
          <h1 className="font-display text-xl sm:text-3xl text-foreground">{book.title}</h1>
          <p className="text-muted-foreground mt-1">{book.author}</p>
          <TooltipProvider delayDuration={0}>
            <div className="mt-2 flex items-center gap-3">
              <Tooltip>
                <TooltipTrigger asChild>
                  <a
                    href={getAmazonUrl(book.title, book.author)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center rounded-md p-1 text-muted-foreground/80 hover:text-teal-600 dark:hover:text-teal-400 transition-colors"
                    aria-label="Buy on Amazon"
                  >
                    <ShoppingCart className="h-4 w-4" />
                  </a>
                </TooltipTrigger>
                <TooltipContent>Buy on Amazon</TooltipContent>
              </Tooltip>

              <Tooltip>
                <TooltipTrigger asChild>
                  <a
                    href={getGoodreadsUrl(book.title, book.author)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center rounded-md p-1 text-muted-foreground/80 hover:text-teal-600 dark:hover:text-teal-400 transition-colors"
                    aria-label="See on Goodreads"
                  >
                    <BookOpen className="h-4 w-4" />
                  </a>
                </TooltipTrigger>
                <TooltipContent>See on Goodreads</TooltipContent>
              </Tooltip>
            </div>
          </TooltipProvider>
          {book.description && (
            <p className="text-sm text-muted-foreground mt-3 leading-relaxed">{book.description}</p>
          )}
        </div>
      </div>

      {/* About this book */}
      <section className="mb-8">
        <div className="flex items-center justify-between">
          <span className="text-xs uppercase tracking-wider text-muted-foreground">
            About this book
          </span>
          {isAdmin && (
            <div className="flex items-center gap-1">
              {!manuallyEdited && summary && !summaryLoading && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleRegenerate}
                  className="h-7 px-2 text-xs"
                >
                  <RefreshCw className="h-3 w-3 mr-1" />
                  Regenerate
                </Button>
              )}
              {(summary || showFallback) && (
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={openEdit}
                  className="h-7 w-7"
                  aria-label="Edit summary"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          )}
        </div>

        {summaryLoading ? (
          <div className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Generating summary...
          </div>
        ) : summary ? (
          <p className="text-sm text-muted-foreground leading-relaxed mt-2">{summary}</p>
        ) : (
          <div className="mt-2 text-sm text-muted-foreground leading-relaxed">
            Not enough highlights for a full summary yet.{" "}
            <a
              href={goodreadsSearchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary hover:underline"
            >
              Learn more on Goodreads →
            </a>
          </div>
        )}
      </section>

      <div className="flex items-center justify-between mb-4">
        <h2 className="font-display text-xl text-foreground">
          Highlights ({searching ? `${shownHighlights.length} of ${bookHighlights.length}` : bookHighlights.length})
        </h2>
        {user && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setAddHighlightOpen(true)}
            className="gap-1.5"
          >
            <Plus className="h-4 w-4" />
            Add highlight
          </Button>
        )}
      </div>
      {(bookHighlights.length > 1 || searchText !== "") && (
        <SortFilterBar
          sort={sort}
          onSortChange={setSort}
          options={["most-saved", "longest", "shortest"]}
        >
          <QuoteSearchBox value={searchText} onChange={setSearchText} onClear={clearSearch} />
        </SortFilterBar>
      )}
      {searching && shownHighlights.length === 0 && (
        <p className="text-sm text-muted-foreground">No highlights match</p>
      )}
      <div className="space-y-4">
        {shownHighlights.map((h, i) => {
          const canDelete = isAdmin || h.userId === user?.id;
          return (
            <div key={h.id} className="relative">
              <HighlightCard highlight={h} index={i} />
              {canDelete && (
                <button
                  type="button"
                  onClick={() => handleDeleteHighlight(h.id)}
                  disabled={deletingId === h.id}
                  className="absolute top-3 right-3 z-20 flex items-center justify-center h-7 w-7 rounded-md text-muted-foreground/40 hover:text-destructive transition-colors disabled:opacity-50"
                  title="Delete highlight"
                  aria-label="Delete highlight"
                >
                  {deletingId === h.id ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Trash2 className="h-4 w-4" />
                  )}
                </button>
              )}
            </div>
          );
        })}
      </div>

      <AddHighlightModal
        open={addHighlightOpen}
        onOpenChange={setAddHighlightOpen}
        initialBook={initialBook}
        allTags={allTags}
        onCreated={() => {
          if (book) {
            queryClient.invalidateQueries({ queryKey: ["book-highlights", book.id] });
          }
        }}
      />

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit book summary</DialogTitle>
          </DialogHeader>
          <Textarea
            value={editText}
            onChange={(e) => setEditText(e.target.value)}
            rows={6}
            placeholder="Write the summary..."
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={handleSaveEdit} disabled={saving || !editText.trim()}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default BookDetail;
