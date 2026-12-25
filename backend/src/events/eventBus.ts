import { EventEmitter } from "events";

// A single in-process event bus. Small enough not to need Redis/a message
// queue for an academic prototype, but kept as one named module so it's the
// one place that would change if this ever needed to scale across processes.
export const eventBus = new EventEmitter();
eventBus.setMaxListeners(50);

export const APP_EVENT = "voteguard:event";
