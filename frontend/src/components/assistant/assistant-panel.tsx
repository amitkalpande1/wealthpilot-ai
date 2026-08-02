'use client';

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Loader2, Paperclip, Send, Sparkles, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { MarkdownLite } from './markdown-lite';

/**
 * The panel talks to the local Eve agent server (`eve dev`, assistant/ workspace)
 * over its HTTP session API:
 *   POST  /eve/v1/session                    → { sessionId, continuationToken }
 *   POST  /eve/v1/session/:id                → follow-up with continuationToken
 *   GET   /eve/v1/session/:id/stream         → NDJSON event stream
 *   POST  /eve/v1/session/:id/cancel         → cancel the in-flight turn
 * CORS is enabled on the eve channel, so the browser calls it directly.
 */
const ASSISTANT_URL = process.env.NEXT_PUBLIC_ASSISTANT_URL ?? 'http://localhost:2000';

const NOT_RUNNING_MESSAGE =
  'Assistant server not running — start it with: npm run dev -w assistant';

const SUGGESTIONS = [
  'How is my portfolio doing?',
  'Am I adequately insured?',
  'Project my wealth at 8% vs 11%',
  'What should I do with my idle cash?',
];

const TOOL_LABELS: Record<string, string> = {
  get_dashboard: 'checked dashboard',
  list_investments: 'looked up investments',
  get_investment_summary: 'summarized portfolio',
  list_banks: 'checked bank accounts',
  list_insurance: 'reviewed insurance policies',
  list_loans: 'checked loans',
  list_goals: 'reviewed goals',
  list_sips: 'checked SIPs',
  get_tax_computation: 'computed tax',
  get_tax_suggestions: 'fetched tax suggestions',
  get_fx_rates: 'checked FX rates',
  get_projection: 'ran wealth projection',
  get_cashflow: 'analyzed cashflow',
  get_advisor_recommendations: 'consulted advisor rules',
  create_investment: 'created investment',
  update_investment: 'updated investment',
  add_investment_transaction: 'recorded transaction',
  create_bank_account: 'added bank account',
  create_insurance_policy: 'added insurance policy',
  create_goal: 'created goal',
  create_task: 'created task',
  record_income: 'recorded income',
  record_expense: 'recorded expense',
  update_fx_rate: 'updated FX rate',
  record_net_worth_snapshot: 'saved net-worth snapshot',
};

function toolLabel(name: string): string {
  return TOOL_LABELS[name] ?? name.replace(/_/g, ' ');
}

// ---------- Local chat model ----------

type MsgPart =
  | { type: 'text'; key: string; text: string }
  | { type: 'file'; label: string }
  | { type: 'tool'; name: string; callId: string; done: boolean };

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  parts: MsgPart[];
}

type ChatStatus = 'ready' | 'submitted' | 'streaming';

/** One NDJSON line from the eve stream. Only the fields the panel renders. */
interface EveStreamEvent {
  type: string;
  data?: Record<string, unknown>;
}

interface SessionCursor {
  sessionId: string | null;
  continuationToken: string | null;
  /** Absolute count of stream events already consumed (eve `startIndex`). */
  cursor: number;
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error('Could not read file'));
    reader.readAsDataURL(file);
  });
}

// ---------- Presentational bits (unchanged design) ----------

function ToolChip({ name, running }: { name: string; running: boolean }) {
  return (
    <div className="my-1 flex items-center gap-1.5 text-[11px] text-muted-ink">
      {running ? <Loader2 className="h-3 w-3 animate-spin" /> : <span aria-hidden>⚙</span>}
      <span>{running ? `${toolLabel(name).replace(/ed\b/, 'ing')}…` : toolLabel(name)}</span>
    </div>
  );
}

function AttachmentChip({ label }: { label: string }) {
  return (
    <span className="inline-flex max-w-full items-center gap-1 truncate rounded-full border border-border bg-foreground/5 px-2 py-0.5 text-[11px] text-secondary-ink">
      <Paperclip className="h-3 w-3 shrink-0" />
      <span className="truncate">{label}</span>
    </span>
  );
}

function MessagePart({ part }: { part: MsgPart }) {
  if (part.type === 'text') {
    return <MarkdownLite text={part.text} />;
  }
  if (part.type === 'file') {
    return <AttachmentChip label={part.label} />;
  }
  return <ToolChip name={part.name} running={!part.done} />;
}

function MessageBubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === 'user';
  return (
    <div className={isUser ? 'flex justify-end' : 'flex justify-start'}>
      <div
        className={
          isUser
            ? 'max-w-[85%] rounded-2xl rounded-br-md bg-primary px-3.5 py-2 text-sm text-primary-foreground'
            : 'max-w-full rounded-2xl px-1 py-1 text-foreground'
        }
      >
        {message.parts.map((part, i) => (
          <MessagePart key={i} part={part} />
        ))}
      </div>
    </div>
  );
}

// ---------- Panel ----------

export function AssistantPanel() {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [status, setStatus] = useState<ChatStatus>('ready');
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const sessionRef = useRef<SessionCursor>({ sessionId: null, continuationToken: null, cursor: 0 });
  const streamAbortRef = useRef<AbortController | null>(null);
  const idRef = useRef(0);

  const busy = status === 'submitted' || status === 'streaming';

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, status]);

  useEffect(() => {
    if (open) textareaRef.current?.focus();
  }, [open]);

  function nextId(prefix: string): string {
    idRef.current += 1;
    return `${prefix}-${idRef.current}`;
  }

  /** Consume the session's NDJSON event stream for one turn. */
  async function streamTurn(assistantId: string): Promise<void> {
    const sess = sessionRef.current;
    if (!sess.sessionId) return;

    // Single source of truth for this turn's assistant parts; every change is
    // flushed to React state as a fresh immutable snapshot.
    const parts: MsgPart[] = [];
    const flush = () => {
      const snapshot = parts.map((p) => ({ ...p }));
      setMessages((prev) => {
        const idx = prev.findIndex((m) => m.id === assistantId);
        if (idx === -1) {
          return [...prev, { id: assistantId, role: 'assistant' as const, parts: snapshot }];
        }
        const next = [...prev];
        next[idx] = { ...next[idx], parts: snapshot };
        return next;
      });
    };

    const textBlock = (key: string): Extract<MsgPart, { type: 'text' }> => {
      const existing = parts.find((p) => p.type === 'text' && p.key === key);
      if (existing && existing.type === 'text') return existing;
      const block: MsgPart = { type: 'text', key, text: '' };
      parts.push(block);
      return block as Extract<MsgPart, { type: 'text' }>;
    };

    /** Returns true when the turn is settled and the stream can be closed. */
    const handleEvent = (event: EveStreamEvent): boolean => {
      const data = event.data ?? {};
      switch (event.type) {
        case 'message.appended': {
          setStatus('streaming');
          const key = `${String(data.turnId)}:${String(data.stepIndex)}`;
          textBlock(key).text = String(data.messageSoFar ?? '');
          flush();
          return false;
        }
        case 'message.completed': {
          if (typeof data.message === 'string' && data.message.length > 0) {
            const key = `${String(data.turnId)}:${String(data.stepIndex)}`;
            textBlock(key).text = data.message;
            flush();
          }
          return false;
        }
        case 'actions.requested': {
          setStatus('streaming');
          const actions = Array.isArray(data.actions) ? data.actions : [];
          for (const action of actions as Array<Record<string, unknown>>) {
            if (action.kind !== 'tool-call') continue;
            const callId = String(action.callId);
            if (parts.some((p) => p.type === 'tool' && p.callId === callId)) continue;
            parts.push({ type: 'tool', name: String(action.toolName), callId, done: false });
          }
          flush();
          return false;
        }
        case 'action.result': {
          const result = (data.result ?? {}) as Record<string, unknown>;
          const callId = String(result.callId ?? '');
          for (const p of parts) {
            if (p.type === 'tool' && p.callId === callId) p.done = true;
          }
          flush();
          return false;
        }
        case 'step.failed': {
          setError(String(data.message ?? 'The assistant hit an unexpected error.'));
          return false; // turn.failed / session.waiting follows
        }
        case 'turn.failed': {
          setError(String(data.message ?? 'The assistant hit an unexpected error.'));
          return false; // wait for session.waiting to capture the continuation
        }
        case 'session.failed': {
          setError(String(data.message ?? 'The assistant session failed.'));
          return true;
        }
        case 'session.waiting': {
          if (typeof data.continuationToken === 'string') {
            sess.continuationToken = data.continuationToken;
          }
          return true;
        }
        case 'session.completed':
          return true;
        default:
          return false;
      }
    };

    const controller = new AbortController();
    streamAbortRef.current = controller;
    try {
      const res = await fetch(
        `${ASSISTANT_URL}/eve/v1/session/${sess.sessionId}/stream?startIndex=${sess.cursor}`,
        { signal: controller.signal },
      );
      if (!res.ok || !res.body) {
        setError(`Could not attach to the assistant stream (HTTP ${res.status}).`);
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let settled = false;
      while (!settled) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let newline: number;
        while ((newline = buffer.indexOf('\n')) !== -1) {
          const line = buffer.slice(0, newline).trim();
          buffer = buffer.slice(newline + 1);
          if (!line) continue;
          let event: EveStreamEvent;
          try {
            event = JSON.parse(line) as EveStreamEvent;
          } catch {
            continue;
          }
          sess.cursor += 1;
          if (handleEvent(event)) {
            settled = true;
            break;
          }
        }
      }
      controller.abort();
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(err instanceof TypeError ? NOT_RUNNING_MESSAGE : String(err));
      }
    } finally {
      streamAbortRef.current = null;
    }
  }

  /** POST the message (create or follow-up), then stream the turn. */
  async function runTurn(messagePayload: unknown): Promise<void> {
    const sess = sessionRef.current;
    setError(null);
    setStatus('submitted');
    try {
      const isFollowUp = sess.sessionId !== null && sess.continuationToken !== null;
      const res = await fetch(
        isFollowUp
          ? `${ASSISTANT_URL}/eve/v1/session/${sess.sessionId}`
          : `${ASSISTANT_URL}/eve/v1/session`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            isFollowUp
              ? { continuationToken: sess.continuationToken, message: messagePayload }
              : { message: messagePayload },
          ),
        },
      );
      const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
      if (!res.ok) {
        const message =
          body && typeof body.error === 'string'
            ? body.error
            : `The assistant rejected the message (HTTP ${res.status}).`;
        setError(message);
        return;
      }
      if (body && typeof body.sessionId === 'string') sess.sessionId = body.sessionId;
      if (body && typeof body.continuationToken === 'string') {
        sess.continuationToken = body.continuationToken;
      }
      await streamTurn(nextId('assistant'));
    } catch (err) {
      setError(err instanceof TypeError ? NOT_RUNNING_MESSAGE : String(err));
    } finally {
      setStatus('ready');
    }
  }

  function submit(text?: string) {
    const value = (text ?? input).trim();
    if ((!value && files.length === 0) || busy) return;
    const effectiveText = value || 'Please review the attached document.';
    const pendingFiles = files;

    // Optimistic user bubble (text + attachment chips), same as before.
    const userParts: MsgPart[] = [{ type: 'text', key: 'user', text: effectiveText }];
    for (const f of pendingFiles) userParts.push({ type: 'file', label: f.name });
    setMessages((prev) => [...prev, { id: nextId('user'), role: 'user', parts: userParts }]);

    setInput('');
    setFiles([]);
    if (fileInputRef.current) fileInputRef.current.value = '';

    void (async () => {
      let payload: unknown = effectiveText;
      if (pendingFiles.length > 0) {
        // Eve sessions accept AI SDK UserContent: text + file parts as data URLs.
        payload = [
          { type: 'text', text: effectiveText },
          ...(await Promise.all(
            pendingFiles.map(async (f) => ({
              type: 'file',
              data: await fileToDataUrl(f),
              mediaType: f.type || 'application/octet-stream',
              filename: f.name,
            })),
          )),
        ];
      }
      await runTurn(payload);
    })();
  }

  function stop() {
    const sess = sessionRef.current;
    if (sess.sessionId) {
      // Cancel the server-side turn; the stream settles via turn.cancelled →
      // session.waiting, which releases the composer.
      void fetch(`${ASSISTANT_URL}/eve/v1/session/${sess.sessionId}/cancel`, {
        method: 'POST',
      }).catch(() => {
        streamAbortRef.current?.abort();
        setStatus('ready');
      });
    } else {
      streamAbortRef.current?.abort();
      setStatus('ready');
    }
  }

  return (
    <>
      {/* Floating trigger */}
      <AnimatePresence>
        {!open && (
          <motion.button
            key="assistant-trigger"
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 320, damping: 24 }}
            onClick={() => setOpen(true)}
            aria-label="Open WealthPilot Assistant"
            className="fixed bottom-20 right-4 z-50 flex h-13 w-13 items-center justify-center rounded-full bg-primary p-3.5 text-primary-foreground shadow-lg transition-transform hover:scale-105 lg:bottom-6 lg:right-6"
          >
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-20" />
            <Sparkles className="h-5 w-5" />
          </motion.button>
        )}
      </AnimatePresence>

      {/* Chat panel */}
      <AnimatePresence>
        {open && (
          <motion.div
            key="assistant-panel"
            initial={{ opacity: 0, y: 40, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 40, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 300, damping: 28 }}
            className="glass fixed inset-x-0 bottom-0 z-50 flex h-[85dvh] flex-col overflow-hidden rounded-t-2xl sm:inset-x-auto sm:bottom-6 sm:right-6 sm:h-[600px] sm:max-h-[80vh] sm:w-[400px] sm:rounded-2xl"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-primary" />
                <span className="text-sm font-semibold">WealthPilot Assistant</span>
                <Badge variant="primary">Claude</Badge>
              </div>
              <button
                onClick={() => setOpen(false)}
                aria-label="Close assistant"
                className="rounded-lg p-1.5 text-muted-ink transition-colors hover:bg-foreground/5 hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Messages */}
            <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
              {messages.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center gap-4 text-center">
                  <Sparkles className="h-8 w-8 text-primary/60" />
                  <p className="text-sm text-secondary-ink">
                    Ask about your money — I read your live WealthPilot data.
                  </p>
                  <div className="flex flex-wrap justify-center gap-2">
                    {SUGGESTIONS.map((s) => (
                      <button
                        key={s}
                        onClick={() => submit(s)}
                        className="rounded-full border border-border bg-surface/60 px-3 py-1.5 text-xs text-secondary-ink transition-colors hover:border-primary/40 hover:text-foreground"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  {messages.map((message) => (
                    <MessageBubble key={message.id} message={message} />
                  ))}
                  {status === 'submitted' && (
                    <div className="flex items-center gap-1.5 px-1 text-muted-ink">
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-current [animation-delay:0ms]" />
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-current [animation-delay:120ms]" />
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-current [animation-delay:240ms]" />
                    </div>
                  )}
                </>
              )}
              {error && (
                <div className="rounded-xl border border-status-critical/30 bg-status-critical/10 px-3 py-2 text-xs text-status-critical">
                  {error || 'Something went wrong.'}
                  <button onClick={() => setError(null)} className="ml-2 underline underline-offset-2">
                    Dismiss
                  </button>
                </div>
              )}
            </div>

            {/* Pending attachments */}
            {files.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 border-t border-border px-4 py-2">
                {files.map((f, i) => (
                  <span key={`${f.name}-${i}`} className="inline-flex items-center gap-1">
                    <AttachmentChip label={f.name} />
                    <button
                      onClick={() => setFiles((prev) => prev.filter((_, j) => j !== i))}
                      aria-label={`Remove ${f.name}`}
                      className="text-muted-ink hover:text-foreground"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            {/* Input row */}
            <div className="flex items-end gap-2 border-t border-border px-3 py-3">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,application/pdf"
                multiple
                className="hidden"
                onChange={(e) => {
                  const picked = e.target.files ? Array.from(e.target.files) : [];
                  if (picked.length > 0) setFiles((prev) => [...prev, ...picked]);
                }}
              />
              <button
                onClick={() => fileInputRef.current?.click()}
                aria-label="Attach image or PDF"
                className="mb-1 rounded-lg p-2 text-muted-ink transition-colors hover:bg-foreground/5 hover:text-foreground"
              >
                <Paperclip className="h-4 w-4" />
              </button>
              <textarea
                ref={textareaRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    submit();
                  }
                }}
                rows={1}
                placeholder="Ask about your money…"
                className="max-h-28 min-h-10 flex-1 resize-none rounded-xl border border-border bg-surface/60 px-3 py-2.5 text-sm outline-none placeholder:text-muted-ink focus:border-primary/50"
              />
              {busy ? (
                <button
                  onClick={() => stop()}
                  aria-label="Stop generating"
                  className="mb-0.5 flex h-9 w-9 items-center justify-center rounded-xl bg-foreground/10 text-foreground transition-colors hover:bg-foreground/20"
                >
                  <span className="block h-2.5 w-2.5 rounded-[2px] bg-current" />
                </button>
              ) : (
                <button
                  onClick={() => submit()}
                  disabled={!input.trim() && files.length === 0}
                  aria-label="Send message"
                  className="mb-0.5 flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
                >
                  <Send className="h-4 w-4" />
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
