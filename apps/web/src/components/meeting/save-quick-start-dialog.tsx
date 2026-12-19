"use client";

import {
  MEETING_PRESETS,
  meetingSetup,
  presetSeatLines,
  prettyModelName,
  QUICK_START_MAX_SEATS,
  QUICK_START_NAME_MAX,
  QUICK_START_WHEN_MAX,
  type SavedQuickStart,
  sameNameQuickStart,
} from "@homestorm/shared";
import { BookmarkPlus, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { shortDate } from "@/lib/format";
import { presetRoomRules, presetSeatSettings } from "@/lib/presets";
import { useRoom } from "./room-context";
import { SeatAvatar } from "./source";

/**
 * Save this meeting's room rules and seats as a quick start of the chair's own (ADR 0025), to pick in New meeting. A
 * name they already used replaces that one, so a setup can be tuned in a meeting and saved back.
 */
export function SaveQuickStartDialog() {
  const { id, state, models, webTools, codeRun } = useRoom();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [when, setWhen] = useState("");
  const [mine, setMine] = useState<SavedQuickStart[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavedQuickStart | null>(null);

  // Until llmgw's list is in, which seats are on the newest version isn't known, so the preview doesn't say.
  const known = models.size > 0;
  const usable = known
    ? [...models.values()].filter((m) => m.available).map((m) => m.id)
    : state.seats.map((s) => s.model);
  const setup = meetingSetup(state.meeting, state.seats, usable);
  const existing = sameNameQuickStart(name, mine);
  const builtIn = sameNameQuickStart(name, MEETING_PRESETS);
  const tooMany = setup.seats.length > QUICK_START_MAX_SEATS;

  const startedFrom = state.meeting.preset;
  useEffect(() => {
    if (!open) return;
    setSaved(null);
    setError(null);
    api.listQuickStarts().then(
      (list) => {
        setMine(list);
        // Made from one of their own: offer to save back to it.
        const from = list.find((q) => q.id === startedFrom);
        if (!from) return;
        setName((n) => n || from.name);
        setWhen((w) => w || from.when);
      },
      // Without the list, a name that's taken is still refused when saving.
      () => {},
    );
  }, [open, startedFrom]);

  async function save(e: { preventDefault: () => void }) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setSaved(await api.saveQuickStart(id, { name, when, replace: !!existing }));
      setName("");
      setWhen("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the quick start.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="h-8 w-full"
          disabled={!setup.seats.length}
          title={
            setup.seats.length
              ? "Save these seats and room rules, to start new meetings from"
              : "Add a seat first"
          }
        >
          <BookmarkPlus />
          <span>Save as quick start</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="flex max-h-[90vh] flex-col overflow-hidden sm:max-w-md">
        {saved ? (
          <>
            <DialogHeader>
              <DialogTitle>Saved "{saved.name}"</DialogTitle>
              <DialogDescription>
                It's in New meeting, under Yours. Changing this meeting doesn't change it; save
                again under the same name to update it.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button onClick={() => setOpen(false)}>Done</Button>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={save} className="flex min-h-0 flex-col gap-4">
            <DialogHeader>
              <DialogTitle>Save as quick start</DialogTitle>
              <DialogDescription>
                Keeps the seats and room rules, to start new meetings from. The brief and the
                messages stay in this meeting.
              </DialogDescription>
            </DialogHeader>
            <div className="-m-1 min-h-0 flex-1 space-y-4 overflow-y-auto p-1">
              <div className="space-y-1.5">
                <Label htmlFor="quick-start-name">Name</Label>
                <Input
                  id="quick-start-name"
                  autoFocus
                  value={name}
                  maxLength={QUICK_START_NAME_MAX}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Contract review"
                />
                {builtIn && (
                  <p className="text-xs text-destructive">
                    "{builtIn.name}" is one of the built-in quick starts. Pick another name.
                  </p>
                )}
                {existing && (
                  <p className="text-xs text-muted-foreground">
                    Replaces your "{existing.name}", saved {shortDate(existing.updatedAt)}.
                  </p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="quick-start-when">
                  When to use it{" "}
                  <span className="font-normal text-muted-foreground">(optional)</span>
                </Label>
                <Input
                  id="quick-start-when"
                  value={when}
                  maxLength={QUICK_START_WHEN_MAX}
                  onChange={(e) => setWhen(e.target.value)}
                  placeholder="e.g. Check a contract before signing"
                />
              </div>
              <section aria-label="What's saved" className="space-y-2 rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">
                  Room rules: {presetRoomRules(setup, { web: webTools, code: codeRun })}
                </p>
                <ul className="space-y-1.5">
                  {setup.seats.map((s, i) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list; two seats can be the same
                    <li key={i} className="flex items-start gap-2">
                      <SeatAvatar
                        name={s.name ?? prettyModelName(s.model)}
                        source={s.source}
                        size="sm"
                        dashed={s.muted}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm">
                          {s.name ?? prettyModelName(s.model)}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {[
                            known && s.lines.length
                              ? `always the newest ${presetSeatLines(s)[0]}`
                              : "",
                            s.name && !s.lines.length ? prettyModelName(s.model) : "",
                            s.persona ? "role" : "",
                            ...presetSeatSettings(known ? s : { ...s, lines: ["claude-opus"] }),
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
              {tooMany && (
                <p className="text-sm text-destructive">
                  A quick start holds up to {QUICK_START_MAX_SEATS} seats.
                </p>
              )}
              {error && <p className="text-sm text-destructive">{error}</p>}
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy || !name.trim() || !!builtIn || tooMany}>
                {busy && <Loader2 className="animate-spin" />}
                <span>{existing ? "Replace" : "Save"}</span>
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
