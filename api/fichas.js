// GET  /api/fichas  -> { fichas }  (qualquer pessoa vê as fichas)
// POST /api/fichas  { tela, attrs, pontos? }  -> salva a ficha de uma tela
//   - qualquer pessoa pode distribuir os pontos (attrs), desde que não passe do total
//   - só o Mestre pode mudar o total de pontos (pontos)
import { put, list, del } from "@vercel/blob";
import { tokenValido, blobConfigurado } from "../lib/mestre.js";

const PASTA = "fichas/";
const TELAS = ["tela-2-1", "tela-2-2", "tela-2-3", "tela-2-4"];
const BASE = 8, MAXIMO = 100, TOTAL_MAX = 999;

const maxVida = (a) => a[0] + a[2];   // vida máxima = Força + Constituição (sem o bônus)
const maxChakra = (a) => a[0] + a[2] + a[4];   // chakra máximo = Força + Constituição + Inteligência (sem o bônus)
const padrao = () => ({ pontos: 0, attrs: [BASE, BASE, BASE, BASE, BASE, BASE], vida: BASE * 2, chakra: BASE * 3 });
const tudoPadrao = () => Object.fromEntries(TELAS.map((t) => [t, padrao()]));

function limpar(f) {
  const ok = f && Number.isInteger(f.pontos) && f.pontos >= 0 && f.pontos <= TOTAL_MAX &&
    Array.isArray(f.attrs) && f.attrs.length === 6 && f.attrs.every((n) => Number.isInteger(n) && n >= BASE && n <= MAXIMO);
  if (!ok) return padrao();
  const max = maxVida(f.attrs);
  const vida = Number.isInteger(f.vida) ? Math.min(max, Math.max(0, f.vida)) : max;
  const maxK = maxChakra(f.attrs);
  const chakra = Number.isInteger(f.chakra) ? Math.min(maxK, Math.max(0, f.chakra)) : maxK;
  return { pontos: f.pontos, attrs: f.attrs, vida, chakra };
}
const gasto = (f) => f.attrs.reduce((s, n) => s + (n - BASE), 0);

async function lerTudo() {
  const { blobs } = await list({ prefix: PASTA, limit: 100 });
  const ordenadas = [...blobs].sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt));
  const fichas = tudoPadrao();
  if (ordenadas.length) {
    const r = await fetch(ordenadas[0].url, { cache: "no-store" });
    if (r.ok) {
      const d = await r.json();
      for (const t of TELAS) if (d && d.fichas && d.fichas[t]) fichas[t] = limpar(d.fichas[t]);
    }
  }
  return { fichas, todas: ordenadas };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method === "GET") {
    if (!blobConfigurado()) return res.status(200).json({ fichas: tudoPadrao(), aviso: "blob-nao-configurado" });
    try {
      const { fichas } = await lerTudo();
      return res.status(200).json({ fichas });
    } catch (e) {
      return res.status(200).json({ fichas: tudoPadrao(), aviso: "erro-ao-ler" });
    }
  }

  if (req.method === "POST") {
    if (!blobConfigurado()) return res.status(503).json({ erro: "O armazenamento (Vercel Blob) ainda não foi ligado ao projeto." });
    const cab = req.headers["x-mestre-token"];
    let mestre = false;
    if (cab) {
      if (!tokenValido(cab)) return res.status(401).json({ erro: "Sessão de Mestre expirada. Entre de novo." });
      mestre = true;
    }
    const b = req.body && typeof req.body === "object" ? req.body : {};
    if (!TELAS.includes(b.tela)) return res.status(400).json({ erro: "Ficha inválida." });

    try {
      const { fichas, todas } = await lerTudo();
      const atual = fichas[b.tela];
      const nova = { pontos: atual.pontos, attrs: atual.attrs, vida: atual.vida, chakra: atual.chakra };
      if (mestre && b.pontos !== undefined) nova.pontos = b.pontos;      // só o Mestre muda o total
      if (b.attrs !== undefined) {
        if (!Array.isArray(b.attrs) || b.attrs.length !== 6) return res.status(400).json({ erro: "Atributos inválidos." });
        const maxAntes = maxVida(atual.attrs), maxAntesK = maxChakra(atual.attrs);
        nova.attrs = b.attrs;
        const maxNovo = maxVida(nova.attrs);                              // vida cheia continua cheia quando o máximo muda
        nova.vida = atual.vida >= maxAntes ? maxNovo : Math.min(atual.vida, maxNovo);
        const maxNovoK = maxChakra(nova.attrs);
        nova.chakra = atual.chakra >= maxAntesK ? maxNovoK : Math.min(atual.chakra, maxNovoK);
      }
      if (mestre && b.vida !== undefined) nova.vida = b.vida;            // só o Mestre muda a vida
      if (mestre && b.chakra !== undefined) nova.chakra = b.chakra;      // e o chakra
      const valida = limpar(nova);
      if (valida.vida !== nova.vida || valida.chakra !== nova.chakra || valida.pontos !== nova.pontos || valida.attrs.some((n, i) => n !== nova.attrs[i]) || gasto(valida) > valida.pontos) {
        return res.status(409).json({ erro: "Esses valores não são permitidos agora.", ficha: atual });
      }
      fichas[b.tela] = valida;
      await put(PASTA + "versao.json", JSON.stringify({ fichas }), {
        access: "public", addRandomSuffix: true, contentType: "application/json", cacheControlMaxAge: 60,
      });
      if (todas.length) await del(todas.map((x) => x.url));
      return res.status(200).json({ ok: true, ficha: valida });
    } catch (e) {
      return res.status(500).json({ erro: "Não foi possível salvar agora." });
    }
  }

  return res.status(405).json({ erro: "Método não permitido." });
}
