import * as customerRepo from '../repositories/customer.repository';
import { CreateCustomerDTO, UpdateCustomerDTO } from '../dtos/customer.dto';
import { HttpError } from '../utils/errors';
import * as v from '../utils/validate';

/** Campos de endereço opcionais, limpos e com tamanho máximo. */
function address(body: any) {
  return {
    address: v.optionalText(body.address, 'Endereço', 500),
    cep: v.optionalText(body.cep, 'CEP', 9),
    street: v.optionalText(body.street, 'Rua', 200),
    number: v.optionalText(body.number, 'Número', 20),
    complement: v.optionalText(body.complement, 'Complemento', 200),
    neighborhood: v.optionalText(body.neighborhood, 'Bairro', 200),
    city: v.optionalText(body.city, 'Cidade', 100),
    uf: v.optionalText(body.uf, 'UF', 2)?.toUpperCase(),
    latitude: typeof body.latitude === 'number' ? body.latitude : undefined,
    longitude: typeof body.longitude === 'number' ? body.longitude : undefined,
  };
}

const DUPLICATE = 'Já existe um cliente cadastrado com esse telefone.';

export const createCustomer = async (data: CreateCustomerDTO) => {
  const body: any = data ?? {};
  const name = v.requiredText(body.name, 'Nome', 200);
  const phone = v.phone(body.phone);
  if (await customerRepo.findCustomerByPhone(phone)) throw new HttpError(DUPLICATE, 409);
  return customerRepo.createCustomer({ name, phone, ...address(body) });
};

export const searchCustomers = async (term: string) => {
  return customerRepo.findCustomersByNameOrPhone(term);
};

export const getCustomerById = async (id: string) => {
  return customerRepo.findCustomerById(id);
};

export const updateCustomer = async (id: string, data: UpdateCustomerDTO) => {
  const body: any = data ?? {};
  const name = body.name === undefined ? undefined : v.requiredText(body.name, 'Nome', 200);
  const phone = body.phone === undefined ? undefined : v.phone(body.phone);
  if (phone) {
    const other = await customerRepo.findCustomerByPhone(phone);
    if (other && other.id !== id) throw new HttpError(DUPLICATE, 409);
  }
  return customerRepo.updateCustomer(id, { name, phone, ...address(body) });
};

export const deleteCustomer = async (id: string) => {
  return customerRepo.deleteCustomer(id);
};
