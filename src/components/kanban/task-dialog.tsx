import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { PRIORITIES, type List, type Priority, type Task } from "@/lib/kanban";

export interface TaskChanges {
  title: string;
  description: string;
  priority: Priority;
  due_date: string | null;
  list_id: string;
}

interface Props {
  task: Task | null;
  lists: List[];
  saving: boolean;
  onClose: () => void;
  onSave: (task: Task, changes: TaskChanges) => void;
  onDelete: (task: Task) => void;
}

function asPriority(value: string): Priority {
  return value === "low" || value === "high" ? value : "medium";
}

export function TaskDialog({ task, lists, saving, onClose, onSave, onDelete }: Props) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<Priority>("medium");
  const [dueDate, setDueDate] = useState("");
  const [listId, setListId] = useState("");

  useEffect(() => {
    if (!task) return;
    setTitle(task.title);
    setDescription(task.description);
    setPriority(asPriority(task.priority));
    setDueDate(task.due_date ?? "");
    setListId(task.list_id);
  }, [task]);

  return (
    <Dialog open={task !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="rounded-3xl sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit task</DialogTitle>
          <DialogDescription>Change the details, move it to another list or delete it.</DialogDescription>
        </DialogHeader>
        {task && (
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              const trimmed = title.trim();
              if (!trimmed) return;
              onSave(task, {
                title: trimmed,
                description,
                priority,
                due_date: dueDate || null,
                list_id: listId,
              });
            }}
          >
            <div className="grid gap-1.5">
              <Label htmlFor="task-title">Title</Label>
              <Input id="task-title" value={title} maxLength={200} required onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="task-description">Description and notes</Label>
              <Textarea
                id="task-description"
                value={description}
                rows={5}
                maxLength={4000}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Anything worth remembering about this task"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="grid gap-1.5">
                <Label htmlFor="task-priority">Priority</Label>
                <Select value={priority} onValueChange={(v) => setPriority(asPriority(v))}>
                  <SelectTrigger id="task-priority">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PRIORITIES.map((p) => (
                      <SelectItem key={p.value} value={p.value}>
                        {p.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="task-due">Due date</Label>
                <Input id="task-due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="task-list">List</Label>
                <Select value={listId} onValueChange={setListId}>
                  <SelectTrigger id="task-list">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {lists.map((l) => (
                      <SelectItem key={l.id} value={l.id}>
                        {l.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter className="gap-2 sm:justify-between">
              <Button type="button" variant="ghost" className="rounded-full text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => onDelete(task)}>
                Delete task
              </Button>
              <Button type="submit" className="rounded-full" disabled={saving}>
                {saving ? "Saving…" : "Save changes"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
