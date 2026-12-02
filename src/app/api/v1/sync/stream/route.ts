import crypto from "node:crypto";
import { NextRequest } from "next/server";
import {
  getActiveConnectionsSet,
  getLatestSyncEventId,
  getRecentSyncEventsSince,
  getSyncEmitter,
} from "@/lib/sync/broadcaster";
import type { SyncEvent } from "@/types/railsync";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const lastEventIdParam = Number(
    req.nextUrl.searchParams.get("lastEventId") ??
      req.headers.get("last-event-id") ??
      0
  );
  let lastSeenId =
    Number.isFinite(lastEventIdParam) && lastEventIdParam > 0
      ? lastEventIdParam
      : await getLatestSyncEventId();

  const connId = crypto.randomUUID();
  const connections = getActiveConnectionsSet();
  connections.add(connId);

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const sendFrame = (event: string, data: unknown, id?: number) => {
        try {
          const lines = [];
          if (id !== undefined) lines.push(`id: ${id}`);
          lines.push(`event: ${event}`);
          lines.push(`data: ${JSON.stringify(data)}`);
          lines.push("", "");
          controller.enqueue(encoder.encode(lines.join("\n")));
        } catch {
          // Stream closed by client
        }
      };

      sendFrame("connected", {
        connectionId: connId,
        lastEventId: lastSeenId,
        heartbeatIntervalMs: 25_000,
      });

      // Reconcile any missed events if client reconnected with lastEventId (FR-30)
      if (lastEventIdParam > 0) {
        try {
          const missed = await getRecentSyncEventsSince(lastEventIdParam, 30);
          for (const ev of missed) {
            lastSeenId = Math.max(lastSeenId, ev.eventId);
            sendFrame("sync", ev, ev.eventId);
          }
        } catch {
          // Non-fatal
        }
      }

      const emitter = getSyncEmitter();
      const onSync = (ev: SyncEvent) => {
        if (ev.eventId > lastSeenId) {
          lastSeenId = ev.eventId;
          sendFrame("sync", ev, ev.eventId);
        }
      };
      emitter.on("sync", onSync);

      // 25-second heartbeat ping per SRS Section 3.1.4 & 3.5.2
      const heartbeatTimer = setInterval(() => {
        sendFrame("ping", { ts: Date.now(), lastEventId: lastSeenId });
      }, 25_000);

      // Cross-instance DB catchup poll every 2.5s while SSE stream is open
      const dbPollTimer = setInterval(async () => {
        try {
          const events = await getRecentSyncEventsSince(lastSeenId, 25);
          for (const ev of events) {
            lastSeenId = Math.max(lastSeenId, ev.eventId);
            sendFrame("sync", ev, ev.eventId);
          }
        } catch {
          // Keep stream alive
        }
      }, 2_500);

      req.signal.addEventListener("abort", () => {
        clearInterval(heartbeatTimer);
        clearInterval(dbPollTimer);
        emitter.off("sync", onSync);
        connections.delete(connId);
        try {
          controller.close();
        } catch {
          // Already closed
        }
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
