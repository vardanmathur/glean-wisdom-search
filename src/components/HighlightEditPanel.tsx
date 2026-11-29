import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { refreshFingerprintAfterEdit, type FingerprintFields } from "@/lib/refreshFingerprint";
import { useToast } from "@/hooks/use-toast";
import { useIsMobile } from "@/hooks/use-mobile";
import { useSessionStorageState } from "@/hooks/useSessionStorageState";
import { Highlight } from "@/lib/data";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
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
import { X, Sparkles, Loader2 } from "lucide-react";
import { toast as sonnerToast } from "sonner";
import { toTitleCase } from "@/lib/utils";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { useAdminMeta } from "@/hooks/useAdminMeta";
import AdminMetaFields from "@/components/admin/AdminMetaFields";

const DRAFT_PREFIX = "glean_card_edit_draft";

interface HighlightEditPanelProps {
  highlight: Highlight | null;
  allTags: string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called after a successful save (the panel closes itself). */
  onSaved?: () => void;
  /**
   * "full" (default): quote, tags, notes, visibility.
   * "note-only": quote shown read-only, notes focused, only my_notes is saved. Same drafts and fingerprint pipeline.
   */
  mode?: "full" | "note-only";
}

/**
 * Slide-out editor for highlights, used inline from HighlightCard by admins.
 * - side="bottom" on mobile, side="right" on desktop.
 * - Drafts persisted to sessionStorage so window switches / PWA backgrounding
 *   don't lose work.
 * - On save, refreshes the row's fingerprint (non-awaited) when its quote,
 *   tags or notes changed and it still has a tag.
 */
