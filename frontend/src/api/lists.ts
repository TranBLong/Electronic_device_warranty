import { api } from './client';
import { parsePaged } from '../components/Pagination';
import type { Product, ServiceCenter, User, RepairRequest } from '../types';

export async function getAllPages<T>(path: string, params: Record<string, unknown> = {}): Promise<T[]> {
  const items: T[] = [];
  let page = 1;
  let totalPages = 1;
  do {
    const { data } = await api.get(path, { params: { ...params, pageNumber: page, pageSize: 100 } });
    const result = parsePaged<T>(data, (item) => item as T);
    items.push(...result.items);
    totalPages = result.totalPages;
    page++;
  } while (page <= totalPages);
  return items;
}
export const getCenters = () => getAllPages<ServiceCenter>('/api/service-centers');
export const getProducts = () => getAllPages<Product>('/api/products');
export const getCustomers = () => getAllPages<User>('/api/users/customers');
export const getRepairRequests = () => getAllPages<RepairRequest>('/api/repair-requests');
