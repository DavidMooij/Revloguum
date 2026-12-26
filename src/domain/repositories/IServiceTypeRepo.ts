import type { ServiceType, CreateServiceTypeInput } from '../entities/ServiceType';

export class ServiceTypeInUseError extends Error {
  constructor() {
    super('SERVICE_TYPE_IN_USE');
    this.name = 'ServiceTypeInUseError';
  }
}

export interface IServiceTypeRepo {
  getAll(): Promise<ServiceType[]>;
  getById(id: string): Promise<ServiceType | null>;
  insert(input: CreateServiceTypeInput): Promise<ServiceType>;
  update(id: string, name: string, icon: string): Promise<void>;
  delete(id: string): Promise<void>;
}
