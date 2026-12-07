import { Request, Response, NextFunction } from 'express';
import * as orderService from '../services/order.service';

/** Id numérico do pedido, ou null (vira 404). */
function orderId(req: Request): number | null {
  const id = Number(req.params.id);
  return Number.isInteger(id) && id > 0 ? id : null;
}
const notFound = (res: Response) => res.status(404).json({ message: 'Pedido não encontrado' });

export const createOrder = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const order = await orderService.createOrder(req.body);
    res.status(201).json(order);
  } catch (err) {
    next(err);
  }
};

export const listOrders = async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const orders = await orderService.getAllOrders();
    res.json(orders);
  } catch (err) {
    next(err);
  }
};

export const getOrdersByCustomer = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const customerId = req.params.customerId;
    const orders = await orderService.getOrdersForCustomer(customerId);
    res.json(orders);
  } catch (err) {
    next(err);
  }
};

export const updateOrderStatus = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = orderId(req);
    if (!id) return notFound(res);
    const updated = await orderService.setOrderStatus(id, req.body?.status);
    if (!updated) return notFound(res);
    res.json(updated);
  } catch (err) {
    next(err);
  }
};

export const getOrder = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = orderId(req);
    const order = id ? await orderService.getOrderById(id) : null;
    if (!order) return notFound(res);
    res.json(order);
  } catch (err) {
    next(err);
  }
};

export const deleteOrder = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = orderId(req);
    const deleted = id ? await orderService.deleteOrder(id) : false;
    if (!deleted) return notFound(res);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
};

export const updateOrder = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = orderId(req);
    if (!id) return notFound(res);
    const updated = await orderService.updateOrder(id, req.body);
    if (!updated) return notFound(res);
    res.json(updated);
  } catch (err) {
    next(err);
  }
};
