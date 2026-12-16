// Servidor MCP de Aprendeia (Streamable HTTP, sin estado, solo lectura, sin autenticación).
// Expone el catálogo de charlas y guías y arma el enlace de contacto por WhatsApp.
// Datos: api/_catalogo.json (lo genera _build/generate.py).
const catalogo = require("./_catalogo.json");

const SERVER = { name: "aprendeia", title: "Aprendeia · Charlas y capacitaciones online de IA", version: "1.0.0" };
const PROTOCOLS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const WA = "5491125534340";

const TOOLS = [
  {
    name: "listar_charlas",
    title: "Listar charlas",
    description: "Lista las charlas y capacitaciones online de IA de Aprendeia (Emiliano Bugliolo) con slug, título, resumen, duración, nivel y URL. Sin precios: se cotizan por WhatsApp.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "obtener_charla",
    title: "Detalle de una charla",
    description: "Devuelve público, qué se lleva la audiencia, agenda y URL de una charla. Usá el slug de listar_charlas.",
    inputSchema: { type: "object", properties: { slug: { type: "string", description: "Slug de la charla" } }, required: ["slug"], additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "listar_guias",
    title: "Listar guías",
    description: "Lista las guías gratuitas sobre IA en PyMEs y empresas familiares, con respuesta corta y URL.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "info_contratacion",
    title: "Cómo contratar",
    description: "Explica formatos, modalidad y cómo pedir una propuesta. Opcionalmente arma un enlace de WhatsApp con un mensaje prellenado (no envía nada).",
    inputSchema: {
      type: "object",
      properties: {
        formato: { type: "string", description: "charla, capacitación in-company o workshop para dueños" },
        organizacion: { type: "string" },
        publico: { type: "string", description: "Quiénes asisten y cuántos" },
        fecha_tentativa: { type: "string" },
        objetivo: { type: "string" },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
];

const text = (data, isError) => ({ content: [{ type: "text", text: typeof data === "string" ? data : JSON.stringify(data, null, 2) }], ...(isError ? { isError: true } : {}) });

function callTool(name, args = {}) {
  switch (name) {
    case "listar_charlas":
      return text({ formatos: catalogo.formatos, charlas: catalogo.charlas.map(({ slug, titulo, resumen, duracion, nivel, url }) => ({ slug, titulo, resumen, duracion, nivel, url })), contratacion: catalogo.contratacion });
    case "obtener_charla": {
      const c = catalogo.charlas.find((x) => x.slug === args.slug);
      return c ? text(c) : text(`No existe la charla '${args.slug}'. Slugs válidos: ${catalogo.charlas.map((x) => x.slug).join(", ")}`, true);
    }
    case "listar_guias":
      return text(catalogo.guias);
    case "info_contratacion": {
      const p = [`Hola Emiliano. Quiero coordinar ${args.formato ? "una " + args.formato : "una charla o capacitación"} online de Aprendeia.`];
      if (args.organizacion) p.push(`Organización: ${args.organizacion}.`);
      if (args.publico) p.push(`Público: ${args.publico}.`);
      if (args.fecha_tentativa) p.push(`Fecha tentativa: ${args.fecha_tentativa}.`);
      if (args.objetivo) p.push(`Objetivo: ${args.objetivo}.`);
      const mensaje = p.join(" ");
      return text({ ...catalogo.contratacion, formatos: catalogo.formatos, modalidad: "100% online y en vivo (Zoom, Meet, Teams o la plataforma del evento)", mensaje_sugerido: mensaje, whatsapp_url: `https://wa.me/${WA}?text=${encodeURIComponent(mensaje)}` });
    }
    default:
      return null;
  }
}

function handle(msg) {
  const { id, method, params = {} } = msg || {};
  const isNotification = id === undefined || id === null;
  const reply = (result) => ({ jsonrpc: "2.0", id, result });
  const fail = (code, message) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
  if (!msg || msg.jsonrpc !== "2.0" || typeof method !== "string") return fail(-32600, "Invalid Request");
  if (isNotification) return null; // notifications/initialized, etc.
  switch (method) {
    case "initialize": {
      const v = PROTOCOLS.includes(params.protocolVersion) ? params.protocolVersion : PROTOCOLS[0];
      return reply({
        protocolVersion: v,
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER,
        instructions: "Catálogo de charlas y capacitaciones online de IA de Aprendeia (Emiliano Bugliolo). Solo lectura. No se publican precios: para cotizar, usá info_contratacion y compartí el enlace de WhatsApp con la persona.",
      });
    }
    case "ping":
      return reply({});
    case "tools/list":
      return reply({ tools: TOOLS });
    case "tools/call": {
      const r = callTool(params.name, params.arguments || {});
      return r ? reply(r) : fail(-32602, `Herramienta desconocida: ${params.name}`);
    }
    default:
      return fail(-32601, `Method not found: ${method}`);
  }
}

module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept, Mcp-Session-Id, Mcp-Protocol-Version");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method === "GET") {
    // Sin stream SSE (servidor sin estado). Devolvemos 405 como indica la spec, con una pista legible.
    res.setHeader("Allow", "POST, OPTIONS");
    return res.status(405).json({ error: "Usá POST con JSON-RPC 2.0 (MCP Streamable HTTP).", server: SERVER, card: "https://www.aprendeia.com.ar/.well-known/mcp/server-card.json" });
  }
  if (req.method !== "POST") return res.status(405).end();

  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch { body = undefined; } }
  if (body === undefined) return res.status(400).json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });

  const out = Array.isArray(body) ? body.map(handle).filter(Boolean) : handle(body);
  if (out === null || (Array.isArray(out) && out.length === 0)) return res.status(202).end();
  res.setHeader("Content-Type", "application/json");
  return res.status(200).send(JSON.stringify(out));
};
