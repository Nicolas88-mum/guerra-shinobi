// POST /api/upload  (corpo = o arquivo da imagem)  ->  { url }   (só o Mestre)
import { put } from "@vercel/blob";
import { exigirMestre, blobConfigurado, lerCorpoBinario, tipoPeloConteudo } from "../lib/mestre.js";

const LIMITE = 4 * 1000 * 1000; // a Vercel aceita ~4,5 MB por envio; o site já reduz a imagem antes

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ erro: "Método não permitido." });
  if (!exigirMestre(req, res)) return;
  if (!blobConfigurado()) {
    return res.status(503).json({ erro: "O armazenamento de imagens (Vercel Blob) ainda não foi ligado ao projeto." });
  }

  let corpo;
  try {
    corpo = await lerCorpoBinario(req);
  } catch (e) {
    return res.status(400).json({ erro: "Não foi possível ler o arquivo enviado." });
  }
  if (!corpo.length) return res.status(400).json({ erro: "Arquivo vazio." });
  if (corpo.length > LIMITE) return res.status(413).json({ erro: "Imagem grande demais (máximo 4 MB)." });

  const tipo = tipoPeloConteudo(corpo);
  if (!tipo) return res.status(415).json({ erro: "Formato não aceito. Use PNG, JPG, WEBP ou GIF." });

  try {
    const blob = await put("imagens/img." + tipo.ext, corpo, {
      access: "public",
      addRandomSuffix: true,
      contentType: tipo.tipo,
      cacheControlMaxAge: 31536000, // a imagem nunca muda (cada envio tem endereço novo)
    });
    return res.status(200).json({ url: blob.url });
  } catch (e) {
    return res.status(500).json({ erro: "Não foi possível guardar a imagem agora." });
  }
}
