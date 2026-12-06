/// <reference types="vite/client" />

declare const __APP_VERSION__: string;

interface ImportMetaEnv {
  readonly VITE_SITE_URL?: string;
  readonly VITE_LEGAL_PUBLISHER?: string;
  readonly VITE_LEGAL_DIRECTOR?: string;
  readonly VITE_LEGAL_CONTACT?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
