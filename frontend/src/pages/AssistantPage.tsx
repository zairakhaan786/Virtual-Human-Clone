import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Bot,
  ChevronDown,
  Link2,
  Plus,
  SendHorizonal,
  Sparkles,
  WifiOff,
  Zap,
} from "lucide-react";
import toast from "react-hot-toast";
import { api, errMessage, tokenStore } from "../api/client";
import { PageHeader, GlowCard } from "../components/layout/AppLayout";

// ------------------------------------------------------------------ types

interface Source {
  kind: string;
  excerpt: string;
}

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  sources?: Source[];
  offline?: boolean;
  failed?: boolean;
}

interface Conversation {
  id: string;
  title: string;
  updated_at: string;
}

interface StreamDoneEvent {
  done: true;
  conversation_id: string;
  sources: Source[];
  latency_ms?: number;
  ai_enabled?: boolean;
}

const API_ROOT = `${import.meta.env.VITE_API_URL ?? "/api/v1"}/assistant`;

function authHeaders(): HeadersInit {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (tokenStore.access) headers.Authorization = `Bearer ${tokenStore.access}`;
  return headers;
}

/** Parse an SSE stream of `data: {json}` lines into typed events. */
async function* sseEvents(res: Response): AsyncGenerator<Record<string, unknown>> {
  const reader = res.body?.getReader();
  if (!reader) return;
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let idx: number;
      while ((idx = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, idx).trim();
        buffer = buffer.slice(idx + 1);
        if (line.startsWith("data:")) {
          const payload = line.slice(5).trim();
          if (payload) {
            try {
              yield JSON.parse(payload) as Record<string, unknown>;
            } catch {
              /* skip malformed line */
            }
          }
        }
      }
    }
    const rest = buffer.trim();
    if (rest.startsWith("data:")) {
      try {
        yield JSON.parse(rest.slice(5).trim()) as Record<string, unknown>;
      } catch {
        /* ignore */
      }
    }
  } finally {
    reader.releaseLock();
  }
}

// ------------------------------------------------------------------ page

