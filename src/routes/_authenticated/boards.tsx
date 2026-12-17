import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, Outlet, useNavigate } from "@tanstack/react-router";
import { LogOut, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { BrandMark } from "@/components/brand-mark";
import { initials, ProfileDialog } from "@/components/profile-dialog";
import { ThemeToggle } from "@/components/theme-toggle";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { boardsQuery, createBoard } from "@/lib/kanban";
import { profileQuery } from "@/lib/profile";

export const Route = createFileRoute("/_authenticated/boards")({
  head: () => ({
    meta: [{ title: "My boards — Limeboard" }, { name: "robots", content: "noindex" }],
  }),
  component: BoardsLayout,
});

function BoardsLayout() {
  const { user } = Route.useRouteContext();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { data: boards } = useQuery(boardsQuery);
  const { data: profile } = useQuery(profileQuery(user.id));
  const [newName, setNewName] = useState("");
  const [adding, setAdding] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const addBoard = useMutation({
    mutationFn: (name: string) => createBoard(name),
    onSuccess: async (board) => {
      setNewName("");
      setAdding(false);
      await queryClient.invalidateQueries({ queryKey: ["boards"] });
      void navigate({ to: "/boards/$boardId", params: { boardId: board.id } });
    },
    onError: () => toast.error("The board could not be created. Please try again."),
  });

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    void navigate({ to: "/auth", replace: true });
  }

  const email = user.email ?? "";
  const displayName = profile?.displayName || email;

  return (
    <div className="app-backdrop flex h-dvh flex-col gap-3 p-3 md:flex-row">
      <aside className="flex shrink-0 flex-col gap-3 rounded-3xl bg-card p-3 shadow-soft md:w-64 md:p-4">
        <div className="flex items-center justify-between gap-2">
          <Link to="/boards" className="flex items-center gap-2.5">
            <BrandMark className="size-9" />
            <span className="text-lg font-semibold tracking-tight">Limeboard</span>
          </Link>
          <ThemeToggle className="rounded-full" />
        </div>

        <nav
          aria-label="Boards"
          className="flex gap-1.5 overflow-x-auto md:mt-3 md:flex-1 md:flex-col md:overflow-x-visible md:overflow-y-auto"
        >
          <p className="hidden px-3 pb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase md:block">
            Boards
          </p>
          {boards?.map((board) => (
            <Link
              key={board.id}
              to="/boards/$boardId"
              params={{ boardId: board.id }}
              className="shrink-0 truncate rounded-full px-4 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              activeProps={{ className: "bg-lime !text-lime-foreground hover:bg-lime" }}
            >
              {board.name}
            </Link>
          ))}
          {adding ? (
            <form
              className="flex shrink-0 gap-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                const name = newName.trim();
                if (name) addBoard.mutate(name);
              }}
            >
              <Input
                autoFocus
                value={newName}
                maxLength={60}
                onChange={(e) => setNewName(e.target.value)}
                onBlur={() => !newName.trim() && setAdding(false)}
                placeholder="Board name"
                aria-label="Board name"
                className="h-10 min-w-36 rounded-full"
              />
              <Button type="submit" size="icon" className="size-10 shrink-0 rounded-full" disabled={addBoard.isPending} aria-label="Create board">
                <Plus />
              </Button>
            </form>
          ) : (
            <Button
              type="button"
              variant="ghost"
              className="h-10 shrink-0 justify-start rounded-full px-4 text-muted-foreground"
              onClick={() => setAdding(true)}
            >
              <Plus /> New board
            </Button>
          )}
        </nav>

        <div className="hidden items-center gap-2 rounded-full bg-secondary p-1.5 md:flex">
          <button
            type="button"
            onClick={() => setProfileOpen(true)}
            className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-full text-left"
            aria-label="Edit profile"
          >
            <Avatar className="size-9">
              <AvatarImage src={profile?.avatarUrl ?? undefined} alt="" />
              <AvatarFallback className="bg-lime text-xs font-semibold text-lime-foreground">
                {initials(displayName)}
              </AvatarFallback>
            </Avatar>
            <span className="truncate text-sm font-medium">{displayName}</span>
          </button>
          <Button type="button" variant="ghost" size="icon" className="shrink-0 rounded-full" onClick={() => void signOut()} aria-label="Sign out">
            <LogOut />
          </Button>
        </div>
        <div className="flex items-center justify-end gap-2 md:hidden">
          <Button type="button" variant="ghost" size="sm" className="rounded-full" onClick={() => setProfileOpen(true)}>
            Profile
          </Button>
          <Button type="button" variant="ghost" size="sm" className="rounded-full" onClick={() => void signOut()}>
            <LogOut /> Sign out
          </Button>
        </div>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1">
        <Outlet />
      </div>

      <ProfileDialog userId={user.id} email={email} open={profileOpen} onOpenChange={setProfileOpen} />
    </div>
  );
}