const HighlightEditPanel = ({ highlight, allTags, open, onOpenChange, onSaved, mode = "full" }: HighlightEditPanelProps) => {
  const noteOnly = mode === "note-only";
  const notesRef = useRef<HTMLTextAreaElement>(null);
  const isMobile = useIsMobile();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { isAdmin } = useIsAdmin();
  // Admin-only fields, full mode only; kept in their own table and saved as a separate write
  const adminMeta = useAdminMeta(highlight?.id, open && isAdmin && !noteOnly);

  const draftKey = `${DRAFT_PREFIX}_${highlight?.id ?? "none"}`;

  const [quote, setQuote, clearQuote] = useSessionStorageState<string>(`${draftKey}_quote`, "");
  const [tags, setTags, clearTags] = useSessionStorageState<string[]>(`${draftKey}_tags`, []);
  const [notes, setNotes, clearNotes] = useSessionStorageState<string>(`${draftKey}_notes`, "");
  const [visibility, setVisibility, clearVisibility] = useSessionStorageState<string>(`${draftKey}_visibility`, "public");
  const [tagInput, setTagInput, clearTagInput] = useSessionStorageState<string>(`${draftKey}_tagInput`, "");

  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [suggestedTags, setSuggestedTags] = useState<string[]>([]);
  const [suggesting, setSuggesting] = useState(false);
  const [hasFetchedSuggestions, setHasFetchedSuggestions] = useState(false);
  const [lastSuggestedQuote, setLastSuggestedQuote] = useState<string>("");
  const [pendingTaxonomyTag, setPendingTaxonomyTag] = useState<string | null>(null);

  // Always hydrate from server data on open / id change. sessionStorage is for
  // surviving mid-edit window switches, not persisting across reopens.
  useEffect(() => {
    if (!highlight) return;
    setQuote(highlight.text);
    setTags(highlight.tags ?? []);
    setNotes(highlight.myNotes ?? "");
    setVisibility(highlight.visibility ?? "public");
    setTagInput("");
    setPendingTaxonomyTag(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlight?.id, open]);

  const isDirty =
    !!highlight &&
    (quote !== highlight.text ||
      JSON.stringify(tags) !== JSON.stringify(highlight.tags ?? []) ||
      notes !== (highlight.myNotes ?? "") ||
      visibility !== (highlight.visibility ?? "public") ||
      adminMeta.dirty);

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
          bookTitle: highlight?.bookTitle ?? undefined,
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
      sonnerToast.error("Couldn't fetch suggestions");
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
    if (!t) {
      setTagInput("");
      return;
    }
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
    .filter((t) => !tags.some((existing) => existing.toLowerCase() === t.toLowerCase()) && t.toLowerCase().includes(input))
    .sort((a, b) => {
      const aStarts = a.toLowerCase().startsWith(input);
      const bStarts = b.toLowerCase().startsWith(input);
      if (aStarts && !bStarts) return -1;
      if (!aStarts && bStarts) return 1;
      return a.localeCompare(b);
    })
    .slice(0, 20);

  const updateMutation = useMutation({
    mutationFn: async ({ id, updates }: { id: string; updates: Record<string, unknown>; before?: FingerprintFields }) => {
      const { error } = await supabase.from("highlights").update(updates).eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_, { id, updates, before }) => {
      toast({ title: noteOnly ? "Take saved" : "Highlight updated" });
      if (before) refreshFingerprintAfterEdit(id, before, updates);
      // Invalidate any cached highlight lists so the card reflects new content.
      queryClient.invalidateQueries();
      clearDraft();
      onOpenChange(false);
      onSaved?.();
    },
    onError: (err: any) => {
      toast({
        title: "Save failed",
        description: err?.message ?? "Please try again.",
        variant: "destructive",
      });
    },
  });

  const handleSave = async () => {
    if (!highlight) return;
    try {
      await adminMeta.save();
    } catch (err) {
      console.error(err);
      sonnerToast.error("Location and booked status didn't save. Nothing was changed.");
      return;
    }
    updateMutation.mutate({
      id: highlight.id,
      before: { quote: highlight.text, tags: highlight.tags, my_notes: highlight.myNotes ?? null },
      // Note-only sends just the note, so quote, tags and visibility are never touched
      updates: noteOnly
        ? { my_notes: notes.trim() || null }
        : {
            quote: quote.trim(),
            tags,
            my_notes: notes.trim() || null,
            visibility,
          },
    });
  };

  const handleClose = () => {
    if (isDirty) {
      setConfirmDiscard(true);
      return;
    }
    clearDraft();
    onOpenChange(false);
  };

  const confirmDiscardClose = () => {
    clearDraft();
    setConfirmDiscard(false);
    onOpenChange(false);
  };

  return (
    <>
      <Sheet open={open} onOpenChange={(next) => { if (!next) handleClose(); }}>
        <SheetContent
          side={isMobile ? "bottom" : "right"}
          className={
            isMobile
              ? "w-screen max-w-full h-[90vh] overflow-y-auto"
              : "w-full sm:w-[480px] sm:max-w-[480px] overflow-y-auto"
          }
          onOpenAutoFocus={
            noteOnly
              ? (e) => {
                  e.preventDefault();
                  notesRef.current?.focus();
                }
              : undefined
          }
        >
          <SheetHeader>
            <SheetTitle>{noteOnly ? "My take" : "Edit Highlight"}</SheetTitle>
            <SheetDescription className="text-xs">
              {highlight?.bookTitle ?? "Unknown book"}
              {highlight?.author ? ` — ${highlight.author}` : ""}
            </SheetDescription>
          </SheetHeader>

          <div className="space-y-6 mt-6">
            {noteOnly && (
              <blockquote className="max-h-32 overflow-y-auto border-l-2 border-primary/40 pl-3 text-sm italic leading-relaxed text-muted-foreground">
                {highlight?.text}
              </blockquote>
            )}

            {!noteOnly && (
              <>
            <div className="space-y-2">
              <label className="text-sm font-medium text-foreground">Quote</label>
              <Textarea
                value={quote}
                onChange={(e) => setQuote(e.target.value)}
                rows={6}
                className="text-sm leading-relaxed"
              />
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
                  <Badge
                    key={tag}
                    variant="secondary"
                    className="gap-1 cursor-pointer"
                    onClick={() => removeTag(tag)}
                  >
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
                        sonnerToast.success(`'${pendingTaxonomyTag}' added to taxonomy`);
                      } catch {
                        sonnerToast.error("Failed to add to taxonomy");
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
                        type="button"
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
              </>
            )}

            <div className="space-y-2">
              <label className="text-sm font-medium text-foreground">Personal Notes</label>
              <Textarea
                ref={notesRef}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={noteOnly ? 6 : 4}
                placeholder="Add your notes…"
                className="text-sm"
              />
            </div>

            {!noteOnly && (
            <div className="space-y-2">
              <label className="text-sm font-medium text-foreground">Visibility</label>
              <div className="flex gap-2">
                <Button
                  variant={visibility === "public" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setVisibility("public")}
                >
                  Public
                </Button>
                <Button
                  variant={visibility === "private" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setVisibility("private")}
                >
                  Private
                </Button>
              </div>
            </div>
            )}

            {adminMeta.enabled && <AdminMetaFields meta={adminMeta} />}

            <Separator />

            <div className="flex gap-3">
              <Button
                onClick={handleSave}
                disabled={updateMutation.isPending || adminMeta.saving || !quote.trim() || (noteOnly && notes.trim() === (highlight?.myNotes ?? "").trim())}
                className="flex-1"
              >
                {updateMutation.isPending ? "Saving…" : noteOnly ? "Save take" : "Save"}
              </Button>
              <Button
                variant="outline"
                onClick={handleClose}
                disabled={updateMutation.isPending}
                className="flex-1"
              >
                Cancel
              </Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>

      <AlertDialog open={confirmDiscard} onOpenChange={setConfirmDiscard}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard unsaved changes?</AlertDialogTitle>
            <AlertDialogDescription>
              Your edits to this highlight will be lost.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDiscardClose}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Discard
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};

export default HighlightEditPanel;
