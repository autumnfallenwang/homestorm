// HTTP client for the homestorm API. Every call sends the portal's cookie (ADR 0022), and a call the portal refuses
// leaves for its sign-in or the "no access" screen (lib/portal.ts).

import type {
  AddSeatInput,
  AttachmentInput,
  Limits,
  Me,
  Meeting,
  MeetingState,
  MeetingSummary,
  Message,
  ModelInfo,
  PollInput,
  PresetChoice,
  Round,
  SavedQuickStart,
  SaveQuickStartInput,
  Seat,
  SendActionInput,
  Source,
  UpdateMeetingInput,
  UpdateSeatInput,
  WrapUpInput,
} from "@homestorm/shared";
import { leaveFor, type Refusal, refusalOf } from "./portal";

/** The API's base URL: baked at build time for the browser (NEXT_PUBLIC_API_URL), local dev otherwise. */
export function apiBaseUrl(): string {
  if (typeof window === "undefined") {
    return process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";
  }
  return process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${apiBaseUrl()}${path}`, {
    method,
    headers: body !== undefined ? { "content-type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    credentials: "include",
    cache: "no-store",
  });
  if (res.status === 204) return undefined as T;
  const parsed = (await res.json().catch(() => null)) as
    | (T & { error?: string; message?: string })
    | null;
  if (!res.ok) {
    const refusal = refusalOf(res.status, parsed);
    if (refusal && typeof window !== "undefined") leaveFor(refusal);
    throw new ApiError(
      res.status,
      parsed?.error ?? parsed?.message ?? `Request failed (${res.status})`,
    );
  }
  return parsed as T;
}

export interface ModelsResponse {
  models: ModelInfo[];
  families: Partial<Record<Source, Limits | null>>;
  /** The Standard context budget (the server's VIEW_TOKEN_BUDGET). */
  standardContextBudget: number;
  /** mcpgw answers, so the web features can be offered (ADR 0014). */
  webTools: boolean;
  /** mcpgw offers code_run, so seats can be given Python (ADR 0021). */
  codeRun: boolean;
}

export type Session = { status: "ok"; me: Me } | { status: "refused"; refusal: Refusal };

/**
 * Who is signed in, or the portal's refusal, without leaving the page: the session gate decides. Throws when the API
 * or the portal doesn't answer (`ApiError` 503 for the portal), and the gate asks again.
 */
export async function getSession(): Promise<Session> {
  const res = await fetch(`${apiBaseUrl()}/api/me`, { credentials: "include", cache: "no-store" });
  const body = (await res.json().catch(() => null)) as { error?: string } | null;
  if (res.ok) return { status: "ok", me: body as Me };
  const refusal = refusalOf(res.status, body);
  if (refusal) return { status: "refused", refusal };
  throw new ApiError(res.status, body?.error ?? `Request failed (${res.status})`);
}

export const api = {
  listMeetings: () => request<MeetingSummary[]>("GET", "/api/meetings"),
  /** `preset`: start from a quick start (ADR 0023). `unseated` names its seats no model could be found for. */
  createMeeting: (
    title: string,
    brief?: string,
    briefAttachments: AttachmentInput[] = [],
    preset?: PresetChoice,
  ) =>
    request<Meeting & { unseated: string[] }>("POST", "/api/meetings", {
      title,
      ...(brief?.trim() ? { brief } : {}),
      ...(briefAttachments.length ? { briefAttachments } : {}),
      ...(preset ? { preset } : {}),
    }),
  setBrief: (
    id: string,
    content: string,
    files: { keepAttachmentIds?: string[]; attachments?: AttachmentInput[] } = {},
  ) =>
    request<{ changed: boolean; message: Message | null }>("PUT", `/api/meetings/${id}/brief`, {
      content,
      ...files,
    }),
  attachmentUrl: (meetingId: string, attachmentId: string) =>
    `${apiBaseUrl()}/api/meetings/${meetingId}/attachments/${attachmentId}`,
  getMeeting: (id: string) => request<MeetingState>("GET", `/api/meetings/${id}`),
  updateMeeting: (id: string, patch: UpdateMeetingInput) =>
    request<Meeting>("PATCH", `/api/meetings/${id}`, patch),
  deleteMeeting: (id: string) => request<void>("DELETE", `/api/meetings/${id}`),
  /** The quick starts the chair saved (ADR 0025). */
  listQuickStarts: () => request<SavedQuickStart[]>("GET", "/api/quick-starts"),
  saveQuickStart: (meetingId: string, input: SaveQuickStartInput) =>
    request<SavedQuickStart>("POST", `/api/meetings/${meetingId}/quick-start`, input),
  deleteQuickStart: (id: string) => request<void>("DELETE", `/api/quick-starts/${id}`),
  listModels: () => request<ModelsResponse>("GET", "/api/models"),
  limits: (id: string) =>
    request<Record<string, Limits | null>>("GET", `/api/meetings/${id}/limits`),
  addSeat: (id: string, input: AddSeatInput) =>
    request<Seat>("POST", `/api/meetings/${id}/seats`, input),
  updateSeat: (id: string, seatId: string, patch: UpdateSeatInput) =>
    request<Seat>("PATCH", `/api/meetings/${id}/seats/${seatId}`, patch),
  moveSeat: (id: string, seatId: string, direction: "up" | "down") =>
    request<Seat[]>("POST", `/api/meetings/${id}/seats/${seatId}/move`, { direction }),
  removeSeat: (id: string, seatId: string) =>
    request<void>("DELETE", `/api/meetings/${id}/seats/${seatId}`),
  send: (id: string, action: SendActionInput) =>
    request<{ message: Message | null; round: Round | null }>(
      "POST",
      `/api/meetings/${id}/actions`,
      action,
    ),
  wrapUp: (id: string, input: WrapUpInput) =>
    request<Round>("POST", `/api/meetings/${id}/wrap-up`, input),
  /** A poll (ADR 0020): every active seat answers privately, in one line. */
  poll: (id: string, input: PollInput) =>
    request<{ message: Message; round: Round }>("POST", `/api/meetings/${id}/poll`, input),
  stop: (id: string, messageId?: string) =>
    request<{ ok: true }>("POST", `/api/meetings/${id}/stop`, messageId ? { messageId } : {}),
  retry: (id: string, messageId: string) =>
    request<Round>("POST", `/api/meetings/${id}/messages/${messageId}/retry`, {}),
  keep: (id: string, messageId: string) =>
    request<Message>("POST", `/api/meetings/${id}/messages/${messageId}/keep`, {}),
  skip: (id: string, messageId: string) =>
    request<Message>("POST", `/api/meetings/${id}/messages/${messageId}/skip`, {}),
  post: (id: string, messageId: string) =>
    request<Message>("POST", `/api/meetings/${id}/messages/${messageId}/post`, {}),
  exportUrl: (id: string) => `${apiBaseUrl()}/api/meetings/${id}/export.md`,
  eventsUrl: (id: string) => `${apiBaseUrl()}/api/meetings/${id}/events`,
};
