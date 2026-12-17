import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  GatewayError,
  PaymentRequiredError,
  RateLimitError,
  streamResponse,
  type RequestFor,
} from "@lovable.dev/ai-gateway";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import type { ChatStreamEvent } from "./chat-events";

type Db = SupabaseClient<Database>;

const MODEL = "openai/gpt-6.1-sol";
type InputItem = Exclude<
  Extract<RequestFor<"responses">, { model: typeof MODEL }>["input"],
  string | undefined
>[number];
const MAX_ROUNDS = 8;

/** Verifies the bearer token and returns a database client that acts as that user (RLS applies). */
export async function getUserClient(request: Request): Promise<Db | null> {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  const header = request.headers.get("authorization");
  if (!url || !key || !header?.startsWith("Bearer ")) return null;
  const token = header.slice("Bearer ".length);
  if (token.split(".").length !== 3) return null;
  const supabase = createClient<Database>(url, key, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase.auth.getClaims(token);
  if (error || !data?.claims?.sub) return null;
  return supabase;
}

const nullableString = { type: ["string", "null"] } as const;

const TOOLS = [
  {
    type: "function" as const,
    name: "create_task",
    description: "Add a new task card to a list on this board.",
    strict: true,
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["list_id", "title", "description", "priority", "due_date"],
      properties: {
        list_id: { type: "string", description: "id of the list to add the task to" },
        title: { type: "string" },
        description: { ...nullableString, description: "Notes for the task, or null" },
        priority: { type: ["string", "null"], enum: ["low", "medium", "high", null] },
        due_date: { ...nullableString, description: "YYYY-MM-DD, or null for no due date" },
      },
    },
  },
  {
    type: "function" as const,
    name: "update_task",
    description:
      "Edit a task. Pass null for fields that should stay unchanged. Set list_id to move the task to another list.",
    strict: true,
    parameters: {
      type: "object",
      additionalProperties: false,
      required: [
        "task_id",
        "title",
        "description",
        "priority",
        "due_date",
        "clear_due_date",
        "list_id",
      ],
      properties: {
        task_id: { type: "string" },
        title: nullableString,
        description: nullableString,
        priority: { type: ["string", "null"], enum: ["low", "medium", "high", null] },
        due_date: { ...nullableString, description: "New due date as YYYY-MM-DD, or null" },
        clear_due_date: { type: "boolean", description: "true to remove the due date" },
        list_id: { ...nullableString, description: "id of the list to move the task to, or null" },
      },
    },
  },
  {
    type: "function" as const,
    name: "delete_task",
    description: "Permanently delete a task. Only when the user clearly asks to delete it.",
    strict: true,
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["task_id"],
      properties: { task_id: { type: "string" } },
    },
  },
  {
    type: "function" as const,
    name: "create_list",
    description: "Add a new list (column) at the end of this board.",
    strict: true,
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["name", "kind"],
      properties: {
        name: { type: "string" },
        kind: { type: "string", enum: ["todo", "in_progress", "done", "other"] },
      },
    },
  },
  {
    type: "function" as const,
    name: "update_list",
    description: "Rename a list or change its type. Pass null for fields that stay unchanged.",
    strict: true,
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["list_id", "name", "kind"],
      properties: {
        list_id: { type: "string" },
        name: nullableString,
        kind: { type: ["string", "null"], enum: ["todo", "in_progress", "done", "other", null] },
      },
    },
  },
];

const id = z.string().uuid();
const priority = z.enum(["low", "medium", "high"]);
const kind = z.enum(["todo", "in_progress", "done", "other"]);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const toolInputs = {
  create_task: z.object({
    list_id: id,
    title: z.string().trim().min(1).max(200),
    description: z.string().max(4000).nullable(),
    priority: priority.nullable(),
    due_date: date.nullable(),
  }),
  update_task: z.object({
    task_id: id,
    title: z.string().trim().min(1).max(200).nullable(),
    description: z.string().max(4000).nullable(),
    priority: priority.nullable(),
    due_date: date.nullable(),
    clear_due_date: z.boolean(),
    list_id: id.nullable(),
  }),
  delete_task: z.object({ task_id: id }),
  create_list: z.object({ name: z.string().trim().min(1).max(80), kind }),
  update_list: z.object({
    list_id: id,
    name: z.string().trim().min(1).max(80).nullable(),
    kind: kind.nullable(),
  }),
};

async function listOnBoard(db: Db, boardId: string, listId: string) {
  const { data } = await db
    .from("lists")
    .select("id")
    .eq("id", listId)
    .eq("board_id", boardId)
    .maybeSingle();
  if (!data) throw new Error("That list is not on this board.");
}

