/** Resolve the parent application on both the shared host and local launcher. */
export function zamilUrl(path: string) {
  const configuredUrl = import.meta.env.VITE_ZAMIL_LOGIN_URL?.trim();
  const destination = configuredUrl
    ? new URL(configuredUrl, window.location.origin)
    : new URL('/login', window.location.origin);

  // The local launcher serves Zamil on 7382 and the hubs on separate ports.
  if (!configuredUrl && import.meta.env.DEV && ['7384', '7386'].includes(window.location.port)) {
    destination.port = '7382';
  }

  return path === '/login' ? destination : new URL(path, destination);
}

/** Send signed-out users to the parent Zamil application. */
export function redirectToZamilLogin() {
  if (import.meta.env.MODE === 'test') return;
  window.location.replace(zamilUrl('/login').toString());
}
