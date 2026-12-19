// Glean data layer — search, scoring, synonym map, book and topic fetching
import { supabase } from "@/integrations/supabase/client";
import { onlyBooksWithVisibleHighlights } from "@/lib/bookList";

/**
 * Fetch the current user's feedback once per search invocation.
 * Returns sets of highlight ids for thumbs_up (+0.5 boost) and thumbs_down (-0.5 penalty).
 * Returns empty sets when the user is not authenticated.
 */
export async function getUserFeedback(): Promise<{
  thumbsUp: Set<string>;
  thumbsDown: Set<string>;
}> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { thumbsUp: new Set(), thumbsDown: new Set() };

  const { data, error } = await supabase
    .from("feedback")
    .select("highlight_id, feedback_type")
    .eq("user_id", user.id);

  if (error || !data) return { thumbsUp: new Set(), thumbsDown: new Set() };

  const thumbsUp = new Set<string>();
  const thumbsDown = new Set<string>();
  for (const row of data) {
    if (row.feedback_type === "thumbs_up") thumbsUp.add(row.highlight_id);
    else if (row.feedback_type === "thumbs_down") thumbsDown.add(row.highlight_id);
  }
  return { thumbsUp, thumbsDown };
}

// AI-powered wisdom synthesis via edge function
export async function synthesiseWisdom(
  question: string,
  highlights: Highlight[],
  coveragePoor: boolean = false
): Promise<string> {
  if (highlights.length === 0) return "";

  try {
    const { data, error } = await supabase.functions.invoke("synthesise-wisdom", {
      body: { question, highlights, coveragePoor },
    });

    if (error) {
      console.error("Synthesis error:", error);
      return "";
    }

    return data?.synthesis || "";
  } catch {
    return "";
  }
}

