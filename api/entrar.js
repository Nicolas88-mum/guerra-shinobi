// POST /api/entrar  { senha }  ->  { token }   (o servidor confere a senha de verdade)
import { criarToken } from "../lib/mestre.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ erro: "Método não permitido." });
  // Sem senha: qualquer um que clique no botão recebe o crachá de Mestre.
  return res.status(200).json({ token: criarToken() });
}
