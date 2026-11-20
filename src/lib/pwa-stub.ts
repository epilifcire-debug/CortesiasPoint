// Usado só no build do preview (sem service worker)
export const useRegisterSW = () => ({ needRefresh: [false, () => {}] as const, offlineReady: [false, () => {}] as const, updateServiceWorker: async () => {} });
