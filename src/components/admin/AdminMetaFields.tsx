import { Button } from "@/components/ui/button";
import type { useAdminMeta } from "@/hooks/useAdminMeta";
import type { BookedStatus } from "@/lib/adminMeta";

const CHOICES: { value: BookedStatus | null; label: string }[] = [
  { value: null, label: "Not booked" },
  { value: "Concept covered", label: "Concept covered" },
  { value: "Booked", label: "Booked" },
];

// Admin-only Location and Booked status, shared by both highlight editors.
const AdminMetaFields = ({ meta }: { meta: ReturnType<typeof useAdminMeta> }) => (
  <div className="space-y-4">
    {meta.failed && <p className="text-xs text-destructive">Couldn't load location and booked status.</p>}
    <div className="space-y-2">
      <label htmlFor="admin-meta-location" className="text-sm font-medium text-foreground">
        Location
      </label>
      <input
        id="admin-meta-location"
        value={meta.location}
        onChange={(e) => meta.setLocation(e.target.value)}
        disabled={!meta.loaded}
        placeholder={meta.loaded || meta.failed ? "Page or Kindle location" : "Loading…"}
        className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50"
      />
    </div>
    <div className="space-y-2">
      <span className="text-sm font-medium text-foreground">Booked status</span>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Booked status">
        {CHOICES.map((c) => {
          const active = meta.loaded && meta.status === c.value;
          return (
            <Button
              key={c.label}
              type="button"
              size="sm"
              variant={active ? "default" : "outline"}
              aria-pressed={active}
              disabled={!meta.loaded}
              onClick={() => meta.setStatus(c.value)}
            >
              {c.label}
            </Button>
          );
        })}
      </div>
    </div>
  </div>
);

export default AdminMetaFields;
