import { queryOptions } from "@tanstack/react-query";
import { notFound } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

type Tables = Database["public"]["Tables"];
export type Board = Tables["boards"]["Row"];
export type List = Tables["lists"]["Row"];
export type Task = Tables["tasks"]["Row"];

export type ListKind = "todo" | "in_progress" | "done" | "other";
export type Priority = "low" | "medium" | "high";

export const LIST_KINDS: { value: ListKind; label: string }[] = [
  { value: "todo", label: "To-do" },
  { value: "in_progress", label: "In progress" },
  { value: "done", label: "Done" },
  { value: "other", label: "Other" },
];

export const PRIORITIES: { value: Priority; label: string }[] = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const boardsQuery = queryOptions({
  queryKey: ["boards"],
  queryFn: async (): Promise<Board[]> => {
    const { data, error } = await supabase.from("boards").select("*").order("created_at");
    if (error) throw new Error(error.message);
    return data;
  },
});

export interface BoardData {
  board: Board;
  lists: List[];
  tasks: Task[];
}

export const boardQuery = (boardId: string) =>
  queryOptions({
    queryKey: ["board", boardId],
    queryFn: async (): Promise<BoardData> => {
      if (!UUID.test(boardId)) throw notFound();
      const [board, lists, tasks] = await Promise.all([
        supabase.from("boards").select("*").eq("id", boardId).maybeSingle(),
        supabase.from("lists").select("*").eq("board_id", boardId).order("position"),
        supabase.from("tasks").select("*").eq("board_id", boardId).order("position"),
      ]);
      const error = board.error ?? lists.error ?? tasks.error;
      if (error) throw new Error(error.message);
      if (!board.data) throw notFound();
      return { board: board.data, lists: lists.data ?? [], tasks: tasks.data ?? [] };
    },
  });

/** Creates a board with the three starter lists and returns it. */
export async function createBoard(name: string): Promise<Board> {
  const { data: board, error } = await supabase.from("boards").insert({ name }).select().single();
  if (error) throw new Error(error.message);
  const { error: listError } = await supabase.from("lists").insert([
    { board_id: board.id, name: "To-do", kind: "todo", position: 1000 },
    { board_id: board.id, name: "In progress", kind: "in_progress", position: 2000 },
    { board_id: board.id, name: "Done", kind: "done", position: 3000 },
  ]);
  if (listError) throw new Error(listError.message);
  return board;
}
