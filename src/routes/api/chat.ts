import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import type { ChatStreamEvent } from "@/lib/chat-events";
import { friendlyGatewayError, getUserClient, runChat } from "@/lib/chat.server";

const bodySchema = z.object({
  boardId: z.string().uuid(),
  threadId: z.string().uuid(),
  message: z.string().trim().min(1).max(4000),
  today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

// Called only by the app's chat panel, with the signed-in user's bearer token.
export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const db = await getUserClient(request);
        if (!db) return new Response("Unauthorized", { status: 401 });

        const parsed = bodySchema.safeParse(await request.json().catch(() => null));
        if (!parsed.success) return new Response("Invalid request", { status: 400 });

        const encoder = new TextEncoder();
        const stream = new ReadableStream<Uint8Array>({
          async start(controller) {
            const emit = (event: ChatStreamEvent) =>
              controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
            try {
              await runChat({ db, ...parsed.data, emit });
            } catch (error) {
              console.error("[chat]", error);
              emit({ t: "error", message: friendlyGatewayError(error) });
            } finally {
              emit({ t: "done" });
              controller.close();
            }
          },
        });

        return new Response(stream, {
          headers: {
            "content-type": "application/x-ndjson; charset=utf-8",
            "cache-control": "no-store",
          },
        });
      },
    },
  },
});