export class RefineError extends Error {
  code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

// One tap = one call. Throws RefineError (never retries). The edge function checks the user's sign-in itself.
export async function refineSynthesis(args: {
  question: string;
  synthesis: string;
  context: string;
  history: { context: string; answer: string }[];
  highlights: Highlight[];
  coveragePoor?: boolean;
}): Promise<{ answer: string; searchedFor: string; added: { id: string; tier: NonNullable<Highlight["tier"]> }[] }> {
  const { data, error } = await supabase.functions.invoke("synthesise-wisdom", {
    body: {
      mode: "refine",
      question: args.question,
      synthesis: args.synthesis,
      context: args.context,
      coveragePoor: args.coveragePoor === true,
      history: args.history,
      highlights: args.highlights.map((h) => ({ id: h.id, text: h.text, bookTitle: h.bookTitle, author: h.author })),
    },
  });
  if (error) {
    let code = "failed";
    try {
      const body = await (error as { context?: Response }).context?.json();
      if (body?.error) code = String(body.error);
    } catch {
      /* no readable body */
    }
    throw new RefineError(code);
  }
  if (!data?.answer) throw new RefineError(data?.error ? String(data.error) : "failed");
  return {
    answer: String(data.answer),
    searchedFor: String(data.searchedFor ?? ""),
    added: Array.isArray(data.added) ? data.added : [],
  };
}

// Highlights by id, for the ones a refinement brought in. Row-level security decides what comes back.
export async function fetchHighlightsByIds(added: { id: string; tier: NonNullable<Highlight["tier"]> }[]): Promise<Highlight[]> {
  if (added.length === 0) return [];
  const { data, error } = await supabase
    .from("highlights")
    .select("id, book_id, quote, tags, my_notes, source, visibility, user_id, books(title, author, cover_image_url, cover_cached_url, cover_cached_from), user_profiles(display_name)")
    .in("id", added.map((a) => a.id));
  if (error || !data) return [];
  const tiers = new Map(added.map((a) => [a.id, a.tier]));
  const byId = new Map(data.map((row) => [row.id as string, row]));
  const out: Highlight[] = [];
  for (const a of added) {
    const row = byId.get(a.id);
    if (row) out.push({ ...toHighlight(row), tier: tiers.get(a.id) });
  }
  return out;
}

export interface Highlight {
  id: string;
  text: string;
  bookTitle: string;
  author: string;
  tags: string[];
  bookId?: string;
  coverImageUrl?: string;
  coverCachedUrl?: string;
  coverCachedFrom?: string;
  myNotes?: string;
  source?: string;
  userId?: string;
  displayName?: string;
  visibility?: "public" | "private";
  tier?: "strong" | "good" | "moderate" | "excluded";
}

export interface Book {
  id: string;
  title: string;
  author: string;
  description: string;
  isbn?: string;
  coverImageUrl?: string;
  coverCachedUrl?: string;
  coverCachedFrom?: string;
  highlightCount?: number;
  avgHighlightLength?: number;
}

// A small book tile built from a highlight's book (search results, topic pages).
export interface BookTile {
  title: string;
  author: string;
  bookId?: string;
  coverImageUrl?: string;
  coverCachedUrl?: string;
  coverCachedFrom?: string;
}

export function toBookTile(h: Highlight): BookTile {
  return {
    title: h.bookTitle,
    author: h.author,
    bookId: h.bookId,
    coverImageUrl: h.coverImageUrl,
    coverCachedUrl: h.coverCachedUrl,
    coverCachedFrom: h.coverCachedFrom,
  };
}

export interface Topic {
  id: string;
  name: string;
  description: string;
  highlightCount: number;
  avgHighlightLength?: number;
}

// Transform DB row to app Highlight
function toHighlight(row: any): Highlight {
  return {
    id: row.id,
    text: row.quote,
    bookTitle: row.books?.title || "Unknown",
    author: row.books?.author || "Unknown",
    tags: row.tags || [],
    bookId: row.book_id,
    coverImageUrl: row.books?.cover_image_url,
    coverCachedUrl: row.books?.cover_cached_url || undefined,
    coverCachedFrom: row.books?.cover_cached_from || undefined,
    myNotes: row.my_notes || undefined,
    source: row.source || "curated",
    userId: row.user_id || undefined,
    displayName: row.user_profiles?.display_name || undefined,
    visibility: (row.visibility as "public" | "private") || undefined,
  };
}

function toBook(row: any): Book {
  return {
    id: row.id,
    title: row.title,
    author: row.author,
    description: row.description || "",
    isbn: row.isbn,
    coverImageUrl: row.cover_image_url,
    coverCachedUrl: row.cover_cached_url || undefined,
    coverCachedFrom: row.cover_cached_from || undefined,
    highlightCount: row.highlights?.[0]?.count ?? 0,
  };
}

const normaliseQuery = (q: string): string => {
  return q
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\b(i|me|my|we|our|you|your|am|is|are|was|were|be|been|being|have|has|had|do|does|did|will|would|could|should|can|may|might|a|an|the|and|or|but|in|on|at|to|for|of|with|about|how|what|why|when|who|so|very|really|just|feel|feeling|felt|im|ive|dont|cant|wont|its|out|don|know|like|want|need|good|make|take|get|got|let|put|set)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
};

export const synonymMap: Record<string, string[]> = {
  "stuck": ["Career", "Purpose", "Motivation", "Ambition", "Priorities"],
  "career": ["Career", "Work", "Ambition", "Purpose", "Success", "Learning"],
  "job": ["Career", "Work", "Hiring", "Success"],
  "work": ["Work", "Career", "Productivity", "Leadership", "Quality"],
  "promotion": ["Career", "Ambition", "Success", "Work", "Leadership"],
  "fired": ["Career", "Resilience", "Mistakes", "Work", "Perseverance"],
  "resign": ["Career", "Purpose", "Decision Making", "Ambition"],
  "burnout": ["Overwhelmed", "Work", "Habits", "Mental Health", "Priorities"],
  "overwhelm": ["Overwhelmed", "Productivity", "Priorities", "Mental Health", "Habits"],
  "busy": ["Productivity", "Time Management", "Priorities", "Overwhelmed", "Work"],
  "salary": ["Money", "Investing", "Career", "Negotiation", "Success"],
  "hiring": ["Hiring", "Leadership", "People", "Work", "Trust"],
  "purpose": ["Purpose", "Ambition", "Life", "Motivation", "Priorities", "Success"],
  "meaning": ["Purpose", "Life", "Happiness", "Success", "Ambition"],
  "direction": ["Purpose", "Ambition", "Decision Making", "Priorities"],
  "lost": ["Purpose", "Mental Health", "Motivation", "Life", "Anxiety"],
  "confused": ["Decision Making", "Purpose", "Thinking", "Anxiety"],
  "clarity": ["Purpose", "Decision Making", "Thinking", "Priorities", "Ambition"],
  "why": ["Purpose", "Motivation", "Life", "Ambition", "Happiness"],
  "passion": ["Purpose", "Ambition", "Motivation", "Career", "Happiness"],
  "dream": ["Ambition", "Purpose", "Motivation", "Success", "Procrastination"],
  "success": ["Success", "Ambition", "Habits", "Perseverance", "Work", "Outcomes"],
  "ambition": ["Ambition", "Purpose", "Success", "Motivation", "Career"],
  "goal": ["Ambition", "Priorities", "Habits", "Success", "Outcomes", "Procrastination"],
  "achieve": ["Success", "Habits", "Perseverance", "Ambition", "Outcomes"],
  "fail": ["Mistakes", "Perseverance", "Resilience", "Learning", "Success"],
  "failure": ["Mistakes", "Perseverance", "Resilience", "Learning", "Outcomes"],
  "mistake": ["Mistakes", "Learning", "Honesty", "Perseverance", "Humility"],
  "outcome": ["Outcomes", "Success", "Decision Making", "Priorities", "Luck"],
  "luck": ["Luck", "Success", "Outcomes", "Perseverance", "Ambition"],
  "win": ["Success", "Ambition", "Outcomes", "Perseverance", "Habits"],
  "lose": ["Mistakes", "Perseverance", "Resilience", "Learning", "Outcomes"],
  "leader": ["Leadership", "Influence", "People", "Communication", "Humility", "Hiring", "Trust"],
  "leadership": ["Leadership", "Influence", "People", "Hiring", "Trust", "Communication"],
  "manage": ["Leadership", "People", "Work", "Hiring", "Communication"],
  "manager": ["Leadership", "People", "Hiring", "Work", "Communication"],
  "team": ["Leadership", "People", "Communication", "Trust", "Work"],
  "boss": ["Leadership", "Work", "Communication", "People", "Influence"],
  "employee": ["Leadership", "Hiring", "People", "Trust", "Work"],
  "delegate": ["Leadership", "Trust", "People", "Productivity", "Work"],
  "influence": ["Influence", "Leadership", "People", "Communication", "Negotiation"],
  "power": ["Influence", "Leadership", "Ambition", "Negotiation", "People"],
  "motivat": ["Motivation", "Habits", "Willpower", "Perseverance", "Productivity"],
  "habit": ["Habits", "Productivity", "Willpower", "Success", "Time Management"],
  "discipline": ["Willpower", "Habits", "Productivity", "Perseverance", "Success"],
  "willpower": ["Willpower", "Habits", "Motivation", "Discipline", "Perseverance"],
  "lazy": ["Procrastination", "Habits", "Motivation", "Willpower", "Productivity"],
  "energy": ["Habits", "Health", "Motivation", "Productivity", "Willpower"],
  "routine": ["Habits", "Productivity", "Time Management", "Willpower", "Success"],
  "procrastinat": ["Procrastination", "Habits", "Willpower", "Motivation", "Productivity"],
  "delay": ["Procrastination", "Habits", "Time Management", "Willpower", "Priorities"],
  "distract": ["Procrastination", "Productivity", "Habits", "Time Management"],
  "focus": ["Productivity", "Habits", "Time Management", "Priorities", "Willpower"],
  "productiv": ["Productivity", "Habits", "Time Management", "Work", "Priorities"],
  "time": ["Time Management", "Productivity", "Priorities", "Habits", "Life"],
  "priorit": ["Priorities", "Time Management", "Decision Making", "Outcomes"],
  "anxious": ["Anxiety", "Mental Health", "Overwhelmed", "Positivity", "Resilience"],
  "anxiety": ["Anxiety", "Mental Health", "Overwhelmed", "Positivity", "Resilience"],
  "stress": ["Overwhelmed", "Anxiety", "Mental Health", "Habits", "Resilience"],
  "worry": ["Anxiety", "Mental Health", "Thinking", "Overwhelmed", "Positivity"],
  "fear": ["Anxiety", "Perseverance", "Mental Health", "Willpower"],
  "depress": ["Mental Health", "Happiness", "Positivity", "Resilience", "Purpose"],
  "sad": ["Mental Health", "Happiness", "Positivity", "Resilience", "Life"],
  "happy": ["Happiness", "Positivity", "Life", "Desires"],
  "happiness": ["Happiness", "Positivity", "Life", "Desires", "Success"],
  "peace": ["Mental Health", "Happiness", "Positivity", "Life", "Overwhelmed"],
  "calm": ["Mental Health", "Anxiety", "Positivity", "Habits", "Willpower"],
  "health": ["Health", "Habits", "Mental Health", "Life", "Productivity"],
  "mindful": ["Mental Health", "Habits", "Positivity", "Thinking", "Anxiety"],
  "decision": ["Decision Making", "Thinking", "Priorities", "Outcomes"],
  "decide": ["Decision Making", "Thinking", "Priorities", "Ambition", "Outcomes"],
  "choice": ["Decision Making", "Priorities", "Outcomes", "Life", "Thinking"],
  "think": ["Thinking", "Decision Making", "Learning", "Mental Health"],
  "wisdom": ["Thinking", "Learning", "Life", "Purpose", "Success"],
  "regret": ["Decision Making", "Mistakes", "Life", "Forgiveness", "Happiness"],
  "risk": ["Decision Making", "Luck", "Outcomes", "Ambition", "Investing"],
  "relationship": ["Relationships", "Love", "Trust", "Communication", "Living with Others"],
  "friend": ["Friends", "Relationships", "Trust", "Living with Others", "People"],
  "family": ["Family", "Love", "Relationships", "Living with Others", "Children"],
  "marriage": ["Marriage", "Love", "Relationships", "Trust", "Living with Others"],
  "love": ["Love", "Marriage", "Relationships", "Family", "Happiness"],
  "children": ["Children", "Family", "Love", "Teaching", "Relationships"],
  "parent": ["Family", "Children", "Love", "Teaching", "Relationships"],
  "trust": ["Trust", "Relationships", "Honesty", "People", "Communication"],
  "lonely": ["Relationships", "Friends", "Mental Health", "Living with Others", "Happiness"],
  "conflict": ["Living with Others", "Communication", "Relationships", "Negotiation", "Forgiveness"],
  "forgive": ["Forgiveness", "Relationships", "Mental Health", "Life", "Trust"],
  "anger": ["Living with Others", "Mental Health", "Relationships", "Forgiveness", "Thinking"],
  "people": ["People", "Relationships", "Living with Others", "Communication", "Trust"],
  "communicat": ["Communication", "Relationships", "Influence", "Leadership", "People"],
  "speak": ["Communication", "Influence", "People", "Leadership", "Honesty"],
  "listen": ["Communication", "Relationships", "Humility", "People", "Leadership"],
  "negotiat": ["Negotiation", "Influence", "Communication", "People", "Work"],
  "persuad": ["Influence", "Communication", "Negotiation", "People", "Leadership"],
  "feedback": ["Communication", "Learning", "Honesty", "Leadership", "Humility"],
  "honest": ["Honesty", "Trust", "Relationships", "Life", "Communication"],
  "integrity": ["Honesty", "Trust", "Life", "People", "Success"],
  "humble": ["Humility", "Learning", "People", "Leadership", "Honesty"],
  "humility": ["Humility", "Learning", "Honesty", "Leadership", "People"],
  "ego": ["Humility", "Leadership", "People", "Success", "Living with Others"],
  "proud": ["Humility", "Success", "Life", "Ambition", "People"],
  "moral": ["Honesty", "Life", "Trust", "People", "Decision Making"],
  "ethic": ["Honesty", "Work", "Leadership", "Trust", "Life"],
  "money": ["Money", "Investing", "Success", "Work", "Priorities"],
  "invest": ["Investing", "Money", "Decision Making", "Luck", "Success", "Habits", "Priorities"],
  "wealth": ["Investing", "Money", "Success", "Ambition", "Habits"],
  "financ": ["Money", "Investing", "Success", "Priorities", "Work"],
  "rich": ["Money", "Investing", "Success", "Happiness", "Desires"],
  "spend": ["Money", "Habits", "Priorities", "Desires", "Investing"],
  "save": ["Money", "Habits", "Investing", "Priorities", "Willpower"],
  "debt": ["Money", "Investing", "Habits", "Overwhelmed", "Priorities"],
  "learn": ["Learning", "Reading", "Habits", "Teaching"],
  "read": ["Reading", "Learning", "Habits"],
  "teach": ["Teaching", "Learning", "People", "Communication", "Leadership"],
  "grow": ["Learning", "Ambition", "Habits", "Success", "Purpose"],
  "knowledge": ["Learning", "Reading", "Thinking", "Teaching"],
  "skill": ["Learning", "Career", "Work", "Habits", "Success"],
  "improve": ["Learning", "Habits", "Success", "Perseverance", "Quality"],
  "quality": ["Quality", "Work", "Habits", "Success", "Learning"],
  "life": ["Life", "Purpose", "Happiness", "Death", "Success"],
  "death": ["Death", "Life", "Purpose", "Family", "Happiness"],
  "getting old": ["Life", "Death", "Time Management", "Happiness", "Purpose"],
  "age": ["Life", "Death", "Habits", "Health", "Purpose"],
  "legacy": ["Life", "Purpose", "Success", "Family", "Ambition"],
  "ai": ["Career", "Work", "Learning", "Ambition", "Thinking"],
  "artificial intelligence": ["Career", "Work", "Learning", "Thinking", "Ambition"],
  "technology": ["Career", "Work", "Learning", "Thinking", "Productivity"],
  "automat": ["Career", "Work", "Ambition", "Learning", "Productivity"],
  "relevant": ["Career", "Learning", "Ambition", "Work", "Success"],
  "obsolete": ["Career", "Learning", "Perseverance", "Ambition", "Motivation"],
  "want": ["Desires", "Happiness", "Ambition", "Purpose"],
  "need": ["Desires", "Priorities", "Life", "Happiness", "Purpose"],
  "desire": ["Desires", "Happiness", "Ambition", "Love"],
  "expect": ["Expectations", "Happiness", "Relationships", "Life", "Outcomes"],
  "disappoint": ["Expectations", "Happiness", "Relationships", "Mistakes", "Resilience"],
  "envy": ["Happiness", "Success", "Desires", "Life", "People"],
  "compar": ["Success", "Happiness", "Ambition", "People", "Life"],
  "persever": ["Perseverance", "Habits", "Willpower", "Success", "Motivation"],
  "resilience": ["Perseverance", "Mental Health", "Positivity", "Habits", "Success"],
  "give up": ["Perseverance", "Motivation", "Willpower", "Habits", "Success"],
  "quit": ["Perseverance", "Decision Making", "Career", "Willpower", "Habits"],
  "tough": ["Perseverance", "Willpower", "Mental Health", "Resilience", "Habits"],
  "hard": ["Perseverance", "Habits", "Willpower", "Success", "Work"],
  "struggle": ["Perseverance", "Mental Health", "Motivation", "Resilience", "Habits"],
  "fun": ["Funny", "Happiness", "Life"],
  "humor": ["Funny", "Communication"],
  "art": ["Art" ],
  "inspir": ["Motivation", "Purpose", "Ambition", "Perseverance"],
};

function expandQueryTags(words: string[]): Set<string> {
  const expandedTags = new Set<string>();
  for (const word of words) {
    for (const [trigger, mappedTags] of Object.entries(synonymMap)) {
      if (word.includes(trigger) || trigger.includes(word)) {
        mappedTags.forEach(tag => expandedTags.add(tag.toLowerCase()));
      }
    }
  }
  return expandedTags;
}

// Search highlights using semantic keyword matching
export async function searchHighlights(
  query: string
): Promise<{ highlights: Highlight[]; totalFound: number }> {
  if (!query.trim()) return { highlights: [], totalFound: 0 };

  const normalisedQuery = normaliseQuery(query);
  const words = normalisedQuery.split(/\s+/).filter((w) => w.length > 2);
  if (words.length === 0) return { highlights: [], totalFound: 0 };

  // Capped fetch (max 200 rows) to prevent unauthenticated bulk scraping
  const MAX_ROWS = 200;
  const { data: rows } = await supabase
    .from("highlights")
    .select("id, book_id, quote, tags, my_notes, source, stars, visibility, created_at, user_id, books(title, author, cover_image_url, cover_cached_url, cover_cached_from), user_profiles(display_name)")
    .range(0, MAX_ROWS - 1);
  const data: any[] = rows ?? [];

  if (data.length === 0) return { highlights: [], totalFound: 0 };

  const expandedTags = expandQueryTags(words);

  const scored = data.map((h) => {
    let score = 0;
    const highlightText = `${h.quote} ${h.books?.title || ""} ${h.books?.author || ""}`.toLowerCase();
    const highlightTags: string[] = h.tags || [];

    for (const word of words) {
      if (highlightText.includes(word)) score += 1;
    }

    for (const tag of highlightTags) {
      for (const word of words) {
        if (tag.toLowerCase().includes(word) || word.includes(tag.toLowerCase())) {
          score += 3;
        }
      }
    }

    for (const tag of highlightTags) {
      if (expandedTags.has(tag.toLowerCase())) {
        score += 2;
      }
    }

    // Bonus for having personal notes — signals this highlight was meaningful enough to annotate
    if (h.my_notes && h.my_notes.trim().length > 0) {
      score += 2;
    }

    // Extra bonus if the notes text matches the search query words
    if (h.my_notes) {
      const notesText = h.my_notes.toLowerCase();
      for (const word of words) {
        if (notesText.includes(word)) score += 3;
      }
    }

    return { row: h, score };
  });

  // Apply user feedback adjustments: thumbs up +0.5, thumbs down -0.5
  const { thumbsUp, thumbsDown } = await getUserFeedback();
  for (const s of scored) {
    if (thumbsUp.has(s.row.id)) s.score += 0.5;
    if (thumbsDown.has(s.row.id)) s.score -= 0.5;
  }

  const keywordRanked = scored
    .filter((s) => s.score > 2)
    .sort((a, b) => b.score - a.score);

// updated total found
    const totalFound = scored.filter((s) => s.score > 3).length;

  if (keywordRanked.length === 0) {
    const fallback = data
      .filter(h => (h.tags || []).some((t: string) =>
        ["Life", "Success", "Habits", "Purpose", "Motivation"].includes(t)
      ))
      .slice(0, 5)
      .map(toHighlight);
    return { highlights: fallback, totalFound: 0 };
  }

  // Take top 20 for AI semantic re-ranking
  const top20 = keywordRanked.slice(0, 20);
  const top20Highlights = top20.map((s) => toHighlight(s.row));

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);

