import { useRef } from "react";
import { useSearchParams, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  searchHighlightsSemantic,
  getRecommendedBooks,
  synthesiseWisdom,
  fetchHighlightsByIds,
} from "@/lib/data";
import { toBookTile, type BookTile, type Highlight } from "@/lib/data";
import HighlightCard from "@/components/HighlightCard";
import BookCover from "@/components/BookCover";
import BookCard from "@/components/BookCard";
import DownloadWorksheetButton from "@/components/DownloadWorksheetButton";
import RefineThread from "@/components/RefineThread";
import { useAuth } from "@/context/AuthContext";
import { useSessionStorageState } from "@/hooks/useSessionStorageState";
import { addedAcrossTurns, foundLabel, uniqueById, type RefineTurn } from "@/lib/refine";
import { ArrowLeft, Leaf } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Separator } from "@/components/ui/separator";
import ReactMarkdown from "react-markdown";
import { Button } from "@/components/ui/button";
import { logSearch } from "@/lib/searchLog";

const SECTION_LABELS = [
  "MY UNDERSTANDING OF YOUR PROBLEM",
  "WHAT THE BOOKS SUGGEST",
  "ONE THING WORTH TRYING",
  "A BOOK WORTH READING",
  "SOMETHING TO SIT WITH",
] as const;

function parseSynthesisSections(text: string): { label: string; content: string }[] {
  const sections: { label: string; content: string }[] = [];

  for (let i = 0; i < SECTION_LABELS.length; i++) {
    const label = SECTION_LABELS[i];
    const startIdx = text.indexOf(label);
    if (startIdx === -1) continue;

    const contentStart = startIdx + label.length;
    const nextLabel = SECTION_LABELS[i + 1];
    const endIdx = nextLabel ? text.indexOf(nextLabel) : -1;
    const content = (endIdx === -1 ? text.slice(contentStart) : text.slice(contentStart, endIdx)).trim();

    if (content) {
      sections.push({ label, content });
    }
  }

  return sections;
}

function getUniqueBooks(highlights: Highlight[]): BookTile[] {
  const seen = new Set<string>();
  const books: BookTile[] = [];
  for (const h of highlights) {
    const key = `${h.bookTitle}::${h.author}`;
    if (!seen.has(key)) {
      seen.add(key);
      books.push(toBookTile(h));
    }
  }
  return books;
}

