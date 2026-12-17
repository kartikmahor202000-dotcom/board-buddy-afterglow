import { useMutation, useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { CalendarDays, MoreHorizontal, Plus } from "lucide-react";
import { useState, type DragEvent } from "react";
import { toast } from "sonner";
import { TaskDialog, type TaskChanges } from "@/components/kanban/task-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import {
  LIST_KINDS,
  type BoardData,
  type List,
  type ListKind,
  type Task,
} from "@/lib/kanban";
import { positionAtIndex } from "@/lib/positions";
import { cn } from "@/lib/utils";

const kindDot: Record<string, string> = {
  todo: "bg-peach",
  in_progress: "bg-lime",
  done: "bg-primary",
  other: "bg-muted-foreground",
};

const priorityChip: Record<string, string> = {
  low: "bg-lime text-lime-foreground",
  medium: "bg-peach text-peach-foreground",
  high: "bg-rose text-rose-foreground",
};

const priorityLabel: Record<string, string> = { low: "Low", medium: "Medium", high: "High" };

function fail(message: string) {
  return () => {
    toast.error(message);
  };
}

async function run(query: PromiseLike<{ error: { message: string } | null }>) {
  const { error } = await query;
  if (error) throw new Error(error.message);
}

export function BoardView({ data }: { data: BoardData }) {
  const { board, lists, tasks } = data;
  const queryClient = useQueryClient();
  const key = ["board", board.id];
  const refresh = () => queryClient.invalidateQueries({ queryKey: key });

  const [editing, setEditing] = useState<Task | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [overListId, setOverListId] = useState<string | null>(null);
  const [newListName, setNewListName] = useState("");
  const [renamingListId, setRenamingListId] = useState<string | null>(null);
  const today = format(new Date(), "yyyy-MM-dd");

  const tasksOf = (listId: string) => tasks.filter((t) => t.list_id === listId);

  const addTask = useMutation({
    mutationFn: ({ listId, title }: { listId: string; title: string }) => {
      const last = tasksOf(listId).at(-1)?.position;
      return run(
        supabase.from("tasks").insert({
          board_id: board.id,
          list_id: listId,
          title,
          position: positionAtIndex(last === undefined ? [] : [last], 1),
        }),
      );
    },
    onSuccess: refresh,
    onError: fail("The task could not be added. Please try again."),
  });

  const saveTask = useMutation({
    mutationFn: ({ task, changes }: { task: Task; changes: TaskChanges }) => {
      const moved = changes.list_id !== task.list_id;
      const last = tasksOf(changes.list_id).at(-1)?.position;
      return run(
        supabase
          .from("tasks")
          .update({
            ...changes,
            ...(moved ? { position: positionAtIndex(last === undefined ? [] : [last], 1) } : {}),
          })
          .eq("id", task.id),
      );
    },
    onSuccess: async () => {
      setEditing(null);
      await refresh();
    },
    onError: fail("Your changes could not be saved. Please try again."),
  });

  const deleteTask = useMutation({
    mutationFn: (task: Task) => run(supabase.from("tasks").delete().eq("id", task.id)),
    onSuccess: async () => {
      setEditing(null);
      await refresh();
    },
    onError: fail("The task could not be deleted. Please try again."),
  });

  const moveTask = useMutation({
    mutationFn: ({ taskId, listId, position }: { taskId: string; listId: string; position: number }) =>
      run(supabase.from("tasks").update({ list_id: listId, position }).eq("id", taskId)),
    onMutate: async ({ taskId, listId, position }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<BoardData>(key);
      if (previous) {
        queryClient.setQueryData<BoardData>(key, {
          ...previous,
          tasks: previous.tasks
            .map((t) => (t.id === taskId ? { ...t, list_id: listId, position } : t))
            .sort((a, b) => a.position - b.position),
        });
      }
      return { previous };
    },
    onError: (_error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
      toast.error("The task could not be moved. Please try again.");
    },
    onSettled: refresh,
  });

  const addList = useMutation({
    mutationFn: (name: string) =>
      run(
        supabase.from("lists").insert({
          board_id: board.id,
          name,
          kind: "todo",
          position: positionAtIndex(lists.map((l) => l.position), lists.length),
        }),
      ),
    onSuccess: async () => {
      setNewListName("");
      await refresh();
    },
    onError: fail("The list could not be added. Please try again."),
  });

  const updateList = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: { name?: string; kind?: ListKind } }) =>
      run(supabase.from("lists").update(patch).eq("id", id)),
    onSuccess: refresh,
    onError: fail("The list could not be changed. Please try again."),
  });

  const deleteList = useMutation({
    mutationFn: (id: string) => run(supabase.from("lists").delete().eq("id", id)),
    onSuccess: refresh,
    onError: fail("The list could not be deleted. Please try again."),
  });

  function drop(event: DragEvent, listId: string, beforeTaskId: string | null) {
    event.preventDefault();
    event.stopPropagation();
    const taskId = draggingId ?? event.dataTransfer.getData("text/plain");
    setDraggingId(null);
    setOverListId(null);
    if (!taskId || taskId === beforeTaskId) return;
    const others = tasksOf(listId).filter((t) => t.id !== taskId);
    const index = beforeTaskId ? others.findIndex((t) => t.id === beforeTaskId) : others.length;
    const position = positionAtIndex(
      others.map((t) => t.position),
      index < 0 ? others.length : index,
    );
    moveTask.mutate({ taskId, listId, position });
  }

  return (
    <>
      <div className="flex min-h-0 flex-1 items-start gap-3 overflow-x-auto pb-2">
        {lists.map((list) => (
          <ListColumn
            key={list.id}
            list={list}
            tasks={tasksOf(list.id)}
            today={today}
            highlighted={overListId === list.id}
            draggingId={draggingId}
            renaming={renamingListId === list.id}
            onStartRename={() => setRenamingListId(list.id)}
            onRename={(name) => {
              setRenamingListId(null);
              if (name && name !== list.name) updateList.mutate({ id: list.id, patch: { name } });
            }}
            onKind={(kind) => updateList.mutate({ id: list.id, patch: { kind } })}
            onDelete={() => {
              const count = tasksOf(list.id).length;
              if (
                count === 0 ||
                window.confirm(`Delete "${list.name}" and its ${count} task${count === 1 ? "" : "s"}?`)
              )
                deleteList.mutate(list.id);
            }}
            onAddTask={(title) => addTask.mutate({ listId: list.id, title })}
            onOpenTask={setEditing}
            onDragStart={setDraggingId}
            onDragEnd={() => {
              setDraggingId(null);
              setOverListId(null);
            }}
            onDragOver={() => setOverListId(list.id)}
            onDrop={drop}
          />
        ))}

        <form
          className="flex w-72 shrink-0 gap-2 rounded-3xl bg-surface p-3 backdrop-blur-sm"
          onSubmit={(e) => {
            e.preventDefault();
            const name = newListName.trim();
            if (name) addList.mutate(name);
          }}
        >
          <Input
            value={newListName}
            maxLength={80}
            onChange={(e) => setNewListName(e.target.value)}
            placeholder="New list name"
            aria-label="New list name"
            className="h-10 rounded-full bg-card"
          />
          <Button type="submit" className="h-10 shrink-0 rounded-full" disabled={addList.isPending || !newListName.trim()}>
            <Plus /> Add list
          </Button>
        </form>
      </div>

      <TaskDialog
        task={editing}
        lists={lists}
        saving={saveTask.isPending}
        onClose={() => setEditing(null)}
        onSave={(task, changes) => saveTask.mutate({ task, changes })}
        onDelete={(task) => deleteTask.mutate(task)}
      />
    </>
  );
}

