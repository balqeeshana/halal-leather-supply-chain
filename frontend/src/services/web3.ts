import {
  BrowserProvider,
  Contract,
  JsonRpcProvider,
  ethers,
  type EventLog,
} from "ethers";
import deployment from "../contracts/deployment.json";
import {
  type AssignedRoleEntry,
  HalalStatus,
  type LeatherBatch,
  type NetworkConfig,
  type NetworkKey,
  Role,
  SUPPLY_STATUS_LABELS,
  type SupplyChainEvent,
  SupplyStatus,
} from "../types/supplyChain";

export const CONTRACT_ABI = deployment.abi;

export const NETWORKS: Record<NetworkKey, NetworkConfig> = {
  sepolia: {
    key: "sepolia",
    name: "Ethereum Sepolia Testnet",
    chainId: 11155111,
    chainIdHex: "0xaa36a7",
    rpcUrls: [
      ...(import.meta.env.VITE_SEPOLIA_RPC_URL
        ? [String(import.meta.env.VITE_SEPOLIA_RPC_URL)]
        : []),
      "https://ethereum-sepolia-rpc.publicnode.com",
      "https://sepolia.drpc.org",
      "https://1rpc.io/sepolia",
    ],
    explorerTxBase: "https://sepolia.etherscan.io/tx/",
    explorerAddressBase: "https://sepolia.etherscan.io/address/",
    nativeCurrency: {
      name: "SepoliaETH",
      symbol: "ETH",
      decimals: 18,
    },
  },
  localhost: {
    key: "localhost",
    name: "Hardhat Localhost (8545)",
    chainId: 31337,
    chainIdHex: "0x7a69",
    rpcUrls: ["http://127.0.0.1:8545"],
    nativeCurrency: {
      name: "Ether",
      symbol: "ETH",
      decimals: 18,
    },
  },
};

export function getInitialNetworkKey(): NetworkKey {
  const saved = localStorage.getItem("halal_target_network");
  if (saved === "sepolia" || saved === "localhost") {
    return saved;
  }
  const envNet = import.meta.env.VITE_TARGET_NETWORK;
  if (envNet === "localhost") return "localhost";
  if (envNet === "sepolia") return "sepolia";
  return deployment.chainId === 11155111 ? "sepolia" : "sepolia";
}

export function getInitialContractAddress(networkKey: NetworkKey): string {
  const saved = localStorage.getItem(`halal_contract_${networkKey}`);
  if (saved && ethers.isAddress(saved)) {
    return saved;
  }
  const envAddr = (import.meta.env.VITE_CONTRACT_ADDRESS || "").trim();
  if (envAddr && ethers.isAddress(envAddr)) {
    return envAddr;
  }
  if (
    deployment.contractAddress &&
    deployment.chainId === NETWORKS[networkKey].chainId &&
    ethers.isAddress(deployment.contractAddress)
  ) {
    return deployment.contractAddress;
  }
  return "";
}

export function getInitialDeployBlock(networkKey: NetworkKey): number {
  const envBlock = Number(import.meta.env.VITE_DEPLOY_BLOCK || 0);
  if (envBlock > 0) return envBlock;
  if (deployment.chainId === NETWORKS[networkKey].chainId) {
    return Number(deployment.deployedBlock || 0);
  }
  return 0;
}

export function getEthereumProvider(): ethers.Eip1193Provider | undefined {
  return (window as unknown as { ethereum?: ethers.Eip1193Provider }).ethereum;
}

/**
 * Creates a read-only JsonRpcProvider for wallet-free Consumer access,
 * trying configured RPC endpoints in order until one responds.
 */
