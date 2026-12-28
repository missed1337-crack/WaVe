/// <reference types="vite/client" />
declare const __APP_VERSION__: string;
interface ImportMetaEnv {
  /** True in the website build only. */
  readonly WAVE_WEB?: boolean;
  readonly VITE_NUVO_SYNC_SERVER?: string;
}
