export const PROTECT = {
  'Cache-Control':'no-store',
  'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; object-src 'none'",
  'Cross-Origin-Opener-Policy':'same-origin',
  'Cross-Origin-Resource-Policy':'same-origin',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=(), payment=()',
  'Referrer-Policy':'no-referrer',
  'X-Content-Type-Options':'nosniff',
  'X-Frame-Options':'DENY',
  'X-Robots-Tag':'noindex, nofollow',
  'Strict-Transport-Security':'max-age=31536000',
};
const screens = new Set(['/', '/chat', '/suggestions', '/projects']);
export const type = path => ({html:'text/html; charset=utf-8',css:'text/css; charset=utf-8',mjs:'text/javascript; charset=utf-8',svg:'image/svg+xml; charset=utf-8'})[path.split('.').pop()];
export function createSurface(api, assets) {
  return async (request,env) => {
    const path = new URL(request.url).pathname;
    if (path === '/api' || path.startsWith('/api/')) {
      try {
        const r = await api(request,env);
        const headers = new Headers(r.headers);
        for (const [k,v] of Object.entries(PROTECT)) headers.set(k,v);
        return new Response(r.body,{status:r.status,headers});
      } catch { return new Response('{"error":"unavailable"}',{status:503,headers:{...PROTECT,'Content-Type':'application/json; charset=utf-8'}}); }
    }
    if (!['GET','HEAD'].includes(request.method)) return new Response(null,{status:405,headers:{...PROTECT,Allow:'GET, HEAD'}});
    const asset = screens.has(path) ? '/index.html' : path;
    const body = Object.hasOwn(assets,asset) ? assets[asset] : null;
    if (!body) return new Response(request.method==='HEAD'?null:'Not found',{status:404,headers:{...PROTECT,'Content-Type':'text/plain; charset=utf-8'}});
    return new Response(request.method==='HEAD'?null:body,{headers:{...PROTECT,'Content-Type':type(asset)}});
  };
}
