import { eventBus, APP_EVENT } from "../events/eventBus";

// EVMEventService is the seam between "something happened at a booth" (a
// vote cast, an election closed) and the rest of the system finding out
// about it. Today the only producer is our own vote/election services
// (VoteEventHandler / election.service). Tomorrow, a real EVMAdapter
// (see EVMAdapter.ts) could call the exact same publish() after parsing a
// serial-port message from physical hardware — nothing downstream
// (SSE clients, dashboards) would need to change.
export type EVMEvent =
  | {
      type: "VOTE_RECORDED";
      electionId: string;
      boothId: string;
      timestamp: Date;
      statistics: { totalVotes: number; boothVotes: number };
    }
  | { type: "ELECTION_CLOSED"; electionId: string; timestamp: Date };

export const evmEventService = {
  publish(event: EVMEvent) {
    eventBus.emit(APP_EVENT, event);
  },
};
