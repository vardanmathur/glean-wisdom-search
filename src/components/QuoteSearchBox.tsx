import { Search, X } from "lucide-react";

interface Props {
  value: string;
  onChange: (value: string) => void;
  onClear: () => void;
}

// Compact search box that takes the space left in its row. 16px text on phones so the browser does not zoom in.
const QuoteSearchBox = ({ value, onChange, onClear }: Props) => (
  <div className="relative ml-auto min-w-0 flex-1 sm:max-w-[240px]">
    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
    <input
      type="text"
      inputMode="search"
      enterKeyHint="search"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") onClear();
      }}
      placeholder="Search quotes"
      aria-label="Search quotes in this book"
      className="h-9 w-full rounded-md border border-input bg-background pl-8 pr-8 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm"
    />
    {value && (
      <button
        type="button"
        onClick={onClear}
        aria-label="Clear search"
        className="absolute right-1 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
      >
        <X className="h-4 w-4" />
      </button>
    )}
  </div>
);

export default QuoteSearchBox;
