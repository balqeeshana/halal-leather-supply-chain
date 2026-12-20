export enum Role {
  None = 0,
  Producer = 1,
  JAKIM = 2,
  Distributor = 3,
  Retailer = 4,
}

export enum HalalStatus {
  Pending = 0,
  Certified = 1,
}

export enum SupplyStatus {
  Created = 0,
  InTransit = 1,
  AtRetailer = 2,
}

export const ROLE_LABELS: Record<Role, string> = {
  [Role.None]: "Consumer / Unassigned",
  [Role.Producer]: "Producer",
  [Role.JAKIM]: "Halal Authority (JAKIM)",
  [Role.Distributor]: "Distributor",
  [Role.Retailer]: "Retailer",
};

export const HALAL_STATUS_LABELS: Record<HalalStatus, string> = {
  [HalalStatus.Pending]: "Pending Certification",
  [HalalStatus.Certified]: "Halal Certified",
};

export const SUPPLY_STATUS_LABELS: Record<SupplyStatus, string> = {
  [SupplyStatus.Created]: "Created",
  [SupplyStatus.InTransit]: "In Transit",
  [SupplyStatus.AtRetailer]: "At Retailer",
};

export interface LeatherBatch {
  batchId: string;
  productDetails: string;
  currentCustodian: string;
  halalStatus: HalalStatus;
  certificateRefId: string;
  documentIpfsHash: string;
  supplyStatus: SupplyStatus;
  exists: boolean;
  createdAt: number;
  updatedAt: number;
}

export type SupplyChainEventType =
  | "BatchCreated"
  | "DocumentHashRecorded"
  | "HalalCertified"
  | "CustodyTransferred"
  | "StatusUpdated";

export interface SupplyChainEvent {
  type: SupplyChainEventType;
  batchId: string;
  timestamp: number;
  blockNumber: number;
  txHash: string;
  summary: string;
  actor: string;
  details: Record<string, string>;
}

export interface AssignedRoleEntry {
  address: string;
  role: Role;
  assignedBy: string;
  timestamp: number;
  txHash: string;
}

export type NetworkKey = "sepolia" | "localhost";

export interface NetworkConfig {
  key: NetworkKey;
  name: string;
  chainId: number;
  chainIdHex: string;
  rpcUrls: string[];
  explorerTxBase?: string;
  explorerAddressBase?: string;
  nativeCurrency: {
    name: string;
    symbol: string;
    decimals: number;
  };
}

export type TabKey =
  | "consumer"
  | "explorer"
  | "admin"
  | "producer"
  | "jakim"
  | "distributor"
  | "retailer";
