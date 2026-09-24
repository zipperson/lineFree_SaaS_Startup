import { apiFetch } from './api';
import type { CatalogResource, OpeningHoursRow, Service } from './types';

// --- Services -------------------------------------------------------------

export function listServices(): Promise<Service[]> {
  return apiFetch<Service[]>('/catalog/services');
}

export function createService(body: {
  name: string;
  description?: string;
  durationMinutes?: number;
  price?: number;
}): Promise<Service> {
  return apiFetch<Service>('/catalog/services', { method: 'POST', body });
}

export function updateService(
  id: string,
  body: {
    name?: string;
    description?: string;
    durationMinutes?: number;
    price?: number;
  },
): Promise<Service> {
  return apiFetch<Service>(`/catalog/services/${id}`, {
    method: 'PATCH',
    body,
  });
}

export function deleteService(id: string): Promise<Service> {
  return apiFetch<Service>(`/catalog/services/${id}`, { method: 'DELETE' });
}

// --- Resources ------------------------------------------------------------

export function listCatalogResources(): Promise<CatalogResource[]> {
  return apiFetch<CatalogResource[]>('/catalog/resources');
}

export function createResource(body: {
  name: string;
  description?: string;
  slotMinutes?: number;
  capacity?: number;
  price?: number;
  openingHours?: OpeningHoursRow[];
}): Promise<CatalogResource> {
  return apiFetch<CatalogResource>('/catalog/resources', {
    method: 'POST',
    body,
  });
}

export function updateResource(
  id: string,
  body: {
    name?: string;
    description?: string;
    slotMinutes?: number;
    capacity?: number;
    price?: number;
    openingHours?: OpeningHoursRow[];
  },
): Promise<CatalogResource> {
  return apiFetch<CatalogResource>(`/catalog/resources/${id}`, {
    method: 'PATCH',
    body,
  });
}

export function deleteResource(id: string): Promise<CatalogResource> {
  return apiFetch<CatalogResource>(`/catalog/resources/${id}`, {
    method: 'DELETE',
  });
}
