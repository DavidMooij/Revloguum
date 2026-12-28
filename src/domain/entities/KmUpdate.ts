export interface KmUpdate {
  id: string;
  vehicleId: string;
  dateTs: number;
  odometerKm: number;
  notes: string | null;
  createdAt: number;
  updatedAt: number;
}

export type CreateKmUpdateInput = Omit<KmUpdate, 'id' | 'createdAt' | 'updatedAt'>;

export type UpdateKmUpdateInput = Partial<Omit<KmUpdate, 'id' | 'vehicleId' | 'createdAt' | 'updatedAt'>>;