    const { data: rerankData, error: rerankError } = await supabase.functions.invoke(
      "rerank-highlights",
      {
        body: { query, highlights: top20Highlights },
      }
    );

    clearTimeout(timeout);

    const aiScores: number[] = rerankData?.scores || [];
    if (!rerankError && aiScores.length === top20.length) {
      const combined = top20.map((item, i) => ({
        ...item,
        combinedScore: item.score * (aiScores[i] / 10),
      }));
      combined.sort((a, b) => b.combinedScore - a.combinedScore);
      const dynamicLimit = Math.min(keywordRanked.length, 10);
      return {
        highlights: combined.slice(0, dynamicLimit).map((s) => toHighlight(s.row)),
        totalFound,
      };
    }
  } catch {
    // AI re-ranking failed — fall back to keyword order
  }

  return {
    highlights: top20Highlights.slice(0, Math.min(keywordRanked.length, 10)),
    totalFound,
  };
}

// ============================================================
// Semantic search — pgvector-backed via search-semantic edge function
// Falls back silently to keyword searchHighlights on any failure or timeout.
// ============================================================

// In-memory cache for query embeddings — keyed by normalised query (stopwords removed,
// tokens sorted). Resets on page refresh. Note: actual embedding happens server-side in the
// edge function; this cache stores the FULL semantic response so a cache hit skips both the
// keyword scoring AND the network round-trip to the edge function entirely.
type SemanticTimings = { embedding_ms: number; pgvector_ms: number; scoring_ms: number; total_ms: number };
type SemanticCacheEntry = {
  coverage: "good" | "poor";
  message: string | null;
  results: any[];
  suggestions: any[];
  timings?: SemanticTimings;
};
const semanticResponseCache = new Map<string, SemanticCacheEntry>();

