/* WebMCP: herramientas de Aprendeia para agentes que operan dentro del navegador.
   Spec: https://webmachinelearning.github.io/webmcp/  (navigator.modelContext.registerTool)
   Solo lectura + armado de un mensaje de WhatsApp. No envía datos a ningún servidor. */
(function () {
  var mc = navigator.modelContext;
  if (!mc) return;

  var WA = "5491125534340";
  var catalogo = null;
  function getCatalogo() {
    if (catalogo) return Promise.resolve(catalogo);
    return fetch("/catalogo.json", { headers: { Accept: "application/json" } })
      .then(function (r) { if (!r.ok) throw new Error("catálogo HTTP " + r.status); return r.json(); })
      .then(function (j) { catalogo = j; return j; });
  }
  function ok(data) {
    return { content: [{ type: "text", text: typeof data === "string" ? data : JSON.stringify(data, null, 2) }] };
  }
  function err(msg) { return { content: [{ type: "text", text: msg }], isError: true }; }

  var tools = [
    {
      name: "listar_charlas",
      description: "Lista las charlas y capacitaciones online de IA que dicta Aprendeia (Emiliano Bugliolo): slug, título, resumen, duración, nivel y URL. No incluye precios: se cotizan por WhatsApp.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      annotations: { readOnlyHint: true },
      execute: function () {
        return getCatalogo().then(function (c) {
          return ok({
            formatos: c.formatos,
            charlas: c.charlas.map(function (x) {
              return { slug: x.slug, titulo: x.titulo, resumen: x.resumen, duracion: x.duracion, nivel: x.nivel, url: x.url };
            }),
            contratacion: c.contratacion
          });
        }).catch(function (e) { return err(String(e)); });
      }
    },
    {
      name: "obtener_charla",
      description: "Devuelve el detalle de una charla de Aprendeia: público, qué se lleva la audiencia, agenda y URL. Usá el slug que devuelve listar_charlas.",
      inputSchema: {
        type: "object",
        properties: { slug: { type: "string", description: "Slug de la charla, por ejemplo ia-sin-humo-para-duenos-de-pymes" } },
        required: ["slug"],
        additionalProperties: false
      },
      annotations: { readOnlyHint: true },
      execute: function (input) {
        return getCatalogo().then(function (c) {
          var ch = c.charlas.filter(function (x) { return x.slug === (input && input.slug); })[0];
          return ch ? ok(ch) : err("No existe la charla '" + (input && input.slug) + "'. Slugs válidos: " + c.charlas.map(function (x) { return x.slug; }).join(", "));
        }).catch(function (e) { return err(String(e)); });
      }
    },
    {
      name: "listar_guias",
      description: "Lista las guías gratuitas de Aprendeia sobre IA en PyMEs y empresas familiares, con una respuesta corta y la URL de cada una.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      annotations: { readOnlyHint: true },
      execute: function () {
        return getCatalogo().then(function (c) { return ok(c.guias); }).catch(function (e) { return err(String(e)); });
      }
    },
    {
      name: "leer_pagina",
      description: "Devuelve en Markdown el contenido de una página de aprendeia.com.ar (más liviano que el HTML). Ejemplos de ruta: /, /metodo-onda/, /speaker/, /contacto/.",
      inputSchema: {
        type: "object",
        properties: { ruta: { type: "string", description: "Ruta del sitio que empieza con /", default: "/" } },
        additionalProperties: false
      },
      annotations: { readOnlyHint: true },
      execute: function (input) {
        var ruta = (input && input.ruta) || location.pathname || "/";
        if (ruta.charAt(0) !== "/" || ruta.indexOf("..") !== -1) return Promise.resolve(err("Ruta inválida."));
        if (ruta.slice(-1) !== "/") ruta += "/";
        return fetch(ruta + "index.md").then(function (r) {
          if (!r.ok) return err("Página no encontrada: " + ruta);
          return r.text().then(ok);
        }).catch(function (e) { return err(String(e)); });
      }
    },
    {
      name: "coordinar_charla",
      description: "Arma un mensaje de WhatsApp para pedirle a Emiliano Bugliolo una propuesta de charla, capacitación o workshop online, y abre WhatsApp con el mensaje listo para que la persona lo envíe. No envía nada por su cuenta.",
      inputSchema: {
        type: "object",
        properties: {
          formato: { type: "string", enum: ["charla", "capacitación in-company", "workshop para dueños", "no sé todavía"], description: "Tipo de espacio" },
          tema: { type: "string", description: "Charla o tema de interés (slug o título)" },
          organizacion: { type: "string", description: "Empresa, cámara o evento" },
          publico: { type: "string", description: "Quiénes asisten y cuántas personas, aproximadamente" },
          fecha_tentativa: { type: "string", description: "Fecha o mes tentativo" },
          objetivo: { type: "string", description: "Qué tiene que llevarse la audiencia" },
          nombre: { type: "string", description: "Nombre de quien escribe" }
        },
        additionalProperties: false
      },
      execute: function (i) {
        i = i || {};
        var partes = ["Hola Emiliano" + (i.nombre ? ", soy " + i.nombre : "") + ". Quiero coordinar " + (i.formato && i.formato !== "no sé todavía" ? "una " + i.formato : "una charla o capacitación") + " online de Aprendeia."];
        if (i.tema) partes.push("Tema: " + i.tema + ".");
        if (i.organizacion) partes.push("Organización: " + i.organizacion + ".");
        if (i.publico) partes.push("Público: " + i.publico + ".");
        if (i.fecha_tentativa) partes.push("Fecha tentativa: " + i.fecha_tentativa + ".");
        if (i.objetivo) partes.push("Objetivo: " + i.objetivo + ".");
        var texto = partes.join(" ");
        var url = "https://wa.me/" + WA + "?text=" + encodeURIComponent(texto);
        var abierto = false;
        try { abierto = !!window.open(url, "_blank", "noopener"); } catch (e) {}
        if (window.gtag) gtag("event", "generate_lead", { method: "whatsapp", cta_position: "webmcp", page_path: location.pathname });
        return Promise.resolve(ok({ whatsapp_url: url, mensaje: texto, abierto: abierto, nota: "La persona tiene que tocar Enviar en WhatsApp." }));
      }
    }
  ];

  try {
    if (typeof mc.registerTool === "function") {
      tools.forEach(function (t) { try { mc.registerTool(t); } catch (e) {} });
    } else if (typeof mc.provideContext === "function") {
      mc.provideContext({ tools: tools });
    }
  } catch (e) {}
})();
