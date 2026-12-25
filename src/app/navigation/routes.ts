export type RootTabParamList = {
  Dashboard: undefined;
  Fuel: undefined;
  Vehicles: undefined;
  Settings: undefined;
};

export type RootStackParamList = {
  Main: undefined;
  AddEntry: { vehicleId?: string; editEntryId?: string };
  EntryDetail: { entryId: string };
  AddVehicle: { editId?: string };
  ManageServiceTypes: undefined;
  ManagePaymentTypes: undefined;
  ImageViewer: { images: string[]; initialIndex: number };
  History: { vehicleId: string };
  VehicleDetail: { vehicleId: string };
  VehicleManagement: { vehicleId: string };
  VehicleServiceIntervals: { vehicleId: string };
  VehiclePaymentIntervals: { vehicleId: string };
  Documents: {
    vehicleId: string;
    ownerType: 'vehicle' | 'service' | 'cost';
    ownerId: string;
    title: string;
  };
  VehicleHistory: { vehicleId: string };
  VehicleCosts: { vehicleId: string };
  VehicleFuelHistory: { vehicleId: string };
  KmUpdates: { vehicleId: string };
  VehicleStats: { vehicleId: string };
  Timeline: { vehicleId: string };
  ExportPdf: undefined;
  NotificationSettings: undefined;
  FuelSettings: undefined;
  BackupSettings: undefined;
  OpenFuelReceipts: { vehicleId?: string; receiptId?: string };
};
