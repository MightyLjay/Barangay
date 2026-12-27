/** Stands in for the module the build makes (vite-plugin-pwa): a new version is ready to use. */
export const useRegisterSW = () => ({
  offlineReady: [false, () => {}],
  needRefresh: [true, () => {}],
  updateServiceWorker: () => Promise.resolve(),
});
