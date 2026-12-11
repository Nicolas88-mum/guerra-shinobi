// Funções compartilhadas pelo servidor: senha do Mestre, "crachá" (token) e checagens.
import crypto from "node:crypto";

const DURACAO_MS = 12 * 60 * 60 * 1000; // o crachá do Mestre vale 12 horas

// A senha NÃO fica no código: ela vem da variável MESTRE_SENHA configurada na Vercel.
export function segredo() {
  return (process.env.MESTRE_SENHA || "").trim() || "quadro-naruto-sem-senha"; // sem senha configurada, usa um valor fixo só para assinar o crachá
  // (a variável MESTRE_SENHA agora é opcional)
  // // tira espaços/quebras de linha coladas sem querer
}

function assinar(texto) {
  return crypto.createHmac("sha256", segredo()).update(texto).digest("hex");
}

export function senhaCorreta(tentativa) {
  if (!segredo() || typeof tentativa !== "string") return false;
  const a = crypto.createHash("sha256").update(tentativa.trim()).digest();
  const b = crypto.createHash("sha256").update(segredo()).digest();
  return crypto.timingSafeEqual(a, b);
}

export function criarToken() {
  const exp = String(Date.now() + DURACAO_MS);
  return exp + "." + assinar(exp);
}

export function tokenValido(token) {
  if (!segredo() || typeof token !== "string") return false;
  const [exp, sig] = token.split(".");
  if (!exp || !sig || !(Number(exp) > Date.now())) return false;
  const esperado = assinar(exp);
  if (sig.length !== esperado.length) return false;
  return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(esperado));
}

// Para as rotas que só o Mestre pode usar. Devolve false (e já responde) se não for o Mestre.
export function exigirMestre(req, res) {
  if (!segredo()) {
    res.status(503).json({ erro: "A senha do Mestre ainda não foi configurada na Vercel (MESTRE_SENHA)." });
    return false;
  }
  if (!tokenValido(req.headers["x-mestre-token"])) {
    res.status(401).json({ erro: "Sessão de Mestre inválida ou expirada. Entre de novo." });
    return false;
  }
  return true;
}

// O armazenamento de imagens (Vercel Blob) está ligado a este projeto?
export function blobConfigurado() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN || (process.env.BLOB_STORE_ID && process.env.VERCEL_OIDC_TOKEN));
}

// Só aceitamos endereços do próprio armazenamento da Vercel, dentro da pasta "imagens/".
export function urlDeImagemValida(url) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.hostname.endsWith("blob.vercel-storage.com") && u.pathname.startsWith("/imagens/");
  } catch (e) {
    return false;
  }
}

// Conferem os primeiros bytes do arquivo, para só aceitar imagens de verdade.
export function tipoPeloConteudo(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return { tipo: "image/png", ext: "png" };
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { tipo: "image/jpeg", ext: "jpg" };
  if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return { tipo: "image/webp", ext: "webp" };
  if (buf.toString("ascii", 0, 4) === "GIF8") return { tipo: "image/gif", ext: "gif" };
  return null;
}

export async function lerCorpoBinario(req) {
  if (Buffer.isBuffer(req.body)) return req.body;
  const partes = [];
  for await (const p of req) partes.push(p);
  return Buffer.concat(partes);
}

export const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