function semanticCacheKey(query: string): string {
  const normalised = normaliseQuery(query);
  const tokens = normalised.split(/\s+/).filter((w) => w.length > 2);
  return tokens.sort().join(" ");
}

// Compute keyword scores map for a given query against all highlights.
// Returns scores keyed by highlight id and a hydration map.
async function computeKeywordScores(query: string): Promise<{
  keywordScores: Record<string, number>;
  byId: Map<string, any>;
}> {
  const normalisedQuery = normaliseQuery(query);
  const words = normalisedQuery.split(/\s+/).filter((w) => w.length > 2);

  const PAGE_SIZE = 1000;
  let data: any[] = [];
  let from = 0;
  while (true) {
    const { data: page, error } = await supabase
      .from("highlights")
      .select("id, book_id, quote, tags, my_notes, source, stars, visibility, created_at, user_id, books(title, author, cover_image_url, cover_cached_url, cover_cached_from), user_profiles(display_name)")
      .range(from, from + PAGE_SIZE - 1);
    if (error || !page || page.length === 0) break;
    data = data.concat(page);
    if (page.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  const keywordScores: Record<string, number> = {};
  if (words.length > 0) {
    const expandedTags = expandQueryTags(words);
    for (const h of data) {
      let score = 0;
      const text = `${h.quote} ${h.books?.title || ""} ${h.books?.author || ""}`.toLowerCase();
      const tags: string[] = h.tags || [];
      for (const word of words) {
        if (text.includes(word)) score += 1;
      }
      for (const tag of tags) {
        for (const word of words) {
          if (tag.toLowerCase().includes(word) || word.includes(tag.toLowerCase())) {
            score += 3;
          }
        }
      }
      for (const tag of tags) {
        if (expandedTags.has(tag.toLowerCase())) score += 2;
      }
      if (h.my_notes && h.my_notes.trim().length > 0) score += 2;
      if (h.my_notes) {
        const notes = h.my_notes.toLowerCase();
        for (const word of words) {
          if (notes.includes(word)) score += 3;
        }
      }
      if (score > 0) keywordScores[h.id] = score;
    }
  }

  return { keywordScores, byId: new Map<string, any>(data.map((h) => [h.id, h])) };
}

// Lightweight hydration fetch for the semantic path — pulls highlight rows with joined
// book/profile data so semantic results (id + score) can be turned into full Highlights.
// No keyword scoring loop.
async function fetchHighlightsById(): Promise<{ byId: Map<string, any> }> {
  const PAGE_SIZE = 1000;
  let data: any[] = [];
  let from = 0;
  while (true) {
    const { data: page, error } = await supabase
      .from("highlights")
      .select("id, book_id, quote, tags, my_notes, source, stars, visibility, created_at, user_id, books(title, author, cover_image_url, cover_cached_url, cover_cached_from), user_profiles(display_name)")
      .range(from, from + PAGE_SIZE - 1);
    if (error || !page || page.length === 0) break;
    data = data.concat(page);
    if (page.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }
  return { byId: new Map<string, any>(data.map((h) => [h.id, h])) };
}

export async function searchHighlightsSemantic(
  query: string
): Promise<{
  highlights: Highlight[];
  totalFound: number;
  coverage: "good" | "poor" | "none";
  message: string | null;
  timings?: SemanticTimings;
}> {
  if (!query.trim()) {
    return { highlights: [], totalFound: 0, coverage: "good", message: null };
  }

  // Query-length-based routing: short queries → keyword search, long natural-language → semantic.
  // Stopwords are stripped by normaliseQuery; "meaningful" = words with length > 2.
  const normalisedQuery = normaliseQuery(query);
  const meaningfulWords = normalisedQuery.split(/\s+/).filter((w) => w.length > 2);
  const wordCount = meaningfulWords.length;

  if (wordCount <= 2) {
    console.log(`[search] routing "${query}" (${wordCount} meaningful words) → keyword`);
    const kw = await searchHighlights(query);

    // Quality gate: kw.totalFound counts highlights with score > 3 — i.e. real
    // text/tag/notes hits, not the synonym-fallback branch (which returns generic
    // Life/Success items with totalFound: 0).
    if (kw.totalFound >= 3) {
      console.log(`[search] keyword returned ${kw.totalFound} real matches → fast path`);
      return {
        highlights: kw.highlights,
        totalFound: kw.totalFound,
        coverage: "good",
        message: null,
      };
    }

    // Too few real keyword matches — return poor coverage directly. Do NOT fall
    // through to semantic, which is unreliable for short proper-noun-style queries
    // (e.g. "cryptocurrency trading", "football tactics") where it returns 1 weak
    // match and falsely reports "good" coverage.
    console.log(`[search] keyword returned only ${kw.totalFound} real matches → poor coverage`);
    return {
      highlights: kw.highlights.slice(0, 3),
      totalFound: 0,
      coverage: "poor",
      message:
        "This topic isn't well covered in Glean's library yet. Here are some loosely related ideas that might still help:",
    };
  }

  console.log(`[search] routing "${query}" (${wordCount} meaningful words) → semantic`);

  const silentFallback = async () => {
    const fb = await searchHighlights(query);
    return {
      highlights: fb.highlights,
      totalFound: fb.totalFound,
      coverage: "good" as const,
      message: null,
    };
  };

  const cacheKey = semanticCacheKey(query);
  const cached = semanticResponseCache.get(cacheKey);

  if (cached) {
    try {
      const [{ byId }, feedback] = await Promise.all([
        fetchHighlightsById(),
        getUserFeedback(),
      ]);
      return hydrateSemanticResponse(cached, byId, feedback);
    } catch {
      return await silentFallback();
    }
  }

  try {
    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("semantic timeout")), 8000)
    );

    // Pure vector scoring — no keyword blending. Fetch rows in parallel only for hydration
    // (book title/author/cover lookup); no scoring loop.
    const hydrationPromise = fetchHighlightsById();
    const semanticPromise = supabase.functions.invoke("search-semantic", {
      body: { query, wordCount },
    });
    const feedbackPromise = getUserFeedback();

    const [{ byId }, semResult, feedback] = (await Promise.race([
      Promise.all([hydrationPromise, semanticPromise, feedbackPromise]),
      timeoutPromise.then(() => {
        throw new Error("semantic timeout");
      }),
    ])) as [{ byId: Map<string, any> }, any, { thumbsUp: Set<string>; thumbsDown: Set<string> }];

    const { data: semData, error: semError } = semResult;
    if (semError || !semData) {
      console.warn("[semantic] edge function error, falling back to keyword:", semError);
      return await silentFallback();
    }

    const entry: SemanticCacheEntry = {
      coverage: semData.coverage as "good" | "poor",
      message: (semData.message as string | null) ?? null,
      results: (semData.results || []) as any[],
      suggestions: (semData.suggestions || []) as any[],
      timings: semData.timings as SemanticTimings | undefined,
    };
    semanticResponseCache.set(cacheKey, entry);

    if (semData.timings) {
      console.log("[semantic] edge timings:", semData.timings);
    }

    return hydrateSemanticResponse(entry, byId, feedback);
  } catch (err) {
    console.warn("[semantic] timed out or threw, falling back to keyword:", err);
    return await silentFallback();
  }
}

