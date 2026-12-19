"use client";

import {
  ATTACHMENT_LIMITS,
  BRIEF_MAX_CHARS,
  findPreset,
  MEETING_PRESETS,
  prettyModelName,
  type SavedQuickStart,
} from "@homestorm/shared";
import { Loader2, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { AttachButton, AttachmentStrip, shownPending } from "@/components/meeting/attachments";
import { SeatAvatar } from "@/components/meeting/source";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Textarea } from "@/components/ui/textarea";
import { api, type ModelsResponse } from "@/lib/api";
import {
  briefFilesProblem,
  filesFrom,
  type PendingFile,
  pendingForBrief,
  readFiles,
  toAttachmentInputs,
} from "@/lib/attachments";
import { presetRoomRules, presetSeatRows } from "@/lib/presets";
import { cn } from "@/lib/utils";
import { useMeetings } from "./meetings-context";

/**
 * "New meeting": the chair types the title (automatic titles are out of v1) and, optionally, the brief with its images
 * and text files, which used to need a second step in the brief editor. A quick start (ADR 0023) brings its room rules
 * and seats, each seat showing the model it will get; the chair can leave seats out.
 */
export function NewMeetingDialog({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { refresh } = useMeetings();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [brief, setBrief] = useState("");
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [presetId, setPresetId] = useState<string | null>(null);
  const [mine, setMine] = useState<SavedQuickStart[]>([]);
  const [mineError, setMineError] = useState(false);
  const [deleting, setDeleting] = useState<"ask" | "busy" | null>(null);
  const [leaveOut, setLeaveOut] = useState<number[]>([]);
  const [models, setModels] = useState<ModelsResponse | null>(null);
  const [modelsError, setModelsError] = useState(false);
  const fileProblem = briefFilesProblem(files.map(pendingForBrief));
  const builtIn = findPreset(presetId);
  const own = mine.find((q) => q.id === presetId);
  const preset = builtIn ?? own;
  const rows = preset ? presetSeatRows(preset, models?.models ?? null, leaveOut) : [];
  // Until llmgw's list is in, every seat counts: the API picks the models when the meeting is made.
  const seated = rows.filter((r) => !r.leftOut && (r.model || !models)).length;

  // The models on the plans, so each seat shows the model it will really get.
  useEffect(() => {
    if (!open || models) return;
    setModelsError(false);
    api.listModels().then(setModels, () => setModelsError(true));
  }, [open, models]);

  // The chair's own, fresh each time: one may have just been saved from a meeting (ADR 0025).
  useEffect(() => {
    if (!open) return;
    setMineError(false);
    api.listQuickStarts().then(setMine, () => setMineError(true));
  }, [open]);

  function pick(id: string | null) {
    setPresetId(id);
    setLeaveOut([]);
    setDeleting(null);
  }

  async function removeOwn(q: SavedQuickStart) {
    setDeleting("busy");
    setError(null);
    try {
      await api.deleteQuickStart(q.id);
      setMine((list) => list.filter((x) => x.id !== q.id));
      pick(null);
    } catch (err) {
      setDeleting(null);
      setError(err instanceof Error ? err.message : "Couldn't delete the quick start.");
    }
  }

  async function addFiles(list: File[]) {
    const { ok, errors } = await readFiles(list);
    setFiles((f) => [...f, ...ok]);
    setFileError(errors.join(" ") || null);
  }

  async function submit(e: { preventDefault: () => void }) {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const meeting = await api.createMeeting(
        title.trim(),
        brief,
        toAttachmentInputs(files),
        presetId ? { id: presetId, leaveOut } : undefined,
      );
      await refresh();
      setOpen(false);
      setTitle("");
      setBrief("");
      setFiles([]);
      setFileError(null);
      pick(null);
      router.push(`/m/${meeting.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't create the meeting.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="flex max-h-[90vh] flex-col overflow-hidden sm:max-w-2xl">
        <form onSubmit={submit} className="flex min-h-0 flex-col gap-4">
          <DialogHeader>
            <DialogTitle>New meeting</DialogTitle>
            <DialogDescription>
              Start blank and add seats yourself, or start from a quick start with its seats ready.
              You can change everything later.
            </DialogDescription>
          </DialogHeader>
          {/* Scrolls on its own so the footer (Create meeting) stays in view. */}
          <div className="-m-1 min-h-0 flex-1 space-y-4 overflow-y-auto p-1">
            <fieldset className="space-y-1.5">
              <legend className="mb-1.5 text-sm font-medium">Start from</legend>
              <div className="grid gap-2 sm:grid-cols-3">
                <PresetCard
                  name="Blank"
                  when="No seats yet: pick each model and setting yourself."
                  checked={!preset}
                  onPick={() => pick(null)}
                />
                {mine.length > 0 && <GroupTitle>Yours</GroupTitle>}
                {mine.map((q) => (
                  <PresetCard
                    key={q.id}
                    name={q.name}
                    when={q.when || presetRoomRules(q)}
                    pace={`${q.seats.length} seat${q.seats.length === 1 ? "" : "s"}`}
                    checked={presetId === q.id}
                    onPick={() => pick(q.id)}
                  />
                ))}
                {mine.length > 0 && <GroupTitle>Built in</GroupTitle>}
                {MEETING_PRESETS.map((p) => (
                  <PresetCard
                    key={p.id}
                    name={p.name}
                    when={p.when}
                    pace={p.pace}
                    checked={presetId === p.id}
                    onPick={() => pick(p.id)}
                  />
                ))}
              </div>
              {mineError && (
                <p className="text-xs text-muted-foreground">
                  Couldn't load the quick starts you saved.
                </p>
              )}
            </fieldset>
            {preset && (
              <section
                aria-label={`${preset.name} seats`}
                className="space-y-2 rounded-lg border p-3"
              >
                {preset.when && <p className="text-sm">{preset.when}</p>}
                <p className="text-xs text-muted-foreground">
                  Room rules:{" "}
                  {presetRoomRules(preset, {
                    web: models ? models.webTools || preset.webAccess !== "off" : true,
                    code: models ? models.codeRun : true,
                  })}
                  {models && !models.webTools && preset.webAccess !== "off" && (
                    <> · web tools aren't available on this server</>
                  )}
                </p>
                <ul className="space-y-1">
                  {rows.map((r) => (
                    <li key={r.index} className="flex items-start gap-2.5">
                      <Checkbox
                        id={`preset-seat-${r.index}`}
                        className="mt-1.5"
                        checked={!r.leftOut}
                        disabled={!!models && !r.model}
                        onCheckedChange={(on) =>
                          setLeaveOut((l) =>
                            on ? l.filter((i) => i !== r.index) : [...l, r.index],
                          )
                        }
                      />
                      <label
                        htmlFor={`preset-seat-${r.index}`}
                        title={r.persona ?? undefined}
                        className={cn(
                          "flex min-w-0 flex-1 items-start gap-2",
                          (r.leftOut || (models && !r.model)) && "opacity-50",
                        )}
                      >
                        <SeatAvatar name={r.name} source={r.source} size="sm" dashed={r.muted} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm">
                            {r.name}
                            {r.model && r.name !== prettyModelName(r.model) && (
                              <span className="text-muted-foreground">
                                {" "}
                                · {prettyModelName(r.model)}
                              </span>
                            )}
                            {!models && r.name !== r.lines[0] && (
                              <span className="text-muted-foreground"> · {r.lines[0]}</span>
                            )}
                          </span>
                          <span className="block text-xs text-muted-foreground">
                            {r.model || !models
                              ? [r.persona ? "role" : "", ...r.settings]
                                  .filter(Boolean)
                                  .join(" · ") || "the defaults"
                              : `No ${r.lines.join(" or ")} model is on your plans now: it won't be seated`}
                          </span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-muted-foreground">
                  {!models && !modelsError && (
                    <span className="inline-flex items-center gap-1">
                      <Loader2 className="size-3 animate-spin" /> Checking which models are on your
                      plans…
                    </span>
                  )}
                  {modelsError &&
                    "Couldn't ask llmgw which models are on your plans; each seat will get the newest it can when the meeting is made."}
                  {models &&
                    `${seated} of ${rows.length} seats, ${
                      preset.seats.every((s) => s.lines.length)
                        ? "each on the newest model of its line"
                        : 'each on the newest model of its line unless it says "always this model"'
                    }. Hover a role to read it.`}
                </p>
                {own && (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    {deleting ? (
                      <>
                        <span className="flex-1">
                          Delete "{own.name}"? Meetings made from it stay.
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7"
                          onClick={() => setDeleting(null)}
                        >
                          Keep
                        </Button>
                        <Button
                          type="button"
                          variant="destructive"
                          size="sm"
                          className="h-7"
                          disabled={deleting === "busy"}
                          onClick={() => void removeOwn(own)}
                        >
                          Delete
                        </Button>
                      </>
                    ) : (
                      <>
                        <span className="flex-1">
                          To change it, save a meeting under the same name.
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7"
                          onClick={() => setDeleting("ask")}
                        >
                          <Trash2 />
                          <span>Delete</span>
                        </Button>
                      </>
                    )}
                  </div>
                )}
              </section>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="meeting-title">Title</Label>
              <Input
                id="meeting-title"
                autoFocus
                value={title}
                maxLength={200}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={builtIn?.titleExample ?? "e.g. Cache at the edge or in the API?"}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="meeting-brief">
                Brief <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Textarea
                id="meeting-brief"
                rows={5}
                value={brief}
                onChange={(e) => setBrief(e.target.value)}
                onPaste={(e) => {
                  const pasted = filesFrom(e.clipboardData);
                  if (!pasted.length) return;
                  e.preventDefault();
                  void addFiles(pasted);
                }}
                onDragOver={(e) => e.dataTransfer.types.includes("Files") && e.preventDefault()}
                onDrop={(e) => {
                  if (!e.dataTransfer.files.length) return;
                  e.preventDefault();
                  void addFiles(filesFrom(e.dataTransfer));
                }}
                placeholder={
                  builtIn?.steps[0] ??
                  "Background and facts every seat should always have. You can change it later."
                }
              />
              <AttachmentStrip
                files={shownPending(files)}
                size="sm"
                onRemove={(key) => setFiles((f) => f.filter((x) => x.key !== key))}
              />
              <div className="flex items-start gap-2">
                <AttachButton
                  onFiles={(f) => void addFiles(f)}
                  label="Add images, PDFs, Word or text files to the brief"
                />
                <p
                  className={cn(
                    "pt-1 text-xs",
                    brief.length > BRIEF_MAX_CHARS || fileProblem || fileError
                      ? "text-destructive"
                      : "text-muted-foreground",
                  )}
                >
                  Every seat always sees it; it's never trimmed.{" "}
                  {brief.length.toLocaleString("en-US")} / {BRIEF_MAX_CHARS.toLocaleString("en-US")}{" "}
                  characters
                  {(fileProblem || fileError) && ` · ${fileProblem ?? fileError}`}
                  {!fileProblem &&
                    !fileError &&
                    ` · up to ${ATTACHMENT_LIMITS.briefImages} images and ${ATTACHMENT_LIMITS.briefTextFileChars.toLocaleString("en-US")} characters of text files`}
                </p>
              </div>
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={
                busy ||
                !title.trim() ||
                brief.length > BRIEF_MAX_CHARS ||
                !!fileProblem ||
                (!!preset && !seated)
              }
            >
              {busy && <Loader2 className="animate-spin" />}
              Create meeting
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Splits "Start from" into the chair's own quick starts and the built-in ones. */
function GroupTitle({ children }: { children: ReactNode }) {
  return <p className="pt-1 text-xs font-medium text-muted-foreground sm:col-span-3">{children}</p>;
}

/** One choice in "Start from": a quick start's name, when to pick it, and its pace. A native radio, so the arrow keys
 * move between them. */
function PresetCard({
  name,
  when,
  pace,
  checked,
  onPick,
}: {
  name: string;
  when: string;
  pace?: string;
  checked: boolean;
  onPick: () => void;
}) {
  return (
    <label
      title={when}
      className={cn(
        // relative: the hidden radio sits inside its card, so focusing it scrolls the list, not the dialog.
        "relative flex cursor-pointer flex-col gap-0.5 rounded-lg border p-2.5 text-left transition-colors hover:bg-accent",
        "has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50",
        checked && "border-primary bg-accent ring-1 ring-primary",
      )}
    >
      <input
        type="radio"
        name="start-from"
        className="sr-only"
        checked={checked}
        onChange={onPick}
      />
      <span className="text-sm font-medium">{name}</span>
      <span className="line-clamp-2 text-xs text-muted-foreground">{when}</span>
      {pace && <span className="mt-auto pt-1 text-[0.6875rem] text-muted-foreground">{pace}</span>}
    </label>
  );
}
