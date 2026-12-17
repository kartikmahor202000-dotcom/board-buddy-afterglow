import { useQueryClient } from "@tanstack/react-query";
import type { ChatStatus } from "ai";
import { format } from "date-fns";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
} from "@/components/ai-elements/prompt-input";
import { Shimmer } from "@/components/ai-elements/shimmer";
import {
  Tool,
  ToolContent,
  ToolHeader,
  ToolInput,
  ToolOutput,
} from "@/components/ai-elements/tool";
import { BrandMark } from "@/components/brand-mark";
import { supabase } from "@/integrations/supabase/client";
import { TOOL_TITLES, type ChatStreamEvent } from "@/lib/chat-events";

type Part =
  | { type: "text"; text: string }
  | {
      type: "tool";
      id: string;
      name: string;
      input: unknown;
      state: "input-available" | "output-available" | "output-error";
      output?: unknown;
      errorText?: string;
    };

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  parts: Part[];
}

interface Props {
  boardId: string;
  threadId: string;
  initial: { id: string; role: "user" | "assistant"; content: string }[];
}

const suggestions = ["What's overdue?", "Summarise what's in progress", "Add a task to plan next week"];

function applyEvent(parts: Part[], event: ChatStreamEvent): Part[] {
  if (event.t === "text") {
    const last = parts.at(-1);
    if (last?.type === "text") return [...parts.slice(0, -1), { type: "text", text: last.text + event.d }];
    return [...parts, { type: "text", text: event.d }];
  }
  if (event.t === "tool") {
    const base = { type: "tool" as const, id: event.id, name: event.name, input: event.input };
    const next: Part =
      event.state === "running"
        ? { ...base, state: "input-available" }
        : event.state === "done"
          ? { ...base, state: "output-available", output: event.output }
          : { ...base, state: "output-error", errorText: event.error };
    const index = parts.findIndex((p) => p.type === "tool" && p.id === event.id);
    return index < 0 ? [...parts, next] : parts.map((p, i) => (i === index ? next : p));
  }
  return parts;
}

export function ChatThreadView({ boardId, threadId, initial }: Props) {
  const queryClient = useQueryClient();
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    initial.map((m) => ({ id: m.id, role: m.role, parts: [{ type: "text", text: m.content }] })),
  );
  const [status, setStatus] = useState<ChatStatus>("ready");
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const composerRef = useRef<HTMLDivElement>(null);

  const focusComposer = useCallback(() => {
    composerRef.current?.querySelector("textarea")?.focus();
  }, []);

  // Keep the textarea focused: on open and whenever an answer finishes.
  useEffect(() => {
    if (status === "ready" || status === "error") focusComposer();
  }, [status, focusComposer]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const send = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || status === "submitted" || status === "streaming") return;
      const assistantId = crypto.randomUUID();
      setError(null);
      setStatus("submitted");
      setMessages((prev) => [
        ...prev,
        { id: crypto.randomUUID(), role: "user", parts: [{ type: "text", text: trimmed }] },
        { id: assistantId, role: "assistant", parts: [] },
      ]);

      const controller = new AbortController();
      abortRef.current = controller;
      let failed = false;
      try {
        const { data } = await supabase.auth.getSession();
        const token = data.session?.access_token;
        if (!token) throw new Error("signed-out");
        const response = await fetch("/api/chat", {
          method: "POST",
          signal: controller.signal,
          headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
          body: JSON.stringify({
            boardId,
            threadId,
            message: trimmed,
            today: format(new Date(), "yyyy-MM-dd"),
          }),
        });
        if (!response.ok || !response.body) throw new Error(`status ${response.status}`);

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            if (!line) continue;
            const event = JSON.parse(line) as ChatStreamEvent;
            if (event.t === "error") {
              failed = true;
              setError(event.message);
            } else if (event.t !== "done") {
              setStatus("streaming");
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantId ? { ...m, parts: applyEvent(m.parts, event) } : m)),
              );
              // Show board changes as soon as the assistant makes them.
              if (event.t === "tool" && event.state === "done")
                void queryClient.invalidateQueries({ queryKey: ["board", boardId] });
            }
          }
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          failed = true;
          console.error(cause);
          setError("The assistant could not be reached. Please try again.");
        }
      } finally {
        abortRef.current = null;
        setMessages((prev) => prev.filter((m) => m.id !== assistantId || m.parts.length > 0));
        setStatus(failed ? "error" : "ready");
        void queryClient.invalidateQueries({ queryKey: ["board", boardId] });
        void queryClient.invalidateQueries({ queryKey: ["chat-threads", boardId] });
        void queryClient.invalidateQueries({ queryKey: ["chat-thread", threadId] });
      }
    },
    [boardId, threadId, status, queryClient],
  );

  const waiting = status === "submitted";

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <Conversation className="min-h-0">
        <ConversationContent className="gap-5 px-1 py-3">
          {messages.length === 0 ? (
            <ConversationEmptyState>
              <BrandMark className="size-12" />
              <div className="space-y-1">
                <h3 className="font-semibold">Ask Lime about this board</h3>
                <p className="text-sm text-muted-foreground">
                  I can answer questions and add, move or edit tasks for you.
                </p>
              </div>
              <div className="mt-2 grid gap-1.5">
                {suggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => void send(s)}
                    className="cursor-pointer rounded-full bg-secondary px-4 py-2 text-sm font-medium text-secondary-foreground transition-colors hover:bg-lime hover:text-lime-foreground"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </ConversationEmptyState>
          ) : (
            messages.map((message) => (
              <Message key={message.id} from={message.role}>
                <MessageContent className="group-[.is-user]:rounded-2xl group-[.is-user]:bg-primary group-[.is-user]:text-primary-foreground">
                  {message.parts.length === 0 && waiting && <Shimmer>Thinking…</Shimmer>}
                  {message.parts.map((part, index) =>
                    part.type === "text" ? (
                      message.role === "user" ? (
                        <p key={index} className="whitespace-pre-wrap">
                          {part.text}
                        </p>
                      ) : (
                        <MessageResponse key={index}>{part.text}</MessageResponse>
                      )
                    ) : (
                      <Tool key={part.id} defaultOpen={false} className="mb-0 rounded-2xl">
                        <ToolHeader
                          type={`tool-${part.name}`}
                          state={part.state}
                          title={TOOL_TITLES[part.name] ?? part.name}
                        />
                        <ToolContent>
                          <ToolInput input={part.input} />
                          <ToolOutput output={part.output} errorText={part.errorText} />
                        </ToolContent>
                      </Tool>
                    ),
                  )}
                </MessageContent>
              </Message>
            ))
          )}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>

      {error && (
        <p role="alert" className="rounded-2xl bg-destructive/10 px-4 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      <div ref={composerRef}>
        <PromptInput onSubmit={(message) => void send(message.text)}>
          <PromptInputTextarea autoFocus placeholder="Ask about this board or tell me what to change" />
          <PromptInputFooter className="justify-end">
            <PromptInputSubmit
              status={status}
              onStop={() => abortRef.current?.abort()}
              className="rounded-full"
            />
          </PromptInputFooter>
        </PromptInput>
      </div>
    </div>
  );
}
