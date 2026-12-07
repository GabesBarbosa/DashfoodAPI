import * as productRepo from '../repositories/product.repository';
import { CreateProductDTO, UpdateProductDTO, StockAdjustmentDTO, CreateVariationDTO, UpdateVariationDTO } from '../dtos/product.dto';
import { HttpError } from '../utils/errors';
import * as v from '../utils/validate';

const VARIATION_TYPES = ['size', 'addon', 'removal', 'custom'] as const;
const MAX_IMAGE_CHARS = 3_000_000; // ~2 MB de imagem em base64

function cleanImage(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  if (typeof value !== 'string' || !value.startsWith('data:image/')) throw new HttpError('Imagem inválida.');
  if (value.length > MAX_IMAGE_CHARS) throw new HttpError('Imagem muito grande. Use uma imagem de até 2 MB.');
  return value;
}

export const listProducts = async () => productRepo.getAllProducts();

export const getProduct = async (id: string) => productRepo.getProductById(id);

export const createProduct = async (data: CreateProductDTO) => {
  const body: any = data ?? {};
  return productRepo.createProduct({
    name: v.requiredText(body.name, 'Nome do produto', 150),
    description: v.optionalText(body.description, 'Descrição', 1000),
    price: v.money(body.price, 'Preço'),
    category: v.optionalText(body.category, 'Categoria', 100),
    imageBase64: cleanImage(body.imageBase64),
    stockQuantity: body.stockQuantity === undefined ? null : v.stock(body.stockQuantity),
  });
};

export const updateProduct = async (id: string, data: UpdateProductDTO) => {
  const body: any = data ?? {};
  return productRepo.updateProduct(id, {
    name: body.name === undefined ? undefined : v.requiredText(body.name, 'Nome do produto', 150),
    description: body.description === undefined ? undefined : (v.optionalText(body.description, 'Descrição', 1000) ?? ''),
    price: body.price === undefined ? undefined : v.money(body.price, 'Preço'),
    category: body.category === undefined ? undefined : v.optionalText(body.category, 'Categoria', 100),
    imageBase64: cleanImage(body.imageBase64),
    stockQuantity: body.stockQuantity === undefined ? undefined : v.stock(body.stockQuantity),
  });
};

export const deleteProduct = async (id: string) => productRepo.deleteProduct(id);

/**
 * Ajusta o estoque de um produto: `delta` soma/subtrai, `stockQuantity` define o
 * valor absoluto (null desliga o controle e o produto volta a ser sempre disponível).
 */
export const updateStock = async (id: string, data: StockAdjustmentDTO) => {
  const product = await productRepo.getProductById(id);
  if (!product) return null;
  const body: any = data ?? {};

  if (body.delta !== undefined && body.delta !== 0) {
    const delta = v.integer(body.delta, 'Ajuste de estoque', -1_000_000, 1_000_000);
    if (product.stockQuantity === null) {
      throw new HttpError('Produto não controla estoque. Defina uma quantidade inicial antes de ajustar.');
    }
    return productRepo.adjustStock(id, delta);
  }

  if (body.stockQuantity !== undefined) {
    return productRepo.setStock(id, v.stock(body.stockQuantity));
  }

  throw new HttpError('Informe "stockQuantity" ou "delta".');
};

export const listLowStock = async (threshold = 0) =>
  productRepo.getLowStockProducts(Number.isFinite(threshold) && threshold >= 0 ? threshold : 0);

export const listVariations = async (productId: string) => productRepo.getVariationsByProduct(productId);

export const createVariation = async (productId: string, data: CreateVariationDTO) => {
  const body: any = data ?? {};
  return productRepo.createVariation(productId, {
    name: v.requiredText(body.name, 'Nome da variação', 100),
    type: v.oneOf(body.type, VARIATION_TYPES, 'Tipo da variação'),
    priceModifier: v.money(body.priceModifier ?? 0, 'Valor da variação', { allowNegative: true }),
  });
};

export const updateVariation = async (variationId: string, data: UpdateVariationDTO) => {
  const body: any = data ?? {};
  return productRepo.updateVariation(variationId, {
    name: body.name === undefined ? undefined : v.requiredText(body.name, 'Nome da variação', 100),
    type: body.type === undefined ? undefined : v.oneOf(body.type, VARIATION_TYPES, 'Tipo da variação'),
    priceModifier: body.priceModifier === undefined ? undefined : v.money(body.priceModifier, 'Valor da variação', { allowNegative: true }),
  });
};

export const deleteVariation = async (variationId: string) => productRepo.deleteVariation(variationId);