export async function createReadOnlyProvider(
  networkKey: NetworkKey
): Promise<JsonRpcProvider> {
  const config = NETWORKS[networkKey];
  let lastError: unknown;

  for (const url of config.rpcUrls) {
    try {
      const provider = new JsonRpcProvider(url, config.chainId, {
        staticNetwork: true,
      });
      await provider.getBlockNumber();
      return provider;
    } catch (err) {
      lastError = err;
    }
  }

  throw new Error(
    `Unable to reach ${config.name} RPC. ${
      lastError instanceof Error ? lastError.message : "Check your connection."
    }`
  );
}

export async function verifyContractDeployed(
  provider: ethers.Provider,
  contractAddress: string
): Promise<boolean> {
  if (!ethers.isAddress(contractAddress)) return false;
  const code = await provider.getCode(contractAddress);
  return code !== "0x" && code !== "0x0";
}

export async function connectMetaMaskWallet(): Promise<{
  provider: BrowserProvider;
  address: string;
  chainId: number;
}> {
  const ethereum = getEthereumProvider();
  if (!ethereum) {
    throw new Error(
      "MetaMask was not detected in your browser. Please install MetaMask to perform stakeholder transactions (Consumers can still verify batches without a wallet)."
    );
  }

  const provider = new BrowserProvider(ethereum);
  await provider.send("eth_requestAccounts", []);
  const signer = await provider.getSigner();
  const network = await provider.getNetwork();

  return {
    provider,
    address: await signer.getAddress(),
    chainId: Number(network.chainId),
  };
}

export async function switchToNetwork(networkKey: NetworkKey): Promise<void> {
  const ethereum = getEthereumProvider();
  if (!ethereum) {
    throw new Error("MetaMask is not installed.");
  }
  const config = NETWORKS[networkKey];

  try {
    await ethereum.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: config.chainIdHex }],
    });
  } catch (err: unknown) {
    const code = (err as { code?: number })?.code;
    if (code === 4902) {
      await ethereum.request({
        method: "wallet_addEthereumChain",
        params: [
          {
            chainId: config.chainIdHex,
            chainName: config.name,
            rpcUrls: config.rpcUrls,
            nativeCurrency: config.nativeCurrency,
            ...(config.explorerTxBase
              ? { blockExplorerUrls: ["https://sepolia.etherscan.io"] }
              : {}),
          },
        ],
      });
    } else {
      throw err;
    }
  }
}

export function getReadContract(
  contractAddress: string,
  provider: ethers.Provider
): Contract {
  return new Contract(contractAddress, CONTRACT_ABI, provider);
}

export async function getWriteContract(
  contractAddress: string,
  browserProvider: BrowserProvider
): Promise<Contract> {
  const signer = await browserProvider.getSigner();
  return new Contract(contractAddress, CONTRACT_ABI, signer);
}

export function parseBatchTuple(raw: unknown): LeatherBatch {
  const b = raw as {
    batchId: string;
    productDetails: string;
    currentCustodian: string;
    halalStatus: bigint | number;
    certificateRefId: string;
    documentIpfsHash: string;
    supplyStatus: bigint | number;
    exists: boolean;
    createdAt: bigint | number;
    updatedAt: bigint | number;
  };

  return {
    batchId: b.batchId,
    productDetails: b.productDetails,
    currentCustodian: b.currentCustodian,
    halalStatus: Number(b.halalStatus) as HalalStatus,
    certificateRefId: b.certificateRefId,
    documentIpfsHash: b.documentIpfsHash,
    supplyStatus: Number(b.supplyStatus) as SupplyStatus,
    exists: Boolean(b.exists),
    createdAt: Number(b.createdAt),
    updatedAt: Number(b.updatedAt),
  };
}

/**
 * Queries contract logs in bounded block chunks so public Sepolia RPCs never reject wide block ranges.
 */
