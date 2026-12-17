import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Navigate, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { BrandMark } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";
import { boardsQuery, createBoard } from "@/lib/kanban";

export const Route = createFileRoute("/_authenticated/boards/")({
  component: BoardsHome,
});

function BoardsHome() {
  const { data: boards, isPending, isError } = useQuery(boardsQuery);
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const addBoard = useMutation({
    mutationFn: () => createBoard("My first board"),
    onSuccess: async (board) => {
      await queryClient.invalidateQueries({ queryKey: ["boards"] });
      void navigate({ to: "/boards/$boardId", params: { boardId: board.id } });
    },
    onError: () => toast.error("The board could not be created. Please try again."),
  });

  const first = boards?.[0];
  if (first) return <Navigate to="/boards/$boardId" params={{ boardId: first.id }} replace />;

  return (
    <div className="flex flex-1 items-center justify-center rounded-3xl bg-surface p-8 text-center backdrop-blur-sm">
      {isPending ? (
        <p className="text-muted-foreground">Loading your boards…</p>
      ) : isError ? (
        <p className="text-muted-foreground">Your boards could not be loaded. Please refresh the page.</p>
      ) : (
        <div className="max-w-sm">
          <BrandMark className="mx-auto size-14" />
          <h1 className="mt-5 text-3xl font-semibold tracking-tight">Start your first board</h1>
          <p className="mt-2 text-muted-foreground">
            It comes with To-do, In progress and Done lists. Add as many more as you like.
          </p>
          <Button className="mt-6 h-11 rounded-full px-6" onClick={() => addBoard.mutate()} disabled={addBoard.isPending}>
            Create a board
          </Button>
        </div>
      )}
    </div>
  );
}
