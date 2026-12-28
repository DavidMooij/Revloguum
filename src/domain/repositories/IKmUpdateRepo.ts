import type { KmUpdate, CreateKmUpdateInput, UpdateKmUpdateInput } from '../entities/KmUpdate';

export interface IKmUpdateRepo {
  getById(id: string): Promise<KmUpdate | null>;
  fetchForVehicle(vehicleId: string): Promise<KmUpdate[]>;
  insert(input: CreateKmUpdateInput): Promise<KmUpdate>;
  update(id: string, input: UpdateKmUpdateInput): Promise<void>;
  delete(id: string): Promise<void>;
}
