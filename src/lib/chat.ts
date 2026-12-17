import { queryOptions } from "@tanstack/react-query";
import { notFound } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type ChatThread = Database["public"]["Tables"]["chat_threads"]["Row"];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const threadsQuery = (boardId: string) =>
  queryOptions({
    queryKey: ["chat-threads", boardId],
    queryFn: async (): Promise<ChatThread[]> => {
      const { data, error } = await supabase
        .from("chat_threads")
        .select("*")
        .eq("board_id", boardId)
        .order("updated_at", { ascending: false });
      if (error) throw new Error(error.message);
      return data;
    },
  });

export interface ThreadData {
  thread: ChatThread;
  messages: { id: string; role: "user" | "assistant"; content: string }[];
}

export const threadQuery = (boardId: string, threadId: string) =>
  queryOptions({
    queryKey: ["chat-thread", threadId],
    queryFn: async (): Promise<ThreadData> => {
      if (!UUID.test(threadId) || !UUID.test(boardId)) throw notFound();
      const [thread, messages] = await Promise.all([
        supabase
          .from("chat_threads")
          .select("*")
          .eq("id", threadId)
          .eq("board_id", boardId)
          .maybeSingle(),
        supabase
          .from("chat_messages")
          .select("id, role, content")
          .eq("thread_id", threadId)
          .order("created_at"),
      ]);
      const error = thread.error ?? messages.error;
      if (error) throw new Error(error.message);
      if (!thread.data) throw notFound();
      return {
        thread: thread.data,
        messages: (messages.data ?? []).map((m) => ({
          id: m.id,
          role: m.role === "assistant" ? "assistant" : "user",
          content: m.content,
        })),
      };
    },
  });