const SynthesisCard = ({
  synthesis,
  isLoading,
  highlightCount,
  onRetry,
  retrying = false,
}: {
  synthesis: string;
  isLoading: boolean;
  highlightCount: number;
  /** Given only when an answer was expected. An empty answer then shows a failure card with a retry button. */
  onRetry?: () => void;
  retrying?: boolean;
}) => {
  if (!isLoading && !synthesis) {
    if (!onRetry) return null;
    return (
      <div className="rounded-xl border border-primary/20 bg-primary/5 p-8 mb-8 card-shadow-hover">
        <div className="flex items-center gap-2 mb-5">
          <Leaf className="h-4 w-4 text-primary" />
          <h2 className="text-sm font-medium tracking-[0.2em] text-primary uppercase">Glean's take</h2>
        </div>
        <p className="text-base text-foreground">Couldn't generate Glean's take — try again</p>
        <Button type="button" variant="outline" className="mt-4 h-11" onClick={onRetry} disabled={retrying}>
          {retrying ? "Trying again\u2026" : "Try again"}
        </Button>
      </div>
    );
  }

  const sections = synthesis ? parseSynthesisSections(synthesis) : [];
  const hasSections = sections.length > 0;

  return (
    <div className="rounded-xl border border-primary/20 bg-primary/5 p-8 mb-8 card-shadow-hover">
      <div className="flex items-center gap-2 mb-5">
        <Leaf className="h-4 w-4 text-primary" />
        <h2 className="text-sm font-medium tracking-[0.2em] text-primary uppercase">
          Glean's take
        </h2>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-[95%]" />
          <Skeleton className="h-4 w-[85%]" />
          <Skeleton className="h-4 w-[60%]" />
          <Separator className="my-4 bg-primary/20" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-[90%]" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-[80%]" />
          <p className="text-xs text-muted-foreground mt-4 italic">
            Finding wisdom for your question…
          </p>
        </div>
      ) : hasSections ? (
        <div className="space-y-5">
          {sections.map((section, i) => (
            <div key={section.label}>
              {i > 0 && <Separator className="mb-5 bg-primary/20" />}
              <h3 className="text-xs font-semibold tracking-widest text-primary uppercase mb-2">
                {section.label}
              </h3>
              <div className="text-base leading-relaxed text-foreground prose prose-sm max-w-none prose-p:my-2 prose-strong:text-foreground">
                <ReactMarkdown>{section.content}</ReactMarkdown>
              </div>
            </div>
          ))}
          {highlightCount > 0 && (
            <>
              <Separator className="mt-5 bg-primary/20" />
              <p className="text-xs text-muted-foreground mt-4">
                Based on {highlightCount} curated highlight{highlightCount !== 1 ? "s" : ""}
              </p>
            </>
          )}
        </div>
      ) : (
        <>
          <div className="text-base leading-relaxed text-foreground prose prose-sm max-w-none prose-p:my-2 prose-strong:text-foreground">
            <ReactMarkdown>{synthesis}</ReactMarkdown>
          </div>
          {highlightCount > 0 && (
            <>
              <Separator className="mt-5 bg-primary/20" />
              <p className="text-xs text-muted-foreground mt-4">
                Based on {highlightCount} curated highlight{highlightCount !== 1 ? "s" : ""}
              </p>
            </>
          )}
        </>
      )}
    </div>
  );
};

const SkeletonHighlightCard = () => (
  <div className="rounded-lg border bg-card p-5 space-y-3">
    <Skeleton className="h-4 w-full" />
    <Skeleton className="h-4 w-[92%]" />
    <Skeleton className="h-4 w-[78%]" />
    <div className="flex items-center gap-2 pt-2">
      <Skeleton className="h-10 w-8 rounded" />
      <div className="space-y-1.5 flex-1">
        <Skeleton className="h-3 w-32" />
        <Skeleton className="h-3 w-20" />
      </div>
    </div>
  </div>
);

