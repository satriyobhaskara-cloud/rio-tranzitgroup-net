// Import this function from an existing Worker to keep its other routes intact.
// The build injects the two HTML strings into the release copy only.
const pages = /* pages */ null;
export function handleWorkshop(request) {
  const path = new URL(request.url).pathname;
  const key = path === '/' ? 'index.html' : path === '/handbook' || path === '/handbook/' ? 'handbook.html' : null;
  if (!key || !['GET','HEAD'].includes(request.method)) return null;
  return new Response(request.method === 'HEAD' ? null : pages[key], {
    headers: {
      'content-type':'text/html; charset=utf-8',
      'cache-control':'no-store',
      'x-robots-tag':'noindex',
      'x-content-type-options':'nosniff',
      'referrer-policy':'strict-origin-when-cross-origin'
    }
  });
}