interface ColumnProps {
  list: List;
  tasks: Task[];
  today: string;
  highlighted: boolean;
  draggingId: string | null;
  renaming: boolean;
  onStartRename: () => void;
  onRename: (name: string) => void;
  onKind: (kind: ListKind) => void;
  onDelete: () => void;
  onAddTask: (title: string) => void;
  onOpenTask: (task: Task) => void;
  onDragStart: (taskId: string) => void;
  onDragEnd: () => void;
  onDragOver: () => void;
  onDrop: (event: DragEvent, listId: string, beforeTaskId: string | null) => void;
}

function ListColumn(props: ColumnProps) {
  const { list, tasks, today } = props;
  const [title, setTitle] = useState("");
  const [name, setName] = useState(list.name);

  return (
    <section
      aria-label={list.name}
      onDragOver={(e) => {
        e.preventDefault();
        props.onDragOver();
      }}
      onDrop={(e) => props.onDrop(e, list.id, null)}
      className={cn(
        "flex max-h-full w-72 shrink-0 flex-col rounded-3xl bg-surface p-3 backdrop-blur-sm transition-shadow",
        props.highlighted && props.draggingId && "ring-2 ring-ring",
      )}
    >
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-2 pb-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className={cn("size-2.5 shrink-0 rounded-full", kindDot[list.kind] ?? kindDot["other"])} />
          {props.renaming ? (
            <Input
              autoFocus
              value={name}
              maxLength={80}
              aria-label="List name"
              className="h-8 rounded-full bg-card"
              onChange={(e) => setName(e.target.value)}
              onBlur={() => props.onRename(name.trim())}
              onKeyDown={(e) => {
                if (e.key === "Enter") props.onRename(name.trim());
                if (e.key === "Escape") props.onRename(list.name);
              }}
            />
          ) : (
            <h2 className="truncate text-base font-semibold">{list.name}</h2>
          )}
          <span className="shrink-0 rounded-full bg-card px-2 py-0.5 text-xs font-semibold text-muted-foreground">
            {tasks.length}
          </span>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" className="rounded-full" aria-label={`Options for ${list.name}`}>
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="rounded-2xl">
            <DropdownMenuItem
              onSelect={() => {
                setName(list.name);
                props.onStartRename();
              }}
            >
              Rename list
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>List type</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={list.kind}
              onValueChange={(v) => {
                const kind = LIST_KINDS.find((k) => k.value === v);
                if (kind) props.onKind(kind.value);
              }}
            >
              {LIST_KINDS.map((k) => (
                <DropdownMenuRadioItem key={k.value} value={k.value}>
                  {k.label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={props.onDelete}>
              Delete list
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>

      <ul className="flex min-h-2 flex-col gap-2.5 overflow-y-auto">
        {tasks.map((task) => {
          const overdue = task.due_date !== null && task.due_date < today && list.kind !== "done";
          return (
            <li key={task.id}>
              <button
                type="button"
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData("text/plain", task.id);
                  e.dataTransfer.effectAllowed = "move";
                  props.onDragStart(task.id);
                }}
                onDragEnd={props.onDragEnd}
                onDrop={(e) => props.onDrop(e, list.id, task.id)}
                onClick={() => props.onOpenTask(task)}
                className={cn(
                  "block w-full cursor-grab rounded-2xl bg-card p-4 text-left shadow-soft transition-transform hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden active:cursor-grabbing",
                  props.draggingId === task.id && "opacity-40",
                )}
              >
                <span className="block font-semibold break-words">{task.title}</span>
                {task.description && (
                  <span className="mt-1 line-clamp-2 block text-sm text-muted-foreground">{task.description}</span>
                )}
                <span className="mt-3 flex flex-wrap items-center gap-2">
                  <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", priorityChip[task.priority] ?? priorityChip["medium"])}>
                    {priorityLabel[task.priority] ?? "Medium"}
                  </span>
                  {task.due_date && (
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium text-secondary-foreground",
                        overdue && "bg-destructive text-destructive-foreground",
                      )}
                    >
                      <CalendarDays className="size-3" />
                      {format(parseISO(task.due_date), "d MMM")}
                      {overdue && " · overdue"}
                    </span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const trimmed = title.trim();
          if (!trimmed) return;
          props.onAddTask(trimmed);
          setTitle("");
        }}
      >
        <Input
          value={title}
          maxLength={200}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Add a task"
          aria-label={`Add a task to ${list.name}`}
          className="h-10 rounded-full bg-card"
        />
        <Button type="submit" size="icon" className="size-10 shrink-0 rounded-full" disabled={!title.trim()} aria-label={`Add task to ${list.name}`}>
          <Plus />
        </Button>
      </form>
    </section>
  );
}
