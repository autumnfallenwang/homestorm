"use client";

import { sourceFamily } from "@homestorm/shared";
import {
  BookmarkPlus,
  ChartBarBig,
  Download,
  Loader2,
  MoreHorizontal,
  NotebookPen,
  Trash2,
  Users,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { Fragment, useState } from "react";
import { useMeetings } from "@/components/shell/meetings-context";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import type { Connection } from "@/hooks/use-meeting";
import { api } from "@/lib/api";
import { compactNumber, meetingStatus, meetingTotals } from "@/lib/format";
import { BriefButton } from "./brief";
import { useRoom } from "./room-context";
import { SaveQuickStartDialog } from "./save-quick-start-dialog";

export function MeetingHeader({
  connection,
  onToggleSeats,
  briefShown,
  onToggleBrief,
}: {
  connection: Connection;
  onToggleSeats: () => void;
  briefShown: boolean;
  onToggleBrief: () => void;
}) {
  const { id, state, running, act, openWrapUp, openPoll } = useRoom();
  const { refresh } = useMeetings();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(state.meeting.title);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const totals = meetingTotals(state.messages);
  const seated = state.seats.some((s) => !s.removedAt);
  const [saveOpen, setSaveOpen] = useState(false);
  const status =
    connection === "reconnecting"
      ? "Reconnecting…"
      : (meetingStatus(state) ?? (state.messages.length ? "Waiting for you" : "New meeting"));

  async function saveTitle() {
    setEditing(false);
    const t = title.trim();
    if (!t || t === state.meeting.title) return setTitle(state.meeting.title);
    if (await act(() => api.updateMeeting(id, { title: t }))) void refresh();
  }

  async function remove() {
    setDeleting(true);
    if (await act(() => api.deleteMeeting(id))) {
      await refresh();
      router.replace("/");
    }
    setDeleting(false);
  }

  return (
    // What fits depends on the header's own width, not the screen's: both side panels fold. Labels show from 48rem, and
    // below 36rem Export and Save setup are only in the menu, so the title keeps its room.
    <header className="@container flex items-center gap-2 border-b px-4 py-2.5 pl-12 md:pl-4">
      <div className="min-w-0 flex-1">
        {editing ? (
          <Input
            autoFocus
            aria-label="Meeting title"
            value={title}
            maxLength={200}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={saveTitle}
            onKeyDown={(e) => {
              if (e.key === "Enter") void saveTitle();
              if (e.key === "Escape") {
                setTitle(state.meeting.title);
                setEditing(false);
              }
            }}
            className="h-7 text-base font-semibold"
          />
        ) : (
          <button
            type="button"
            title="Rename"
            onClick={() => {
              setTitle(state.meeting.title);
              setEditing(true);
            }}
            className="block max-w-full truncate text-left text-base font-semibold hover:underline"
          >
            {state.meeting.title}
          </button>
        )}
        <p className="flex items-center gap-x-1.5 overflow-hidden text-xs whitespace-nowrap text-muted-foreground">
          {running && <Loader2 className="size-3 animate-spin text-brand" />}
          <span className={running ? "font-medium text-brand" : undefined}>{status}</span>
          {totals.tokens > 0 && (
            <>
              <span aria-hidden>·</span>
              <span
                title={
                  totals.estimated
                    ? "Estimated: llmgw doesn't report usage for streamed answers yet"
                    : undefined
                }
              >
                {totals.estimated ? "≈" : ""}
                {compactNumber(totals.tokens)} tokens
              </span>
            </>
          )}
          {totals.spend.map(({ source, usd }) => (
            <Fragment key={source}>
              <span aria-hidden>·</span>
              <span>
                {sourceFamily(source)} ${usd.toFixed(4)}
              </span>
            </Fragment>
          ))}
        </p>
      </div>
      <BriefButton shown={briefShown} onToggle={onToggleBrief} />
      <Button asChild variant="outline" size="sm" className="hidden h-8 @xl:inline-flex">
        <a href={api.exportUrl(id)} download aria-label="Export" title="Export as Markdown">
          <Download />
          <span className="hidden @3xl:inline">Export</span>
        </a>
      </Button>
      <Button
        variant="outline"
        size="sm"
        className="hidden h-8 @xl:inline-flex"
        aria-label="Save setup"
        title="Save these seats and room rules as a quick start"
        onClick={() => setSaveOpen(true)}
        disabled={!seated}
      >
        <BookmarkPlus />
        <span className="hidden @3xl:inline">Save setup</span>
      </Button>
      <Button
        variant="outline"
        size="sm"
        className="h-8"
        onClick={() => openPoll()}
        disabled={running || !state.seats.some((s) => !s.removedAt && !s.muted)}
        aria-label="Poll"
        title="Ask every seat one question, answered privately in one line"
      >
        <ChartBarBig />
        <span className="hidden @3xl:inline">Poll</span>
      </Button>
      <Button
        size="sm"
        className="h-8"
        aria-label="Wrap up"
        title="Have a seat write the minutes, the decision or the open questions"
        onClick={openWrapUp}
        disabled={running || !seated}
      >
        <NotebookPen />
        <span className="hidden @3xl:inline">Wrap up</span>
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="size-8 lg:hidden"
        aria-label="Show seats"
        onClick={onToggleSeats}
      >
        <Users />
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="size-8" aria-label="Meeting options">
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem asChild>
            <a href={api.exportUrl(id)} download>
              <Download />
              Export
            </a>
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!seated} onSelect={() => setSaveOpen(true)}>
            <BookmarkPlus />
            Save setup
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onSelect={() => setConfirmDelete(true)}>
            <Trash2 />
            Delete meeting
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <SaveQuickStartDialog open={saveOpen} onOpenChange={setSaveOpen} />
      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete this meeting?</DialogTitle>
            <DialogDescription>
              "{state.meeting.title}" and its whole transcript are deleted. Export it first if you
              want a copy.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={remove} disabled={deleting}>
              {deleting && <Loader2 className="animate-spin" />}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </header>
  );
}
