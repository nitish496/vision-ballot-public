// EVMAdapter — the hardware boundary.
//
// This is deliberately an interface plus a NOT-YET-IMPLEMENTED stub, not a
// fake serial connection. The spec is explicit: "Do NOT fake a physical
// serial connection unless actually implemented." When a real Arduino EVM
// is wired up, whoever implements it writes a class satisfying this
// interface (e.g. SerialEVMAdapter using the `serialport` package),
// forwards parsed hardware events into VoteEventHandler, and nothing else
// in the codebase changes.
//
// Conceptual flow (see docs/ARCHITECTURE.md):
//   Arduino EVM -> Serial/hardware adapter (this interface) ->
//   VoteEventHandler -> validation -> database -> web clients (SSE)
export interface EVMAdapter {
  /** Start listening for hardware events. Resolves once the adapter is ready. */
  connect(): Promise<void>;
  /** Stop listening and release the underlying connection. */
  disconnect(): Promise<void>;
  /** True once connect() has succeeded and the link hasn't dropped. */
  isConnected(): boolean;
}

export class NotImplementedEVMAdapter implements EVMAdapter {
  async connect(): Promise<void> {
    throw new Error(
      "No physical EVM adapter is implemented yet. Use POST /api/dev/evm/vote " +
        "to simulate hardware events during development."
    );
  }
  async disconnect(): Promise<void> {
    /* no-op: nothing was ever connected */
  }
  isConnected(): boolean {
    return false;
  }
}