async function queryEventsChunked(
  contract: Contract,
  provider: ethers.Provider,
  filter: ethers.ContractEventName,
  deployBlock: number,
  networkKey: NetworkKey
): Promise<EventLog[]> {
  const latestBlock = await provider.getBlockNumber();
  const defaultLookback = networkKey === "sepolia" ? 45000 : 0;
  const startBlock =
    deployBlock > 0
      ? deployBlock
      : Math.max(0, latestBlock - defaultLookback);

  const chunkSize = networkKey === "sepolia" ? 9500 : 100000;
  const results: EventLog[] = [];

  for (let from = startBlock; from <= latestBlock; from += chunkSize) {
    const to = Math.min(latestBlock, from + chunkSize - 1);
    const logs = await contract.queryFilter(filter, from, to);
    for (const log of logs) {
      if ("args" in log) {
        results.push(log as EventLog);
      }
    }
  }

  return results;
}

export async function fetchBatchEvents(
  contractAddress: string,
  provider: ethers.Provider,
  batchId: string,
  deployBlock: number,
  networkKey: NetworkKey
): Promise<SupplyChainEvent[]> {
  const contract = getReadContract(contractAddress, provider);

  const [createdLogs, docLogs, certLogs, transferLogs, statusLogs] =
    await Promise.all([
      queryEventsChunked(
        contract,
        provider,
        contract.filters.BatchCreated(batchId),
        deployBlock,
        networkKey
      ),
      queryEventsChunked(
        contract,
        provider,
        contract.filters.DocumentHashRecorded(batchId),
        deployBlock,
        networkKey
      ),
      queryEventsChunked(
        contract,
        provider,
        contract.filters.HalalCertified(batchId),
        deployBlock,
        networkKey
      ),
      queryEventsChunked(
        contract,
        provider,
        contract.filters.CustodyTransferred(batchId),
        deployBlock,
        networkKey
      ),
      queryEventsChunked(
        contract,
        provider,
        contract.filters.StatusUpdated(batchId),
        deployBlock,
        networkKey
      ),
    ]);

  const events: SupplyChainEvent[] = [];

  for (const log of createdLogs) {
    const args = log.args;
    events.push({
      type: "BatchCreated",
      batchId: String(args.batchId),
      timestamp: Number(args.timestamp),
      blockNumber: log.blockNumber,
      txHash: log.transactionHash,
      actor: String(args.producer),
      summary: `Batch registered by Producer (${shortenAddress(String(args.producer))})`,
      details: {
        Product: String(args.productDetails),
        "Initial IPFS CID": String(args.documentIpfsHash || "None"),
      },
    });
  }

  for (const log of docLogs) {
    const args = log.args;
    events.push({
      type: "DocumentHashRecorded",
      batchId: String(args.batchId),
      timestamp: Number(args.timestamp),
      blockNumber: log.blockNumber,
      txHash: log.transactionHash,
      actor: String(args.recordedBy),
      summary: `Document attached (${String(args.docType)}) by ${shortenAddress(
        String(args.recordedBy)
      )}`,
      details: {
        "Document Type": String(args.docType),
        "IPFS CID": String(args.ipfsHash),
      },
    });
  }

  for (const log of certLogs) {
    const args = log.args;
    events.push({
      type: "HalalCertified",
      batchId: String(args.batchId),
      timestamp: Number(args.timestamp),
      blockNumber: log.blockNumber,
      txHash: log.transactionHash,
      actor: String(args.certifier),
      summary: `Halal certified by JAKIM (${String(args.certificateRefId)})`,
      details: {
        "Certificate Ref": String(args.certificateRefId),
        "Certificate IPFS CID": String(args.certificateIpfsHash || "None"),
      },
    });
  }

  for (const log of transferLogs) {
    const args = log.args;
    const fromAddr = String(args.fromCustodian);
    const toAddr = String(args.toCustodian);
    events.push({
      type: "CustodyTransferred",
      batchId: String(args.batchId),
      timestamp: Number(args.timestamp),
      blockNumber: log.blockNumber,
      txHash: log.transactionHash,
      actor: fromAddr,
      summary: `Custody transferred: ${shortenAddress(fromAddr)} -> ${shortenAddress(
        toAddr
      )}`,
      details: {
        From: fromAddr,
        To: toAddr,
        "Supply Status":
          SUPPLY_STATUS_LABELS[Number(args.currentStatus) as SupplyStatus] ||
          "Unknown",
      },
    });
  }

  for (const log of statusLogs) {
    const args = log.args;
    const prevLabel =
      SUPPLY_STATUS_LABELS[Number(args.previousStatus) as SupplyStatus];
    const nextLabel =
      SUPPLY_STATUS_LABELS[Number(args.newStatus) as SupplyStatus];
    events.push({
      type: "StatusUpdated",
      batchId: String(args.batchId),
      timestamp: Number(args.timestamp),
      blockNumber: log.blockNumber,
      txHash: log.transactionHash,
      actor: String(args.updatedBy),
      summary: `Status updated: ${prevLabel} -> ${nextLabel}`,
      details: {
        "Previous Status": prevLabel,
        "New Status": nextLabel,
        "Updated By": String(args.updatedBy),
      },
    });
  }

  events.sort((a, b) => {
    if (a.blockNumber !== b.blockNumber) return a.blockNumber - b.blockNumber;
    return a.timestamp - b.timestamp;
  });

  return events;
}

