/** One line of the newline-delimited stream that /api/chat sends to the chat panel. */
export type ChatStreamEvent =
  | { t: "text"; d: string }
  | { t: "tool"; id: string; name: string; input: unknown; state: "running" }
  | { t: "tool"; id: string; name: string; input: unknown; state: "done"; output: unknown }
  | { t: "tool"; id: string; name: string; input: unknown; state: "error"; error: string }
  | { t: "error"; message: string }
  | { t: "done" };

export const TOOL_TITLES: Record<string, string> = {
  create_task: "Add task",
  update_task: "Update task",
  delete_task: "Delete task",
  create_list: "Add list",
  update_list: "Update list",
};
