import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { formatDistanceToNow } from "date-fns";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { threadsQuery } from "@/lib/chat";

export const Route = createFileRoute("/_authenticated/boards/$boardId/")({
  component: ChatList,
});

function ChatList() {
  const { boardId } = Route.useParams();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { data: threads, isPending } = useQuery(threadsQuery(boardId));

  const create = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase
        .from("chat_threads")
        .insert({ board_id: boardId })
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      return data.id;
    },
    onSuccess: async (threadId) => {
      await queryClient.invalidateQueries({ queryKey: ["chat-threads", boardId] });
      void navigate({ to: "/boards/$boardId/chat/$threadId", params: { boardId, threadId } });
    },
    onError: () => toast.error("A new chat could not be started. Please try again."),
  });

  const remove = useMutation({
    mutationFn: async (threadId: string) => {
      const { error } = await supabase.from("chat_threads").delete().eq("id", threadId);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["chat-threads", boardId] }),
    onError: () => toast.error("The chat could not be deleted. Please try again."),
  });

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <Button className="h-11 rounded-full" onClick={() => create.mutate()} disabled={create.isPending}>
        <Plus /> New chat
      </Button>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {isPending ? (
          <p className="p-4 text-center text-sm text-muted-foreground">Loading chats…</p>
        ) : !threads?.length ? (
          <p className="p-6 text-center text-sm text-muted-foreground">
            No chats yet. Start one and ask things like “What's overdue?” or “Add a task to call the
            bank tomorrow”.
          </p>
        ) : (
          <ul className="grid gap-1.5">
            {threads.map((thread) => (
              <li key={thread.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1 rounded-2xl bg-secondary">
                <Link
                  to="/boards/$boardId/chat/$threadId"
                  params={{ boardId, threadId: thread.id }}
                  className="min-w-0 rounded-2xl px-4 py-3"
                >
                  <span className="block truncate text-sm font-semibold">{thread.title}</span>
                  <span className="block text-xs text-muted-foreground">
                    {formatDistanceToNow(new Date(thread.updated_at), { addSuffix: true })}
                  </span>
                </Link>
                <Button
                  variant="ghost"
                  size="icon"
                  className="mr-1.5 rounded-full text-muted-foreground"
                  onClick={() => remove.mutate(thread.id)}
                  aria-label={`Delete chat ${thread.title}`}
                >
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
