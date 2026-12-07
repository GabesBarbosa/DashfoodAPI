import * as orderRepo from '../repositories/order.repository';
import * as customerRepo from '../repositories/customer.repository';
import { sendTextMessage } from './whatsapp.service';
import { getBusinessContext } from '../database/businessContext';
import { CreateOrderDTO } from '../dtos/order.dto';
import logger from '../utils/logger';
import { broadcast } from './notification.service';
import { HttpError } from '../utils/errors';
import * as v from '../utils/validate';

export const ORDER_STATUSES = ['RECEIVED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'] as const;

/** Valida e limpa o corpo de criação/edição de pedido. Preços nunca vêm do cliente. */
export function normalizeOrderInput(data: any): CreateOrderDTO {
  const body = data ?? {};
  if (!Array.isArray(body.items) || body.items.length === 0) {
    throw new HttpError('O pedido precisa ter pelo menos um item.');
  }
  if (body.items.length > 100) throw new HttpError('Pedido com itens demais.');
  const items = body.items.map((it: any) => {
    if (!it || typeof it.productId !== 'string' || !it.productId) throw new HttpError('Item sem produto.');
    const variations = Array.isArray(it.variations)
      ? it.variations.filter((x: any) => x && typeof x.variationId === 'string').map((x: any) => ({ variationId: x.variationId }))
      : undefined;
    return { productId: it.productId, quantity: v.integer(it.quantity, 'Quantidade', 1, 999), variations };
  });
  const tableNumber = body.tableNumber === undefined || body.tableNumber === null || body.tableNumber === ''
    ? undefined : v.integer(body.tableNumber, 'Número da mesa', 1, 9999);
  return {
    customerId: body.customerId || null,
    items,
    paymentMethod: v.optionalText(body.paymentMethod, 'Forma de pagamento', 50),
    deliveryAddress: v.optionalText(body.deliveryAddress, 'Endereço de entrega', 500),
    notes: v.optionalText(body.notes, 'Observações', 1000),
    deliveryFee: v.optionalMoney(body.deliveryFee, 'Taxa de entrega') ?? 0,
    channel: v.optionalText(body.channel, 'Canal', 30),
    tableNumber,
  };
}

async function assertCustomer(customerId: string | null) {
  if (!customerId) return null;
  const customer = await customerRepo.findCustomerById(customerId);
  if (!customer) throw new HttpError('Cliente não encontrado.');
  return customer;
}

export const createOrder = async (input: CreateOrderDTO) => {
  const data = normalizeOrderInput(input);
  const customer = await assertCustomer(data.customerId);

  const order = await orderRepo.createOrder(data);

  try {
    const { businessId } = getBusinessContext()!;
    broadcast('new-order', {
      id: order.id,
      customerName: customer?.name ?? (data.tableNumber ? `Mesa ${data.tableNumber}` : 'Cliente'),
      total: order.total,
      itemCount: order.items ? order.items.reduce((s: number, it: any) => s + it.quantity, 0) : 0,
      channel: data.channel || 'web',
      tableNumber: data.tableNumber ?? null,
    }, businessId);
  } catch (err) {
    logger.warn('[Notification] failed to broadcast new-order: ' + (err as Error).message);
  }

  return order;
};

export const getAllOrders = async () => {
  return orderRepo.findAllOrders();
};

export const getOrdersForCustomer = async (customerId: string) => {
  return orderRepo.findOrdersByCustomer(customerId);
};

export const setOrderStatus = async (orderId: number, status: string) => {
  v.oneOf(status, ORDER_STATUSES, 'Status');
  const updated = await orderRepo.updateOrderStatus(orderId, status);
  if (!updated) return updated;

  notifyCustomerStatusChange(orderId, status).catch((err) => {
    logger.warn(`[WhatsApp] Falha ao notificar pedido ${orderId}: ${err.message}`);
  });

  return updated;
};

async function notifyCustomerStatusChange(orderId: number, status: string): Promise<void> {
  const statusMessages: Record<string, string> = {
    PREPARING: '👨‍🍳 Seu pedido está sendo *preparado*! Em breve estará pronto.',
    OUT_FOR_DELIVERY: '🛵 Seu pedido *saiu para entrega*! Fique atento!',
    DELIVERED: '✅ Seu pedido foi *entregue*! Obrigado pela preferência!',
  };

  const msg = statusMessages[status];
  if (!msg) return;

  const order = await orderRepo.findOrderById(orderId);
  if (!order?.customerId) {
    logger.warn(`[WhatsApp] Pedido #${orderId} sem customerId — sem notificação.`);
    return;
  }

  const customer = await customerRepo.findCustomerById(order.customerId);
  if (!customer?.phone) return;

  let text = `🍽️ *Pedido #${orderId}*\n\n${msg}`;

  if (status === 'DELIVERED') {
    text += '\n\n' + buildReceiptText(order, customer.name);
  }

  const ctx = getBusinessContext();
  if (!ctx) return;
  await sendTextMessage(ctx.businessId, customer.phone, text);
  logger.info(`[WhatsApp] Notificação enviada: pedido #${orderId} → ${customer.phone}`);
}

function formatBrl(value: number): string {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function buildReceiptText(order: any, customerName: string): string {
  const lines: string[] = [];
  lines.push('─────────────────');
  lines.push('📋 *NOTA DO PEDIDO*');
  lines.push('─────────────────');
  lines.push('');

  const date = order.createdAt ? new Date(order.createdAt).toLocaleString('pt-BR') : '';
  if (date) lines.push(`📅 ${date}`);
  lines.push(`👤 ${customerName}`);
  if (order.deliveryAddress) lines.push(`📍 ${order.deliveryAddress}`);
  if (order.paymentMethod) {
    const paymentLabels: Record<string, string> = {
      CASH: 'Dinheiro', CREDIT: 'Crédito', DEBIT: 'Débito', PIX: 'PIX'
    };
    lines.push(`💳 ${paymentLabels[order.paymentMethod] || order.paymentMethod}`);
  }
  if (order.notes) lines.push(`📝 ${order.notes}`);

  lines.push('');
  lines.push('─────────────────');

  if (order.items?.length) {
    for (const item of order.items) {
      const name = item.productName || 'Produto';
      const qty = item.quantity;
      const price = parseFloat(item.finalPrice) || 0;
      lines.push(`${qty}x ${name}  ${formatBrl(qty * price)}`);
      if (item.variations?.length) {
        for (const v of item.variations) {
          lines.push(`   + ${v.variationName}`);
        }
      }
    }
  }

  if (order.deliveryFee && parseFloat(order.deliveryFee) > 0) {
    lines.push(`🚚 Taxa de entrega  ${formatBrl(parseFloat(order.deliveryFee))}`);
  }

  lines.push('─────────────────');
  lines.push(`*TOTAL: ${formatBrl(parseFloat(order.total))}*`);
  lines.push('─────────────────');
  lines.push('');
  lines.push('Obrigado pela preferência! ❤️');

  return lines.join('\n');
}

export const getOrderById = async (orderId: number) => {
  return orderRepo.findOrderById(orderId);
};

export const deleteOrder = async (orderId: number) => {
  return orderRepo.deleteOrder(orderId);
};

export const updateOrder = async (orderId: number, input: CreateOrderDTO) => {
  const data = normalizeOrderInput(input);
  await assertCustomer(data.customerId);
  return orderRepo.updateOrder(orderId, data);
};
