import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import {
  createFileRoute,
  Link,
  Outlet,
  useNavigate,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { MessageCircle, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { BrandMark } from "@/components/brand-mark";
import { BoardView } from "@/components/kanban/board-view";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { boardQuery } from "@/lib/kanban";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/boards/$boardId")({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(boardQuery(params.boardId)),
  component: BoardPage,
  notFoundComponent: () => (
    <Message title="Board not found" text="This board doesn't exist or was deleted." />
  ),
  errorComponent: ({ error }: ErrorComponentProps) => {
    console.error(error);
    return <Message title="This board didn't load" text="Please refresh the page to try again." />;
  },
});

function Message({ title, text }: { title: string; text: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center rounded-3xl bg-surface p-8 text-center backdrop-blur-sm">
      <h1 className="text-2xl font-semibold">{title}</h1>
      <p className="mt-2 text-muted-foreground">{text}</p>
      <Link to="/boards" className="mt-5 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground">
        Back to my boards
      </Link>
    </div>
  );
}

function BoardPage() {
  const { boardId } = Route.useParams();
  const { data } = useSuspenseQuery(boardQuery(boardId));
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [name, setName] = useState(data.board.name);
  const [chatOpen, setChatOpen] = useState(false);

  useEffect(() => setName(data.board.name), [data.board.name]);
  // The assistant starts open on wide screens, closed on phones.
  useEffect(() => setChatOpen(window.matchMedia("(min-width: 1024px)").matches), []);

  const rename = useMutation({
    mutationFn: async (next: string) => {
      const { error } = await supabase.from("boards").update({ name: next }).eq("id", boardId);
      if (error) throw new Error(error.message);
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["boards"] }),
        queryClient.invalidateQueries({ queryKey: ["board", boardId] }),
      ]),
    onError: () => {
      setName(data.board.name);
      toast.error("The board could not be renamed. Please try again.");
    },
  });

  const remove = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("boards").delete().eq("id", boardId);
      if (error) throw new Error(error.message);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["boards"] });
      void navigate({ to: "/boards" });
    },
    onError: () => toast.error("The board could not be deleted. Please try again."),
  });

  function commitName() {
    const next = name.trim();
    if (!next) setName(data.board.name);
    else if (next !== data.board.name) rename.mutate(next);
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1 gap-3">
      <main className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
        <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-3xl bg-surface px-4 py-3 backdrop-blur-sm">
          <Input
            value={name}
            maxLength={60}
            aria-label="Board name"
            onChange={(e) => setName(e.target.value)}
            onBlur={commitName}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            className="h-11 min-w-0 rounded-full border-transparent bg-transparent px-3 text-2xl font-semibold tracking-tight shadow-none hover:border-input focus-visible:bg-card md:text-2xl"
          />
          <div className="flex shrink-0 items-center gap-2">
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="ghost" size="icon" className="rounded-full" aria-label="Delete board">
                  <Trash2 />
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent className="rounded-3xl">
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete this board?</AlertDialogTitle>
                  <AlertDialogDescription>
                    “{data.board.name}”, all its lists, tasks and chats will be removed for good.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel className="rounded-full">Keep board</AlertDialogCancel>
                  <AlertDialogAction className="rounded-full" onClick={() => remove.mutate()}>
                    Delete board
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
            <Button
              className="h-11 rounded-full px-5"
              onClick={() => setChatOpen((open) => !open)}
              aria-expanded={chatOpen}
            >
              <MessageCircle /> Assistant
            </Button>
          </div>
        </header>
        <BoardView data={data} />
      </main>

      <aside
        aria-label="Assistant"
        className={cn(
          "fixed inset-0 z-40 flex-col bg-card p-3 lg:static lg:z-auto lg:w-[380px] lg:shrink-0 lg:rounded-3xl lg:shadow-soft",
          chatOpen ? "flex" : "hidden",
        )}
      >
        <div className="flex items-center justify-between gap-2 px-1 pb-2">
          <div className="flex items-center gap-2.5">
            <BrandMark className="size-8" />
            <div>
              <p className="leading-tight font-semibold">Lime</p>
              <p className="text-xs leading-tight text-muted-foreground">Your board assistant</p>
            </div>
          </div>
          <Button variant="ghost" size="icon" className="rounded-full" onClick={() => setChatOpen(false)} aria-label="Close assistant">
            <X />
          </Button>
        </div>
        <div className="flex min-h-0 flex-1 flex-col">
          <Outlet />
        </div>
      </aside>
    </div>
  );
}