function hydrateSemanticResponse(
  entry: SemanticCacheEntry,
  byId: Map<string, any>,
  feedback: { thumbsUp: Set<string>; thumbsDown: Set<string> } = {
    thumbsUp: new Set(),
    thumbsDown: new Set(),
  }
): {
  highlights: Highlight[];
  totalFound: number;
  coverage: "good" | "poor";
  message: string | null;
  timings?: SemanticTimings;
} {
  if (entry.coverage === "poor") {
    const hydrated = entry.suggestions
      .map((s) => {
        const row = byId.get(s.id);
        if (!row) return null;
        const h = toHighlight(row);
        h.tier = s.tier;
        return h;
      })
      .filter((h): h is Highlight => h !== null);
    return {
      highlights: hydrated,
      totalFound: 0,
      coverage: "poor",
      message: entry.message,
      timings: entry.timings,
    };
  }

  const totalFound = entry.results.length;

  // Apply user feedback as a rank adjustment. The semantic path returns ids in
  // descending score order (no numeric score exposed), so we use position as a
  // pseudo-score and nudge by ±0.5 of the score range to produce a stable re-ranking.
  type Scored = { h: Highlight; score: number };
  const scored: Scored[] = entry.results
    .map((r, i) => {
      const row = byId.get(r.id);
      if (!row) return null;
      const h = toHighlight(row);
      h.tier = r.tier;
      // Pseudo-score: top result = N, bottom = 1. Range is N, so ±0.5 ≈ half-rank shift.
      let score = entry.results.length - i;
      if (feedback.thumbsUp.has(r.id)) score += 0.5;
      if (feedback.thumbsDown.has(r.id)) score -= 0.5;
      return { h, score };
    })
    .filter((s): s is Scored => s !== null);

  scored.sort((a, b) => b.score - a.score);
  const hydrated = scored.map((s) => s.h);

  return {
    highlights: hydrated.slice(0, 10),
    totalFound,
    coverage: "good",
    message: entry.message,
    timings: entry.timings,
  };
}

