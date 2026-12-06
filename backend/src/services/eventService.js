import { EventEmitter } from 'events';

const g = globalThis;
export const bus = (g.__bus ??= new EventEmitter());
bus.setMaxListeners(0);

export function emitOrderPublished(payload) {
  bus.emit('pub', payload);
}

export function emitJobProgress(payload) {
  bus.emit('job', payload);
}
