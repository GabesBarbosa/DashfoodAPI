import mysql from 'mysql2/promise';
import { getPool } from '../database/mysqlClient';
import { getBusinessContext } from '../database/businessContext';
import { CreateProductDTO, UpdateProductDTO, CreateVariationDTO, UpdateVariationDTO } from '../dtos/product.dto';
import { v4 as uuidv4 } from 'uuid';
import { OutOfStockError } from '../utils/errors';

// Produtos e variações excluídos ficam com deletedAt preenchido (exclusão suave):
// somem do painel e do cardápio, mas pedidos antigos continuam mostrando o nome.

export const getAllProducts = async () => {
  const { businessId } = getBusinessContext()!;
  const pool = getPool();
  const [rows] = await pool.query<any[]>(
    'SELECT * FROM Products WHERE businessId = ? AND deletedAt IS NULL ORDER BY createdAt DESC',
    [businessId]
  );
  return rows;
};

export const getProductById = async (id: string) => {
  const { businessId } = getBusinessContext()!;
  const pool = getPool();
  const [rows] = await pool.query<any[]>(
    'SELECT * FROM Products WHERE id = ? AND businessId = ? AND deletedAt IS NULL',
    [id, businessId]
  );
  return rows[0];
};

export const createProduct = async (data: CreateProductDTO) => {
  const { businessId } = getBusinessContext()!;
  const pool = getPool();
  const id = uuidv4();
  await pool.query(
    'INSERT INTO Products (id, businessId, name, description, price, category, imageBase64, stockQuantity) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [id, businessId, data.name, data.description || null, data.price, data.category || 'geral',
     data.imageBase64 ?? null, data.stockQuantity ?? null]
  );
  return getProductById(id);
};

/** Atualiza só os campos enviados. Devolve undefined se o produto não for deste negócio. */
export const updateProduct = async (id: string, data: UpdateProductDTO) => {
  const { businessId } = getBusinessContext()!;
  const pool = getPool();
  const sets: string[] = [];
  const params: any[] = [];

  if (data.name !== undefined) { sets.push('name = ?'); params.push(data.name); }
  if (data.description !== undefined) { sets.push('description = ?'); params.push(data.description || null); }
  if (data.price !== undefined) { sets.push('price = ?'); params.push(data.price); }
  if (data.category !== undefined) { sets.push('category = ?'); params.push(data.category || 'geral'); }
  if (data.imageBase64 !== undefined) { sets.push('imageBase64 = ?'); params.push(data.imageBase64 ?? null); }
  if (data.stockQuantity !== undefined) { sets.push('stockQuantity = ?'); params.push(data.stockQuantity); }

  if (sets.length) {
    await pool.query(
      `UPDATE Products SET ${sets.join(', ')} WHERE id = ? AND businessId = ? AND deletedAt IS NULL`,
      [...params, id, businessId]
    );
  }
  return getProductById(id);
};

/** Exclusão suave do produto e das variações dele. Devolve false se não era deste negócio. */
export const deleteProduct = async (id: string): Promise<boolean> => {
  const { businessId } = getBusinessContext()!;
  const pool = getPool();
  const [res] = await pool.query(
    'UPDATE Products SET deletedAt = UTC_TIMESTAMP() WHERE id = ? AND businessId = ? AND deletedAt IS NULL',
    [id, businessId]
  );
  if ((res as any).affectedRows === 0) return false;
  await pool.query(
    'UPDATE ProductVariations SET deletedAt = UTC_TIMESTAMP() WHERE productId = ? AND businessId = ? AND deletedAt IS NULL',
    [id, businessId]
  );
  return true;
};

// ---- Stock ----
//
// Regra: stockQuantity NULL significa "sem controle de estoque" — o produto nunca
// esgota. Qualquer valor numérico é controlado e nunca fica negativo.

/** Define a quantidade absoluta em estoque (null desliga o controle para o produto). */
export const setStock = async (id: string, stockQuantity: number | null) => {
  const { businessId } = getBusinessContext()!;
  const pool = getPool();
  await pool.query(
    'UPDATE Products SET stockQuantity = ? WHERE id = ? AND businessId = ? AND deletedAt IS NULL',
    [stockQuantity, id, businessId]
  );
  return getProductById(id);
};

/** Soma um delta ao estoque (entrada de mercadoria, correção). Sem efeito se não controlado. */
export const adjustStock = async (id: string, delta: number) => {
  const { businessId } = getBusinessContext()!;
  const pool = getPool();
  await pool.query(
    `UPDATE Products SET stockQuantity = GREATEST(0, stockQuantity + ?)
     WHERE id = ? AND businessId = ? AND stockQuantity IS NOT NULL AND deletedAt IS NULL`,
    [Math.trunc(delta), id, businessId]
  );
  return getProductById(id);
};

