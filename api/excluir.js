// POST /api/excluir  { url }  -> apaga a imagem do armazenamento (só o Mestre)
import { del } from "@vercel/blob";
import { exigirMestre, blobConfigurado, urlDeImagemValida } from "../lib/mestre.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ erro: "Método não permitido." });
  if (!exigirMestre(req, res)) return;
  if (!blobConfigurado()) return res.status(503).json({ erro: "Armazenamento não configurado." });

  const url = req.body && req.body.url;
  if (!urlDeImagemValida(url)) return res.status(400).json({ erro: "Endereço de imagem inválido." });
  try {
    await del(url);
    return res.status(200).json({ ok: true });
  } catch (e) {
    return res.status(500).json({ erro: "Não foi possível excluir agora." });
  }
}