export async function getAllTopics(): Promise<Topic[]> {
  // Paginate to fetch ALL highlights — Supabase caps at 1000 per request
  const PAGE_SIZE = 1000;
  let allRows: { tags: string[] | null }[] = [];
  let from = 0;

  while (true) {
    const { data, error } = await supabase
      .from("highlights")
      .select("tags")
      .range(from, from + PAGE_SIZE - 1);

    if (error || !data || data.length === 0) break;
    allRows = allRows.concat(data);
    if (data.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  if (allRows.length === 0) return [];

  const tagCounts: Record<string, number> = {};
  for (const row of allRows) {
    for (const tag of row.tags || []) {
      const normalisedTag = tag.trim().split(" ")
        .map((w: string) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
        .join(" ");
      tagCounts[normalisedTag] = (tagCounts[normalisedTag] || 0) + 1;
    }
  }

  return Object.entries(tagCounts)
    .map(([name, count]) => ({
      id: name.toLowerCase().replace(/\s+/g, "-"),
      name,
      description: getTopicDescription(name),
      highlightCount: count,
    }))
    .sort((a, b) => b.highlightCount - a.highlightCount);
}

export async function getHighlightsByTag(tag: string): Promise<Highlight[]> {
  // Exact match via Supabase array contains
  const { data, error } = await supabase
    .from("highlights")
    .select("id, book_id, quote, tags, my_notes, source, stars, visibility, created_at, user_id, books(title, author, cover_image_url, cover_cached_url, cover_cached_from), user_profiles(display_name)")
    .contains("tags", [tag]);

  if (error) return [];

  if (data && data.length > 0) {
    return data.map(toHighlight);
  }

  // Fallback: paginate all and filter client-side with case-insensitive matching
  const PAGE_SIZE = 1000;
  let allData: any[] = [];
  let from = 0;
  while (true) {
    const { data: page, error: pgErr } = await supabase
      .from("highlights")
      .select("id, book_id, quote, tags, my_notes, source, stars, visibility, created_at, user_id, books(title, author, cover_image_url, cover_cached_url, cover_cached_from), user_profiles(display_name)")
      .range(from, from + PAGE_SIZE - 1);
    if (pgErr || !page || page.length === 0) break;
    allData = allData.concat(page);
    if (page.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  if (allData.length === 0) return [];

  const tagLower = tag.toLowerCase();
  return allData
    .filter((h) =>
      (h.tags || []).some((t: string) => {
        const normalised = t.trim().split(" ")
          .map((w: string) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
          .join(" ");
        return normalised === tag || t.toLowerCase() === tagLower;
      })
    )
    .map(toHighlight);
}

export async function getBookByTitle(title: string): Promise<Book | undefined> {
  const { data, error } = await supabase
    .from("books")
    .select("*, highlights(count)")
    .eq("title", title)
    .maybeSingle();

  if (error || !data) return undefined;
  return toBook(data);
}

export async function getBookById(id: string): Promise<Book | undefined> {
  const { data, error } = await supabase
    .from("books")
    .select("*, highlights(count)")
    .eq("id", id)
    .maybeSingle();

  if (error || !data) return undefined;
  return toBook(data);
}

export async function getHighlightsByBook(bookId: string): Promise<Highlight[]> {
  const { data, error } = await supabase
    .from("highlights")
    .select("id, book_id, quote, tags, my_notes, source, stars, visibility, created_at, user_id, books(title, author, cover_image_url, cover_cached_url, cover_cached_from), user_profiles(display_name)")
    .eq("book_id", bookId);

  if (error || !data) return [];
  return data.map(toHighlight);
}

export async function getAllBooks(): Promise<Book[]> {
  const { data, error } = await supabase
    .from("books")
    .select("*, highlights(count)")
    .order("title");

  if (error || !data) return [];

  // Fetch avg char_length per book
  const { data: avgData } = await supabase
    .from("highlights")
    .select("book_id, quote");

  const bookAvg: Record<string, number[]> = {};
  for (const row of avgData || []) {
    if (row.book_id && row.quote) {
      if (!bookAvg[row.book_id]) bookAvg[row.book_id] = [];
      bookAvg[row.book_id].push(row.quote.length);
    }
  }

  const books = data.map((row) => {
    const book = toBook(row);
    const lengths = bookAvg[row.id] || [];
    book.avgHighlightLength = lengths.length > 0
      ? Math.round(lengths.reduce((a: number, b: number) => a + b, 0) / lengths.length)
      : 0;
    return book;
  });
  return onlyBooksWithVisibleHighlights(books);
}

export async function getRelatedTopics(
  currentTag: string,
  limit: number = 6
): Promise<{ name: string; id: string; coOccurrenceCount: number }[]> {
  const { data, error } = await supabase
    .from("highlights")
    .select("tags")
    .contains("tags", [currentTag]);

  if (error || !data) return [];

  const coOccurrence: Record<string, number> = {};

  for (const row of data) {
    for (const tag of row.tags || []) {
      if (tag !== currentTag) {
        coOccurrence[tag] = (coOccurrence[tag] || 0) + 1;
      }
    }
  }

  return Object.entries(coOccurrence)
    .sort(([, a], [, b]) => b - a)
    .slice(0, limit)
    .map(([name, count]) => ({
      name,
      id: name.toLowerCase().replace(/\s+/g, "-"),
      coOccurrenceCount: count,
    }));
}

export async function getGleanStats(): Promise<{
  highlightCount: number;
  bookCount: number;
}> {
  const [highlightsResult, booksResult] = await Promise.all([
    supabase.from("highlights").select("*", { count: "exact", head: true }),
    supabase.from("books").select("*", { count: "exact", head: true }),
  ]);

  return {
    highlightCount: highlightsResult.count || 0,
    bookCount: booksResult.count || 0,
  };
}

export async function getRecommendedBooks(
  query: string,
  matchedHighlights: Highlight[]
): Promise<(Book & { matchedHighlightCount: number })[]> {
  // Step 1: Count highlight contributions per book
  const bookHighlightCounts: Record<string, number> = {};

  for (const highlight of matchedHighlights) {
    if (highlight.bookId) {
      bookHighlightCounts[highlight.bookId] =
        (bookHighlightCounts[highlight.bookId] || 0) + 1;
    }
  }

  // Step 2: Sort books by how many matched highlights they contributed
  const rankedBookIds = Object.entries(bookHighlightCounts)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 3)
    .map(([bookId]) => bookId);

  // Step 3: Fetch full book details for top 3 books
  if (rankedBookIds.length > 0) {
    const { data, error } = await supabase
      .from("books")
      .select("*, highlights(count)")
      .in("id", rankedBookIds);

    if (!error && data) {
      const bookMap = new Map(data.map((b) => [b.id, b]));
      const rankedBooks = rankedBookIds
        .filter((id) => bookMap.has(id))
        .map((id) => ({
          ...toBook(bookMap.get(id)),
          matchedHighlightCount: bookHighlightCounts[id] || 0,
        }));

      if (rankedBooks.length >= 3) return rankedBooks;

      // Step 4: Fallback — fill remaining slots with keyword-matched books
      const existingIds = new Set(rankedBookIds);
      const words = query.toLowerCase().split(/\s+/).filter((w) => w.length > 2);

      const { data: allBooks } = await supabase
        .from("books")
        .select("*, highlights(count)")
        .limit(50);

      if (allBooks) {
        const fallbacks = allBooks
          .filter((b) => !existingIds.has(b.id))
          .map((b) => {
            let score = 0;
            const searchText = `${b.title} ${b.author} ${b.description || ""}`.toLowerCase();
            for (const word of words) {
              if (searchText.includes(word)) score++;
            }
            return { book: b, score };
          })
          .filter((s) => s.score > 0)
          .sort((a, b) => b.score - a.score)
          .slice(0, 3 - rankedBooks.length)
          .map((s) => ({ ...toBook(s.book), matchedHighlightCount: 0 }));

        return [...rankedBooks, ...fallbacks];
      }

      return rankedBooks;
    }
  }

  // Full fallback: keyword search if no highlights had book IDs
  const words = query.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
  if (words.length === 0) return [];

  const { data, error } = await supabase
    .from("books")
    .select("*, highlights(count)")
    .limit(50);

  if (error || !data) return [];

  return data
    .map((b) => {
      let score = 0;
      const searchText = `${b.title} ${b.author} ${b.description || ""}`.toLowerCase();
      for (const word of words) {
        if (searchText.includes(word)) score++;
      }
      return { book: b, score };
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((s) => ({ ...toBook(s.book), matchedHighlightCount: 0 }));
}

function getTopicDescription(tag: string): string {
  const map: Record<string, string> = {
    Habits: "Building routines that compound over time",
    Productivity: "Doing more of what matters, less of what doesn't",
    Motivation: "Finding the drive to keep going",
    "Decision Making": "Choosing wisely when it counts",
    Discipline: "Doing what needs to be done, especially when it's hard",
    Willpower: "Strengthening your inner resolve",
    Anxiety: "Finding calm amidst uncertainty",
    "Mental Health": "Caring for your mind as you would your body",
    Positivity: "Choosing to see the light",
    Thinking: "Sharpening how you process the world",
    Equanimity: "Maintaining composure in all circumstances",
    Happiness: "Understanding what truly fulfills us",
    Success: "Redefining what it means to win",
    Expectations: "Managing the gap between hope and reality",
    Envy: "Freeing yourself from comparison",
    Relationships: "Nurturing the connections that matter",
    Purpose: "Knowing your why",
    Ambition: "Channeling desire into meaningful pursuit",
    Career: "Navigating your professional journey",
    Life: "Making sense of the human experience",
    Leadership: "Guiding others with wisdom and integrity",
    Learning: "The lifelong pursuit of knowledge",
    People: "Understanding human nature",
    Perseverance: "Never giving up when it matters",
    Forgiveness: "Letting go to move forward",
    Communication: "Expressing ideas with clarity and impact",
    Humility: "Staying grounded in who you are",
    Love: "The deepest human connection",
    Family: "The bonds that shape us",
    Friends: "The people who walk beside us",
    Work: "Making meaningful contributions",
    Health: "Taking care of body and mind",
    Reading: "Growing through books and ideas",
    Teaching: "Sharing wisdom with others",
    Investing: "Building wealth wisely",
    Influence: "Moving others through understanding",
    "Anger Management": "Mastering your emotional responses",
    Death: "Confronting mortality with grace",
    Honesty: "Living with integrity and truth",
    "Moral Compass": "Navigating right and wrong",
    Networking: "Building meaningful professional connections",
    Overwhelmed: "Finding peace in chaos",
    Procrastination: "Overcoming the habit of delay",
    "Time Management": "Making every moment count",
    Quality: "Pursuing excellence in all things",
    Resilience: "Bouncing back stronger",
  };
  return map[tag] || "Explore wisdom on this topic";
}

export function getAmazonUrl(title: string, author: string): string {
  return `https://www.amazon.in/s?k=${encodeURIComponent(`${title} ${author}`)}&tag=vardanmathur-21`;
}

export function getGoodreadsUrl(title: string, author: string): string {
  return `https://www.goodreads.com/search?q=${encodeURIComponent(`${title}`)}`;
}
