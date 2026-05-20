import "./styles.css";
import "./industrial-board-app.ts";

type ViteImportMeta = ImportMeta & {
  readonly env?: {
    readonly PROD?: boolean;
  };
};

void (import.meta as ViteImportMeta).env;

if ("serviceWorker" in navigator) {
  // The industrial board console is used for live demos. Stale PWA caches can
  // show old Agent/LLM state, so this extension always clears Control UI SWs.
  void navigator.serviceWorker.getRegistrations().then((registrations) => {
    for (const r of registrations) {
      void r.unregister();
    }
  });
}