const SearchResultsInner = ({ query }: { query: string }) => {
  const { user } = useAuth();

  // Refinement turns survive backgrounding, per query (this component remounts when the query changes)
  const [turns, setTurns] = useSessionStorageState<RefineTurn[]>(`glean_refine_${query}`, []);

  const FIVE_MIN = 5 * 60 * 1000;

  // Single source of truth — semantic search (with internal keyword fallback in data.ts)
  const searchQuery = useQuery({
    queryKey: ["search-semantic", query],
    queryFn: async () => {
      const result = await searchHighlightsSemantic(query);
      // Logged here, where the search really runs, so cached results shown again are not logged twice
      logSearch(query, result.highlights.length, result.coverage ?? "good");
      return result;
    },
    enabled: !!query,
    staleTime: Infinity,
    gcTime: FIVE_MIN,
  });

  const data = searchQuery.data;
  const isLoading = searchQuery.isLoading || (!!query && !data);
  const results: Highlight[] = uniqueById(data?.highlights ?? []);
  const coverage = data?.coverage ?? "good";
  const isPoor = coverage === "poor";
  const totalFound = data?.totalFound ?? 0;

  // Synthesis runs only after search completes successfully with results — never refires
  const {
    data: synthesis = "",
    isLoading: isSynthesising,
    isFetching: isSynthesisFetching,
    refetch: refetchSynthesis,
  } = useQuery({
    queryKey: ["synthesis", query, results.length, isPoor],
    queryFn: () => synthesiseWisdom(query, results, isPoor),
    enabled: searchQuery.isSuccess && results.length > 0,
    staleTime: Infinity,
    gcTime: FIVE_MIN,
  });
  // A failed answer comes back as an empty string. The retry button is the only thing that asks again.
  const synthesisRetry =
    searchQuery.isSuccess && results.length > 0 ? () => void refetchSynthesis() : undefined;

  // The refine box is built once and then kept. Showing it depends on three things that can change late or
  // flicker (sign-in state while a phone resumes, the synthesis loading flag), and each flip used to rebuild the
  // box, which drops focus and closes the keyboard. Once it has been shown for this search it stays mounted.
  const refineReady = !!user && !isSynthesising && !!synthesis;
  const refineLatch = useRef(false);
  if (refineReady) refineLatch.current = true;
  const showRefine = refineLatch.current && !!synthesis;

  // Highlights brought in by refinement (a plain fetch by id, not an AI call)
  const addedRefs = addedAcrossTurns(turns, results.map((h) => h.id));
  const { data: addedHighlights = [] } = useQuery({
    queryKey: ["refine-added", query, addedRefs.map((a) => a.id).join(",")],
    queryFn: () => fetchHighlightsByIds(addedRefs),
    enabled: addedRefs.length > 0,
    staleTime: Infinity,
    gcTime: FIVE_MIN,
  });

  // Recommended books — only for good coverage with results
  const { data: recommendedBooks = [] } = useQuery({
    queryKey: ["recommended", query, results.length],
    queryFn: () => getRecommendedBooks(query, results),
    enabled: searchQuery.isSuccess && results.length > 0 && !isPoor,
    staleTime: Infinity,
    gcTime: FIVE_MIN,
  });

  return (
    <div className="container mx-auto max-w-2xl px-4 py-8 overflow-x-hidden">
      <Link
        to="/"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-6 transition-colors"
      >
        <ArrowLeft className="h-4 w-4" /> Refine your search
      </Link>

      <h1 className="font-display text-2xl text-foreground mb-2">
        Results for "{query}"
      </h1>

      {!isLoading && results.length > 0 && !!synthesis && (
        <div className="mb-6 mt-2">
          <DownloadWorksheetButton
            query={query}
            synthesis={synthesis}
            highlights={results}
            disabled={isSynthesising}
          />
        </div>
      )}

      {isLoading ? (
        <div className="mt-6">
          <p className="text-sm text-muted-foreground italic mb-4 animate-pulse">
            Finding the most relevant wisdom…
          </p>
          <div className="space-y-4">
            <SkeletonHighlightCard />
            <SkeletonHighlightCard />
            <SkeletonHighlightCard />
          </div>
        </div>
      ) : isPoor ? (
        <>
          <div className="rounded-lg border bg-muted/40 p-5 mb-6 mt-4">
            <p className="text-sm text-muted-foreground leading-relaxed">
              {data?.message ||
                "This topic isn't well covered in Glean's library yet. Here are some loosely related ideas that might still help:"}
            </p>
          </div>

          <SynthesisCard
            synthesis={synthesis}
            isLoading={isSynthesising}
            highlightCount={0}
            onRetry={synthesisRetry}
            retrying={isSynthesisFetching}
          />

          {showRefine && (
            <RefineThread
              question={query}
              synthesis={synthesis}
              known={[...results, ...addedHighlights]}
              turns={turns}
              onTurn={(turn) => setTurns((prev) => [...prev, turn])}
              coveragePoor
            />
          )}

          {results.length > 0 && (
            <div className="space-y-4 mb-12 opacity-80">
              {results.map((h, i) => (
                <div key={h.id}>
                  <HighlightCard highlight={h} index={i} />
                  <p className="text-xs text-muted-foreground mt-1 ml-1">Loosely related</p>
                </div>
              ))}
            </div>
          )}

          {addedHighlights.length > 0 && (
            <>
              <h2 className="font-display text-base text-muted-foreground mb-4">
                Added after refining ({addedHighlights.length})
              </h2>
              <div className="space-y-4 mb-12">
                {addedHighlights.map((h, i) => (
                  <div key={h.id}>
                    <HighlightCard highlight={h} index={results.length + i} />
                    <p className="text-xs text-primary/80 mt-1 ml-1">Added after refining</p>
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      ) : results.length === 0 ? (
        <div className="rounded-lg border bg-card p-8 text-center card-shadow mt-4">
          <p className="text-muted-foreground mb-2">No highlights matched your search.</p>
          <p className="text-sm text-muted-foreground">
            Try different keywords or{" "}
            <Link to="/topics" className="text-primary hover:underline">
              browse by topic
            </Link>
            .
          </p>
        </div>
      ) : (
        <>
          <SynthesisCard
            synthesis={synthesis}
            isLoading={isSynthesising}
            highlightCount={results.length}
            onRetry={synthesisRetry}
            retrying={isSynthesisFetching}
          />

          {showRefine && (
            <RefineThread
              question={query}
              synthesis={synthesis}
              known={[...results, ...addedHighlights]}
              turns={turns}
              onTurn={(turn) => setTurns((prev) => [...prev, turn])}
            />
          )}

          <div className="mb-6 rounded-lg border border-primary/20 bg-primary/5 px-4 py-4">
            <p className="text-xs font-semibold tracking-widest text-primary uppercase mb-3">
              Explore these books
            </p>
            <div className="flex flex-wrap gap-5">
              {getUniqueBooks(results).slice(0, 3).map((book) => (
                <Link
                  key={`${book.title}::${book.author}`}
                  to={`/book/${encodeURIComponent(book.title)}`}
                  className="group flex flex-col items-center w-20 hover:opacity-90 transition-opacity"
                >
                  <BookCover
                    title={book.title}
                    author={book.author}
                    sourceUrl={book.coverImageUrl}
                    cachedUrl={book.coverCachedUrl}
                    cachedFrom={book.coverCachedFrom}
                    bookId={book.bookId}
                    className="h-[88px] w-16 rounded-md shadow-sm"
                  />
                  <span className="mt-2 text-xs font-medium text-primary/80 group-hover:text-primary text-center line-clamp-2 leading-tight">
                    {book.title}
                  </span>
                </Link>
              ))}
            </div>
          </div>

          <Separator className="mt-6 mb-6" />

          <p className="text-sm text-muted-foreground mb-6">
            {foundLabel(results.length, totalFound)}
          </p>

          <h2 className="font-display text-base text-muted-foreground mb-4">
            Supporting highlights
          </h2>
          <div className="space-y-4 mb-12">
            {results.map((h, i) => (
              <div key={h.id}>
                <HighlightCard highlight={h} index={i} />
                {h.tier === "moderate" && (
                  <p className="text-xs text-muted-foreground mt-1 ml-1">Loosely related</p>
                )}
              </div>
            ))}
          </div>
          {addedHighlights.length > 0 && (
            <>
              <h2 className="font-display text-base text-muted-foreground mb-4">
                Added after refining ({addedHighlights.length})
              </h2>
              <div className="space-y-4 mb-12">
                {addedHighlights.map((h, i) => (
                  <div key={h.id}>
                    <HighlightCard highlight={h} index={results.length + i} />
                    <p className="text-xs text-primary/80 mt-1 ml-1">Added after refining</p>
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}

      {recommendedBooks.length > 0 && !isPoor && (
        <div>
          <h2 className="font-display text-xl text-foreground mb-4">
            Books to go deeper
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {recommendedBooks.map((b) => (
              <BookCard
                key={b.id}
                book={b}
                reason={b.description}
                matchedHighlightCount={b.matchedHighlightCount}
              />
            ))}
          </div>
        </div>
      )}
      <div className="mt-8 text-center text-xs text-muted-foreground">
        As an Amazon Associate I earn from qualifying purchases.
      </div>
    </div>
  );
};

const SearchResults = () => {
  const [searchParams] = useSearchParams();
  const query = searchParams.get("q") || "";
  return <SearchResultsInner key={query} query={query} />;
};

export default SearchResults;
