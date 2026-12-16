// Routing Middleware (Vercel): negociación de contenido para agentes.
// Si la request pide Markdown (Accept: text/markdown), devuelve la versión index.md de la página.
// Cualquier otra request sigue de largo hacia el HTML estático sin cambios.
export const config = {
  // Solo rutas de páginas: excluye /api, /assets y cualquier archivo con extensión.
  matcher: ["/", "/((?!api/|assets/|\\.well-known/)(?:[^.]*))"],
};

const LINKS = (md) =>
  `<${md}>; rel="alternate"; type="text/markdown", </llms.txt>; rel="describedby"; type="text/plain", </.well-known/mcp/server-card.json>; rel="mcp-server-card"; type="application/json"`;

export default async function middleware(request) {
  const accept = request.headers.get("accept") || "";
  if (!/text\/markdown/i.test(accept)) return; // sin cambios: sirve el HTML

  const url = new URL(request.url);
  let path = url.pathname;
  if (!path.endsWith("/")) path += "/";
  const mdPath = path + "index.md";

  try {
    const h = { accept: "text/markdown" };
    const cookie = request.headers.get("cookie");
    if (cookie) h.cookie = cookie; // previews protegidos de Vercel
    const r = await fetch(new URL(mdPath, url.origin), { headers: h });
    // Sin versión Markdown (o respuesta inesperada): sirve el HTML normal.
    if (!r.ok || !/markdown/i.test(r.headers.get("content-type") || "")) return;
    const body = await r.text();
    return new Response(body, {
      status: 200,
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Vary": "Accept",
        "Cache-Control": "public, max-age=0, must-revalidate",
        "Content-Location": mdPath,
        "Link": LINKS(mdPath),
        "X-Robots-Tag": "noindex",
      },
    });
  } catch (e) {
    return;
  }
}
