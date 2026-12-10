import type { GhostApi } from '@shared/types';

declare global {
  interface Window {
    ghostApi: GhostApi;
  }
}

export {};
