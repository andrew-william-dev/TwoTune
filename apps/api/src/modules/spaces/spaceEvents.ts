import { EventEmitter } from 'node:events';
import type { SpaceSseEvent } from '@twotune/shared';

export type SpaceEventListener = (event: SpaceSseEvent) => void;

export class SpaceEventHub {
  private readonly emitter = new EventEmitter();

  constructor() {
    this.emitter.setMaxListeners(100);
  }

  emit(spaceId: string, event: SpaceSseEvent): void {
    this.emitter.emit(spaceId, event);
  }

  subscribe(spaceId: string, listener: SpaceEventListener): () => void {
    this.emitter.on(spaceId, listener);
    return () => {
      this.emitter.off(spaceId, listener);
    };
  }
}
