import { Request, Response, NextFunction } from 'express';

/**
 * Erros com status 4xx (HttpError e afins) vão com a mensagem para a tela.
 * Qualquer outro erro vira 500 com mensagem genérica — o detalhe técnico
 * (SQL, stack) fica só no log do servidor.
 */
export default function errorHandler(err: any, req: Request, res: Response, _next: NextFunction) {
  // JSON malformado no corpo da requisição
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ message: 'Requisição inválida.' });
  }
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ message: 'Conteúdo grande demais. Use uma imagem menor.' });
  }

  const status = Number(err?.status) || 500;
  if (status >= 400 && status < 500) {
    return res.status(status).json({ message: err.message || 'Requisição inválida.', ...(err.code ? { code: err.code } : {}) });
  }

  console.error(`[Erro] ${req.method} ${req.originalUrl}:`, err);
  res.status(500).json({ message: 'Erro interno. Tente novamente em instantes.' });
}
