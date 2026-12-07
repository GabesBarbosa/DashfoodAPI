import { HttpError } from './errors';

// Validações de entrada compartilhadas. Cada função devolve o valor já limpo
// ou lança HttpError 400 com uma mensagem que pode ir direto para a tela.

const MAX_MONEY = 100000;

export function requiredText(value: unknown, label: string, max = 200): string {
  if (typeof value !== 'string' || !value.trim()) throw new HttpError(`${label} é obrigatório.`);
  const v = value.trim();
  if (v.length > max) throw new HttpError(`${label} pode ter no máximo ${max} caracteres.`);
  return v;
}

export function optionalText(value: unknown, label: string, max = 500): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') throw new HttpError(`${label} inválido.`);
  const v = value.trim();
  if (v.length > max) throw new HttpError(`${label} pode ter no máximo ${max} caracteres.`);
  return v;
}

/** Valor em reais: número (ou texto numérico) entre 0 e 100.000, com 2 casas. */
export function money(value: unknown, label: string, { allowNegative = false } = {}): number {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value.replace(',', '.')) : value;
  if (typeof n !== 'number' || !Number.isFinite(n)) throw new HttpError(`${label} deve ser um número.`);
  if (!allowNegative && n < 0) throw new HttpError(`${label} não pode ser negativo.`);
  if (Math.abs(n) > MAX_MONEY) throw new HttpError(`${label} está fora do limite permitido.`);
  return Math.round(n * 100) / 100;
}

export function optionalMoney(value: unknown, label: string): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  return money(value, label);
}

/** Inteiro dentro do intervalo. */
export function integer(value: unknown, label: string, min: number, max: number): number {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isInteger(n)) throw new HttpError(`${label} deve ser um número inteiro.`);
  if (n < min || n > max) throw new HttpError(`${label} deve estar entre ${min} e ${max}.`);
  return n;
}

/** Estoque: null/'' desliga o controle; senão inteiro >= 0. */
export function stock(value: unknown): number | null {
  if (value === null || value === '') return null;
  return integer(value, 'Estoque', 0, 1_000_000);
}

/** Telefone brasileiro: 10 ou 11 dígitos (com ou sem 55 na frente). */
export function phone(value: unknown, label = 'Telefone'): string {
  if (typeof value !== 'string' && typeof value !== 'number') throw new HttpError(`${label} é obrigatório.`);
  const digits = String(value).replace(/\D/g, '');
  const local = digits.startsWith('55') && digits.length > 11 ? digits.slice(2) : digits;
  if (local.length < 10 || local.length > 11) throw new HttpError(`${label} inválido. Use DDD + número.`);
  return local;
}

export function email(value: unknown): string {
  if (typeof value !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) {
    throw new HttpError('E-mail inválido.');
  }
  return value.trim().toLowerCase();
}

export const MIN_PASSWORD = 8;

export function password(value: unknown, label = 'A senha'): string {
  if (typeof value !== 'string' || value.length < MIN_PASSWORD) {
    throw new HttpError(`${label} deve ter pelo menos ${MIN_PASSWORD} caracteres.`);
  }
  if (value.length > 128) throw new HttpError(`${label} é longa demais.`);
  return value;
}

export function oneOf<T extends string>(value: unknown, allowed: readonly T[], label: string): T {
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    throw new HttpError(`${label} inválido.`);
  }
  return value as T;
}