export default function AssistantPage() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [prompts, setPrompts] = useState<string[]>([]);
  const bottomRef = useRef<HTMLDivElement>(null);

  const loadConversations = useCallback(() => {
    api
      .get<Conversation[]>("/assistant/conversations")
      .then((res) => setConversations(res.data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadConversations();
    api
      .get<{ prompts: string[] }>("/assistant/prompts")
      .then((res) => setPrompts(res.data.prompts ?? []))
      .catch(() => {});
  }, [loadConversations]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  const openConversation = useCallback(async (id: string) => {
    if (streamingRef.current) return;
    setActiveId(id);
    try {
      const res = await api.get<
        { role: string; content: string; sources?: Source[] | null }[]
      >(`/assistant/conversations/${id}/messages`);
      setMessages(
        res.data.map((m) => ({
          role: m.role === "user" ? "user" : "assistant",
          content: m.content,
          sources: m.sources ?? undefined,
        }))
      );
    } catch (err) {
      toast.error(errMessage(err, "Could not load conversation"));
    }
  }, []);

  const streamingRef = useRef(streaming);
  streamingRef.current = streaming;

  const newChat = () => {
    if (streamingRef.current) return;
    setActiveId(null);
    setMessages([]);
  };

  const send = useCallback(
    async (raw: string) => {
      const text = raw.trim();
      if (!text || streamingRef.current) return;
      setInput("");
      setStreaming(true);

      setMessages((m) => [
        ...m,
        { role: "user", content: text },
        { role: "assistant", content: "" },
      ]);

      try {
        const res = await fetch(`${API_ROOT}/chat`, {
          method: "POST",
          headers: authHeaders(),
          body: JSON.stringify({
            message: text,
            conversation_id: activeId ?? undefined,
          }),
        });
        if (!res.ok || !res.body) {
          throw new Error(`Request failed (${res.status})`);
        }

        let finalId = activeId;

        for await (const evt of sseEvents(res)) {
          if (typeof evt.delta === "string") {
            setMessages((m) => {
              const next = [...m];
              const last = next[next.length - 1];
              if (last?.role === "assistant") {
                next[next.length - 1] = { ...last, content: last.content + evt.delta };
              }
              return next;
            });
          }
          if (evt.done === true) {
            const doneEvt = evt as unknown as StreamDoneEvent;
            finalId = doneEvt.conversation_id || finalId;
            setMessages((m) => {
              const next = [...m];
              const last = next[next.length - 1];
              if (last?.role === "assistant") {
                next[next.length - 1] = {
                  ...last,
                  content:
                    last.content ||
                    (doneEvt.ai_enabled === false ? "" : "…"),
                  sources: doneEvt.sources ?? undefined,
                  offline: doneEvt.ai_enabled === false,
                  failed: false,
                };
              }
              return next;
            });
            if (doneEvt.ai_enabled === false) {
              setMessages((m) => {
                const next = [...m];
                const last = next[next.length - 1];
                if (last?.role === "assistant" && !last.content) {
                  next[next.length - 1] = {
                    ...last,
                    content:
                      "The AI engine is currently offline. Your message was saved and I'll be able to reason about it once intelligence is restored.",
                    offline: true,
                  };
                }
                return next;
              });
            }
          }
        }

        if (finalId !== activeId) {
          setActiveId(finalId);
          loadConversations();
        }
      } catch (err) {
        toast.error(errMessage(err, (err as Error)?.message ?? "Chat request failed"));
        setMessages((m) => {
          const next = [...m];
          const last = next[next.length - 1];
          if (last?.role === "assistant" && !last.content) {
            next[next.length - 1] = {
              ...last,
              content: "Connection interrupted — please try again.",
              failed: true,
            };
          }
          return next;
        });
      } finally {
        setStreaming(false);
      }
    },
    [activeId, loadConversations]
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title="Assistant"
        subtitle="Your clone's reasoning layer — grounded in your data"
        icon={<Sparkles size={22} />}
      />

      <div className="grid lg:grid-cols-[250px_1fr] gap-4 items-start">
        {/* Conversations */}
        <GlowCard className="!p-3 hidden lg:block sticky top-4">
          <button className="btn-primary w-full !py-2 mb-3 !text-xs" onClick={newChat} disabled={streaming}>
            <Plus size={14} /> New chat
          </button>
          <div className="max-h-[60vh] overflow-y-auto space-y-1 pr-0.5">
            {conversations.length === 0 && (
              <p className="text-xs text-slate-500 px-2 py-3">No conversations yet</p>
            )}
            {conversations.map((c) => (
              <button
                key={c.id}
                onClick={() => void openConversation(c.id)}
                disabled={streaming}
                className={`w-full text-left px-3 py-2 rounded-xl text-sm transition-colors truncate ${
                  activeId === c.id
                    ? "bg-neon-violet/15 border border-neon-violet/40 text-white"
                    : "border border-transparent text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
                }`}
              >
                <span className="truncate block">{c.title}</span>
                <span className="text-[10px] text-slate-500">
                  {new Date(c.updated_at).toLocaleDateString()}
                </span>
              </button>
            ))}
          </div>
        </GlowCard>

        {/* Chat column */}
        <div className="flex flex-col rounded-2xl glass overflow-hidden h-[calc(100vh-13rem)] min-h-[420px]">
          {/* mobile conversation picker */}
          <div className="lg:hidden flex gap-2 px-3 pt-3">
            <select
              className="input-field !py-1.5 !text-xs"
              value={activeId ?? ""}
              onChange={(e) => e.target.value ? void openConversation(e.target.value) : newChat()}
              disabled={streaming}
            >
              <option value="">+ New chat</option>
              {conversations.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </div>

          {/* messages */}
          <div className="flex-1 overflow-y-auto px-3 md:px-5 py-4 space-y-4">
            {messages.length === 0 && (
              <EmptyState prompts={prompts} onPick={(p) => void send(p)} />
            )}
            <AnimatePresence initial={false}>
              {messages.map((msg, i) => (
                <MessageBubble key={i} msg={msg} />
              ))}
            </AnimatePresence>
            {streaming && (
              <motion.div
                animate={{ opacity: [0.4, 1, 0.4] }}
                transition={{ duration: 1.2, repeat: Infinity }}
                className="flex items-center gap-2 text-xs text-neon-cyan font-mono pl-11"
              >
                <Zap size={11} /> thinking…
              </motion.div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* composer */}
          <div className="border-t border-edge/60 p-3 flex items-end gap-2 bg-black/20">
            <textarea
              rows={1}
              className="input-field resize-none max-h-32 flex-1"
              placeholder={streaming ? "Waiting for response…" : "Ask your clone anything…"}
              value={input}
              disabled={streaming}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send(input);
                }
              }}
            />
            <motion.button
              whileTap={{ scale: 0.92 }}
              className="btn-primary !px-3.5"
              disabled={streaming || input.trim() === ""}
              onClick={() => void send(input)}
              aria-label="Send message"
            >
              <SendHorizonal size={16} />
            </motion.button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ empty state

function EmptyState({ prompts, onPick }: { prompts: string[]; onPick: (p: string) => void }) {
  return (
    <div className="h-full min-h-[280px] flex flex-col items-center justify-center text-center px-6 py-10">
      <motion.div
        animate={{ y: [0, -8, 0] }}
        transition={{ duration: 5, repeat: Infinity, ease: "easeInOut" }}
        className="w-16 h-16 rounded-2xl bg-gradient-to-br from-neon-violet/30 to-neon-cyan/20 border border-neon-violet/40 grid place-items-center shadow-glow"
      >
        <Bot size={28} className="text-neon-cyan" />
      </motion.div>
      <h2 className="font-display text-xl font-bold mt-5 tracking-tight">
        Ask your <span className="neon-text">digital twin</span>
      </h2>
      <p className="text-sm text-slate-500 mt-1.5 max-w-sm">
        Grounded in your profile, scans and health records
      </p>
      {prompts.length > 0 && (
        <div className="mt-6 flex flex-wrap justify-center gap-2 max-w-lg">
          {prompts.slice(0, 6).map((p) => (
            <motion.button
              key={p}
              whileHover={{ scale: 1.04, y: -2 }}
              whileTap={{ scale: 0.97 }}
              className="chip cursor-pointer hover:!border-neon-cyan/50 hover:text-neon-cyan !py-1.5 text-left"
              onClick={() => onPick(p)}
            >
              <ChevronDown size={12} className="-rotate-90 shrink-0 text-neon-violet" />
              {p}
            </motion.button>
          ))}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ bubbles

function MessageBubble({ msg }: { msg: ChatMessage }) {
  const isUser = msg.role === "user";
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 260, damping: 24 }}
      className={`flex ${isUser ? "justify-end" : "justify-start"}`}
    >
      {!isUser && (
        <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-neon-violet to-fuchsia-600 grid place-items-center shrink-0 mr-2.5 mt-1 shadow-glow">
          <Bot size={15} className="text-white" />
        </div>
      )}
      <div className={`max-w-[82%] md:max-w-[70%] ${isUser ? "items-end" : ""}`}>
        <div
          className={`px-4 py-2.5 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap break-words ${
            isUser
              ? "bg-gradient-to-br from-neon-violet to-fuchsia-600 text-white rounded-br-md shadow-glow"
              : msg.failed
              ? "glass !border-red-400/40 text-red-300"
              : "glass text-slate-200 rounded-bl-md"
          }`}
        >
          {isUser && <span className="sr-only">You: </span>}
          {msg.content}
          {msg.offline && (
            <span className="inline-flex items-center gap-1 ml-2 align-middle chip !px-2 !py-0.5 !text-[10px] !border-neon-amber/50 !text-neon-amber">
              <WifiOff size={9} /> offline mode
            </span>
          )}
        </div>
        {!isUser && msg.sources && msg.sources.length > 0 && (
          <SourceChips sources={msg.sources} />
        )}
      </div>
    </motion.div>
  );
}

function SourceChips({ sources }: { sources: Source[] }) {
  const [open, setOpen] = useState(false);
  if (sources.length === 0) return null;
  return (
    <div className="mt-1.5 ml-1">
      <button
        onClick={() => setOpen(!open)}
        className="chip !px-2.5 !py-0.5 !text-[10px] cursor-pointer hover:!border-neon-cyan/50 hover:text-neon-cyan"
      >
        <Link2 size={9} /> {sources.length} source{sources.length > 1 ? "s" : ""}
        <ChevronDown size={9} className={`transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden mt-1.5 space-y-1"
          >
            {sources.map((s, i) => (
              <div key={i} className="rounded-xl border border-edge bg-black/25 px-3 py-2">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-neon-violet">
                  {s.kind}
                </p>
                <p className="text-xs text-slate-400 mt-0.5 line-clamp-3 italic">“{s.excerpt}”</p>
              </div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
