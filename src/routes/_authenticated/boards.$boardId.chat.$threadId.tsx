import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, type ErrorComponentProps } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { ChatThreadView } from "@/components/chat-thread";
import { threadQuery } from "@/lib/chat";

export const Route = createFileRoute("/_authenticated/boards/$boardId/chat/$threadId")({
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(threadQuery(params.boardId, params.threadId)),
  component: ThreadPage,
  notFoundComponent: () => <Missing text="This chat doesn't exist or was deleted." />,
  errorComponent: ({ error }: ErrorComponentProps) => {
    console.error(error);
    return <Missing text="This chat didn't load. Please try again." />;
  },
});

function BackLink({ boardId }: { boardId: string }) {
  return (
    <Link
      to="/boards/$boardId"
      params={{ boardId }}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-secondary px-3 py-1.5 text-xs font-semibold text-secondary-foreground"
    >
      <ArrowLeft className="size-3.5" /> All chats
    </Link>
  );
}

function Missing({ text }: { text: string }) {
  const { boardId } = Route.useParams();
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
      <p className="text-sm text-muted-foreground">{text}</p>
      <BackLink boardId={boardId} />
    </div>
  );
}

function ThreadPage() {
  const { boardId, threadId } = Route.useParams();
  const { data } = useSuspenseQuery(threadQuery(boardId, threadId));
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 px-1 pb-2">
        <BackLink boardId={boardId} />
        <h2 className="truncate text-sm font-semibold">{data.thread.title}</h2>
      </div>
      <ChatThreadView key={threadId} boardId={boardId} threadId={threadId} initial={data.messages} />
    </div>
  );
}
