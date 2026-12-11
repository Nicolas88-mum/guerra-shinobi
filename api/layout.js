// GET  /api/layout            -> { itens }  (qualquer pessoa pode ver as imagens)
// POST /api/layout { itens }  -> salva posições e tamanhos (só o Mestre)
import { put, list, del } from "@vercel/blob";
import { exigirMestre, blobConfigurado, urlDeImagemValida } from "../lib/mestre.js";

const PASTA = "layout/";

async function versaoMaisNova() {
  const { blobs } = await list({ prefix: PASTA, limit: 100 });
  if (!blobs.length) return { atual: null, todas: [] };
  const ordenadas = [...blobs].sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt));
  return { atual: ordenadas[0], todas: ordenadas };
}

const num = (v, min, max, padrao) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : padrao;
};

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method === "GET") {
    if (!blobConfigurado()) return res.status(200).json({ itens: [], aviso: "blob-nao-configurado" });
    try {
      const { atual } = await versaoMaisNova();
      if (!atual) return res.status(200).json({ itens: [] });
      const r = await fetch(atual.url, { cache: "no-store" });
      if (!r.ok) throw new Error("falha ao ler o layout");
      const dados = await r.json();
      return res.status(200).json({ itens: Array.isArray(dados.itens) ? dados.itens : [] });
    } catch (e) {
      return res.status(200).json({ itens: [], aviso: "erro-ao-ler" });
    }
  }

  if (req.method === "POST") {
    if (!exigirMestre(req, res)) return;
    if (!blobConfigurado()) {
      return res.status(503).json({ erro: "O armazenamento de imagens (Vercel Blob) ainda não foi ligado ao projeto." });
    }
    const bruto = req.body && Array.isArray(req.body.itens) ? req.body.itens : null;
    if (!bruto || bruto.length > 200) return res.status(400).json({ erro: "Lista de imagens inválida." });

    // Limpa e valida cada item (nunca confiamos no que veio do navegador)
    const itens = [];
    for (const it of bruto) {
      if (!it || typeof it.id !== "string" || typeof it.tela !== "string" || !urlDeImagemValida(it.src)) continue;
      itens.push({
        id: it.id.slice(0, 40),
        tela: it.tela.slice(0, 40),
        src: it.src,
        x: num(it.x, -100, 200, 10),
        y: num(it.y, -100, 200, 10),
        w: num(it.w, 1, 150, 25),
        ar: num(it.ar, 0.05, 20, 1),
      });
    }

    try {
      // Cada salvamento vira um arquivo novo (nunca fica "velho" no cache); depois apagamos os antigos.
      const { todas } = await versaoMaisNova();
      await put(PASTA + "versao.json", JSON.stringify({ itens }), {
        access: "public",
        addRandomSuffix: true,
        contentType: "application/json",
        cacheControlMaxAge: 60,
      });
      if (todas.length) await del(todas.map((b) => b.url));
      return res.status(200).json({ ok: true });
    } catch (e) {
      return res.status(500).json({ erro: "Não foi possível salvar agora." });
    }
  }

  return res.status(405).json({ erro: "Método não permitido." });
}
