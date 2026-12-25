import type { Request, Response } from "express";
import { eventBus, APP_EVENT } from "./eventBus";
import type { EVMEvent } from "../evm/EVMEventService";

// GET /api/events — spec section 17. Keeps the connection open and streams
// VOTE_RECORDED / ELECTION_CLOSED events as they happen. Deliberately never
// includes voter identity in the payload — evmEventService.publish() only
// ever sends booth/election ids and aggregate counts, so there's nothing
// sensitive to accidentally leak here even to a public dashboard.
export function streamEvents(req: Request, res: Response) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  res.write(": connected\n\n");

  const listener = (event: EVMEvent) => {
    res.write(`data: ${JSON.stringify(event)}\n\n`);
  };
  eventBus.on(APP_EVENT, listener);

  // Keep the connection alive through proxies/idle timeouts.
  const heartbeat = setInterval(() => res.write(": ping\n\n"), 25_000);

  req.on("close", () => {
    clearInterval(heartbeat);
    eventBus.off(APP_EVENT, listener);
  });
}