export async function fetchAssignedRoles(
  contractAddress: string,
  provider: ethers.Provider,
  deployBlock: number,
  networkKey: NetworkKey
): Promise<AssignedRoleEntry[]> {
  const contract = getReadContract(contractAddress, provider);
  const logs = await queryEventsChunked(
    contract,
    provider,
    contract.filters.RoleAssigned(),
    deployBlock,
    networkKey
  );

  // Deduplicate by account using the latest role assignment event
  const latestByAddress = new Map<string, AssignedRoleEntry>();
  for (const log of logs) {
    const account = String(log.args.account);
    const assignedRole = Number(log.args.role) as Role;
    const assignedBy = String(log.args.assignedBy);
    const timestamp = Number(log.args.timestamp);

    // Skip constructor's initial Role.None self-event if it's only deployer marker
    if (
      account.toLowerCase() === assignedBy.toLowerCase() &&
      assignedRole === Role.None
    ) {
      continue;
    }

    latestByAddress.set(account.toLowerCase(), {
      address: account,
      role: assignedRole,
      assignedBy,
      timestamp,
      txHash: log.transactionHash,
    });
  }

  return Array.from(latestByAddress.values());
}

export function shortenAddress(addr: string): string {
  if (!addr || addr.length < 10) return addr;
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

export function formatTimestamp(unixSeconds: number): string {
  if (!unixSeconds) return "—";
  return new Date(unixSeconds * 1000).toLocaleString();
}

export function parseWeb3Error(err: unknown): string {
  if (!err) return "Unknown blockchain error";

  const e = err as {
    code?: string | number;
    reason?: string;
    shortMessage?: string;
    message?: string;
    info?: { error?: { message?: string } };
  };

  if (e.code === "ACTION_REJECTED" || e.code === 4001) {
    return "Transaction was rejected in MetaMask.";
  }

  const rawMessage =
    e.reason ||
    e.shortMessage ||
    e.info?.error?.message ||
    e.message ||
    String(err);

  // Extract contract revert messages like "AccessDenied: ..." or "NotCertified: ..."
  const match = rawMessage.match(
    /(AccessDenied|InvalidAddress|InvalidInput|DuplicateBatch|BatchNotFound|AlreadyCertified|NotCertified|InvalidTransfer|InvalidRecipient|InvalidStatus|InvalidTransition):\s*([^"'\n]+)/
  );
  if (match) {
    return `${match[1]}: ${match[2].trim()}`;
  }

  if (rawMessage.toLowerCase().includes("insufficient funds")) {
    return "Insufficient Sepolia ETH balance to pay gas fees.";
  }

  return rawMessage;
}
