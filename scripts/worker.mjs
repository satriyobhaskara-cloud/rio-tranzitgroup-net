// Import this function from an existing Worker to keep its other routes intact.
// The build injects the workshop pages and local Microsoft assets into the release copy.
const pages = /* pages */ null;
export function handleWorkshop(request) {
  const path = new URL(request.url).pathname;
  const key = path === '/' ? 'index.html' :
    path === '/handbook' || path === '/handbook/' ? 'handbook.html' :
    path === '/outlook-callback' ? 'outlook-callback.html' :
    path === '/outlook-msal.js' ? 'outlook-msal.js' : null;
  if (!key || !['GET','HEAD'].includes(request.method)) return null;
  return new Response(request.method === 'HEAD' ? null : pages[key], {
    headers: {
      'content-type':(key.endsWith('.js')?'text/javascript':'text/html')+'; charset=utf-8',
      'cache-control':'no-store',
      'x-robots-tag':'noindex',
      'x-content-type-options':'nosniff',
      'referrer-policy':'no-referrer'
    }
  });
}
