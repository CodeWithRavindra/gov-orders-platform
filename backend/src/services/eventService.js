import { EventEmitter } from 'events';

export const bus = (globalThis.__bus ??= new EventEmitter());
bus.setMaxListeners(0);