/**
 * Dá baixa no estoque dentro da transação do pedido.
 * O UPDATE condicional garante atomicidade: dois pedidos simultâneos não furam o estoque.
 * Lança OutOfStockError quando o produto é controlado e não há saldo.
 */
export const decrementStock = async (
  conn: mysql.PoolConnection,
  productId: string,
  quantity: number
): Promise<void> => {
  const [res] = await conn.query(
    `UPDATE Products SET stockQuantity = stockQuantity - ?
     WHERE id = ? AND stockQuantity IS NOT NULL AND stockQuantity >= ?`,
    [quantity, productId, quantity]
  );

  if ((res as any).affectedRows > 0) return;

  // Nada atualizado: ou o produto não controla estoque (ok), ou o saldo é insuficiente.
  const [rows] = await conn.query<any[]>(
    'SELECT name, stockQuantity FROM Products WHERE id = ?', [productId]
  );
  const product = rows[0];
  if (product && product.stockQuantity !== null) {
    throw new OutOfStockError(product.name, productId, Number(product.stockQuantity));
  }
};

/** Devolve unidades ao estoque (cancelamento, exclusão ou edição de pedido). */
export const incrementStock = async (
  conn: mysql.PoolConnection,
  productId: string,
  quantity: number
): Promise<void> => {
  await conn.query(
    `UPDATE Products SET stockQuantity = stockQuantity + ?
     WHERE id = ? AND stockQuantity IS NOT NULL`,
    [quantity, productId]
  );
};

/** Produtos controlados que chegaram ao fim (0) ou estão abaixo do limite informado. */
export const getLowStockProducts = async (threshold: number) => {
  const { businessId } = getBusinessContext()!;
  const pool = getPool();
  const [rows] = await pool.query<any[]>(
    `SELECT * FROM Products
     WHERE businessId = ? AND deletedAt IS NULL AND stockQuantity IS NOT NULL AND stockQuantity <= ?
     ORDER BY stockQuantity ASC, name ASC`,
    [businessId, threshold]
  );
  return rows;
};

// ---- Variations ----

export const getVariationsByProduct = async (productId: string) => {
  const { businessId } = getBusinessContext()!;
  const pool = getPool();
  const [rows] = await pool.query<any[]>(
    'SELECT * FROM ProductVariations WHERE productId = ? AND businessId = ? AND deletedAt IS NULL ORDER BY createdAt ASC',
    [productId, businessId]
  );
  return rows;
};

/** Todas as variações do negócio, pra anexar aos produtos do cardápio numa única query. */
export const getAllVariationsForBusiness = async () => {
  const { businessId } = getBusinessContext()!;
  const pool = getPool();
  const [rows] = await pool.query<any[]>(
    'SELECT * FROM ProductVariations WHERE businessId = ? AND deletedAt IS NULL ORDER BY createdAt ASC',
    [businessId]
  );
  return rows;
};

const getVariationById = async (variationId: string) => {
  const { businessId } = getBusinessContext()!;
  const pool = getPool();
  const [rows] = await pool.query<any[]>(
    'SELECT * FROM ProductVariations WHERE id = ? AND businessId = ? AND deletedAt IS NULL',
    [variationId, businessId]
  );
  return rows[0];
};

/** Cria a variação. Devolve undefined se o produto não existir neste negócio. */
export const createVariation = async (productId: string, data: CreateVariationDTO) => {
  const { businessId } = getBusinessContext()!;
  const product = await getProductById(productId);
  if (!product) return undefined;
  const pool = getPool();
  const id = uuidv4();
  await pool.query(
    'INSERT INTO ProductVariations (id, productId, businessId, name, type, priceModifier) VALUES (?, ?, ?, ?, ?, ?)',
    [id, productId, businessId, data.name, data.type, data.priceModifier]
  );
  return getVariationById(id);
};

export const updateVariation = async (variationId: string, data: UpdateVariationDTO) => {
  const { businessId } = getBusinessContext()!;
  const pool = getPool();
  await pool.query(
    `UPDATE ProductVariations SET
       name          = COALESCE(?, name),
       type          = COALESCE(?, type),
       priceModifier = COALESCE(?, priceModifier)
     WHERE id = ? AND businessId = ? AND deletedAt IS NULL`,
    [data.name ?? null, data.type ?? null, data.priceModifier ?? null, variationId, businessId]
  );
  return getVariationById(variationId);
};

/** Exclusão suave (pedidos antigos continuam referenciando a variação). */
export const deleteVariation = async (variationId: string): Promise<boolean> => {
  const { businessId } = getBusinessContext()!;
  const pool = getPool();
  const [res] = await pool.query(
    'UPDATE ProductVariations SET deletedAt = UTC_TIMESTAMP() WHERE id = ? AND businessId = ? AND deletedAt IS NULL',
    [variationId, businessId]
  );
  return (res as any).affectedRows > 0;
};