async function endPosition(db: Db, table: "tasks" | "lists", column: string, value: string) {
  const { data } = await db
    .from(table)
    .select("position")
    .eq(column, value)
    .order("position", { ascending: false })
    .limit(1);
  return (data?.[0]?.position ?? 0) + 1000;
}

/** Runs one tool call against the board as the signed-in user. Throws a readable error. */
async function runTool(db: Db, boardId: string, name: string, rawArgs: unknown): Promise<unknown> {
  const taskFields = "id, title, description, priority, due_date, list_id";
  switch (name) {
    case "create_task": {
      const a = toolInputs.create_task.parse(rawArgs);
      await listOnBoard(db, boardId, a.list_id);
      const { data, error } = await db
        .from("tasks")
        .insert({
          board_id: boardId,
          list_id: a.list_id,
          title: a.title,
          description: a.description ?? "",
          priority: a.priority ?? "medium",
          due_date: a.due_date,
          position: await endPosition(db, "tasks", "list_id", a.list_id),
        })
        .select(taskFields)
        .single();
      if (error) throw new Error(error.message);
      return data;
    }
    case "update_task": {
      const a = toolInputs.update_task.parse(rawArgs);
      const patch: Database["public"]["Tables"]["tasks"]["Update"] = {};
      if (a.title !== null) patch.title = a.title;
      if (a.description !== null) patch.description = a.description;
      if (a.priority !== null) patch.priority = a.priority;
      if (a.clear_due_date) patch.due_date = null;
      else if (a.due_date !== null) patch.due_date = a.due_date;
      if (a.list_id !== null) {
        await listOnBoard(db, boardId, a.list_id);
        patch.list_id = a.list_id;
        patch.position = await endPosition(db, "tasks", "list_id", a.list_id);
      }
      if (Object.keys(patch).length === 0) throw new Error("Nothing to change.");
      const { data, error } = await db
        .from("tasks")
        .update(patch)
        .eq("id", a.task_id)
        .eq("board_id", boardId)
        .select(taskFields)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) throw new Error("That task is not on this board.");
      return data;
    }
    case "delete_task": {
      const a = toolInputs.delete_task.parse(rawArgs);
      const { data, error } = await db
        .from("tasks")
        .delete()
        .eq("id", a.task_id)
        .eq("board_id", boardId)
        .select("id, title")
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) throw new Error("That task is not on this board.");
      return { deleted: data };
    }
    case "create_list": {
      const a = toolInputs.create_list.parse(rawArgs);
      const { data, error } = await db
        .from("lists")
        .insert({
          board_id: boardId,
          name: a.name,
          kind: a.kind,
          position: await endPosition(db, "lists", "board_id", boardId),
        })
        .select("id, name, kind")
        .single();
      if (error) throw new Error(error.message);
      return data;
    }
    case "update_list": {
      const a = toolInputs.update_list.parse(rawArgs);
      const patch: Database["public"]["Tables"]["lists"]["Update"] = {};
      if (a.name !== null) patch.name = a.name;
      if (a.kind !== null) patch.kind = a.kind;
      if (Object.keys(patch).length === 0) throw new Error("Nothing to change.");
      const { data, error } = await db
        .from("lists")
        .update(patch)
        .eq("id", a.list_id)
        .eq("board_id", boardId)
        .select("id, name, kind")
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) throw new Error("That list is not on this board.");
      return data;
    }
    default:
      throw new Error(`Unknown tool ${name}`);
  }
}

async function boardSnapshot(db: Db, boardId: string) {
  const [lists, tasks] = await Promise.all([
    db.from("lists").select("id, name, kind").eq("board_id", boardId).order("position"),
    db
      .from("tasks")
      .select("id, title, description, priority, due_date, list_id")
      .eq("board_id", boardId)
      .order("position"),
  ]);
  if (lists.error ?? tasks.error) throw new Error("Could not read the board.");
  return (lists.data ?? []).map((list) => ({
    ...list,
    tasks: (tasks.data ?? [])
      .filter((task) => task.list_id === list.id)
      .map(({ list_id: _listId, ...task }) => task),
  }));
}

export function friendlyGatewayError(error: unknown): string {
  if (error instanceof PaymentRequiredError)
    return "The assistant is out of AI credits. Add credits in your workspace, then try again.";
  if (error instanceof RateLimitError)
    return "The assistant is busy right now. Please try again in a moment.";
  if (error instanceof GatewayError) return "The assistant could not answer. Please try again.";
  return "Something went wrong. Please try again.";
}

export interface RunChatInput {
  db: Db;
  boardId: string;
  threadId: string;
  message: string;
  today: string;
  emit: (event: ChatStreamEvent) => void;
}

/**
 * Saves the user's message, lets the model answer (running board tools as that user),
 * streams progress through `emit`, and saves the finished answer once.
 */
export async function runChat({ db, boardId, threadId, message, today, emit }: RunChatInput) {
  const [{ data: board }, { data: thread }] = await Promise.all([
    db.from("boards").select("id, name").eq("id", boardId).maybeSingle(),
    db
      .from("chat_threads")
      .select("id, title")
      .eq("id", threadId)
      .eq("board_id", boardId)
      .maybeSingle(),
  ]);
  if (!board || !thread) {
    emit({ t: "error", message: "This chat could not be found." });
    return;
  }

  const { data: history, error: historyError } = await db
    .from("chat_messages")
    .select("role, content")
    .eq("thread_id", threadId)
    .order("created_at");
  if (historyError) throw new Error(historyError.message);

  const { error: saveError } = await db
    .from("chat_messages")
    .insert({ board_id: boardId, thread_id: threadId, role: "user", content: message });
  if (saveError) throw new Error(saveError.message);

  const threadPatch: Database["public"]["Tables"]["chat_threads"]["Update"] = {
    updated_at: new Date().toISOString(),
  };
  if (thread.title === "New chat") threadPatch.title = message.slice(0, 60);
  const { error: threadError } = await db.from("chat_threads").update(threadPatch).eq("id", threadId);
  if (threadError) console.error("[chat] thread update failed", threadError.message);

  const snapshot = await boardSnapshot(db, boardId);
  const instructions = [
    "You are Lime, the assistant built into the Limeboard kanban app.",
    `Today's date is ${today}. The user is looking at the board "${board.name}".`,
    "Answer questions about the board from the snapshot below, and use the tools when the user asks you to add, move, edit or delete tasks or lists.",
    "Moving a task means update_task with the target list_id. Resolve relative dates such as 'tomorrow' to YYYY-MM-DD.",
    "If a request is ambiguous (for example several tasks match), ask a short question instead of guessing. Never invent ids.",
    "Delete only when clearly asked. Deleting lists or boards is not available to you; tell the user to do it on the board.",
    "Keep answers short and friendly, in plain language. After changing something, confirm what you did in one sentence. Never show ids to the user.",
    "Board snapshot (lists in order, each with its tasks in order):",
    JSON.stringify(snapshot),
  ].join("\n");

  const input: InputItem[] = [
    ...(history ?? []).map(
      (m): InputItem => ({
        role: m.role === "assistant" ? "assistant" : "user",
        content: m.content,
      }),
    ),
    { role: "user", content: message },
  ];

  let answer = "";
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const stream = await streamResponse({ model: MODEL, instructions, input, tools: TOOLS });
    const calls: { call_id: string; name: string; arguments: string }[] = [];
    for await (const event of stream) {
      if (event.type === "response.output_text.delta") {
        answer += event.delta;
        emit({ t: "text", d: event.delta });
      } else if (event.type === "response.output_item.done" && event.item.type === "function_call") {
        calls.push({
          call_id: event.item.call_id,
          name: event.item.name,
          arguments: event.item.arguments,
        });
      }
    }
    if (calls.length === 0) break;

    for (const call of calls) {
      let args: unknown = {};
      try {
        args = JSON.parse(call.arguments);
      } catch {
        // Invalid JSON is reported to the model through the tool error below.
      }
      emit({ t: "tool", id: call.call_id, name: call.name, input: args, state: "running" });
      let output: string;
      try {
        const result = await runTool(db, boardId, call.name, args);
        output = JSON.stringify(result);
        emit({ t: "tool", id: call.call_id, name: call.name, input: args, state: "done", output: result });
      } catch (error) {
        const text =
          error instanceof z.ZodError
            ? "The details for this change were not valid."
            : error instanceof Error
              ? error.message
              : "The change failed.";
        output = JSON.stringify({ error: text });
        emit({ t: "tool", id: call.call_id, name: call.name, input: args, state: "error", error: text });
      }
      input.push({
        type: "function_call",
        call_id: call.call_id,
        name: call.name,
        arguments: call.arguments,
      });
      input.push({ type: "function_call_output", call_id: call.call_id, output });
    }
    if (answer && !answer.endsWith("\n")) answer += "\n\n";
  }

  const finalText = answer.trim();
  if (finalText) {
    const { error } = await db
      .from("chat_messages")
      .insert({ board_id: boardId, thread_id: threadId, role: "assistant", content: finalText });
    if (error) {
      console.error("[chat] saving the answer failed", error.message);
      emit({ t: "error", message: "The answer could not be saved, so it will be missing after a reload." });
    }
  }
}
