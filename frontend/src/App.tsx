import { useCallback, useEffect, useState } from "react";
import { BrowserProvider, ethers } from "ethers";
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ExternalLink,
  Layers,
  Package,
  RefreshCw,
  Settings,
  ShieldCheck,
  Store,
  Truck,
  UserCheck,
  Wallet,
} from "lucide-react";
import { ConsumerVerifyView } from "./components/ConsumerVerifyView";
import { SettingsModal } from "./components/SettingsModal";
import {
  AdminPanel,
  BatchExplorerPanel,
  DistributorPanel,
  JakimPanel,
  ProducerPanel,
  RetailerPanel,
} from "./components/StakeholderViews";
import {
  connectMetaMaskWallet,
  createReadOnlyProvider,
  fetchAssignedRoles,
  getEthereumProvider,
  getInitialContractAddress,
  getInitialDeployBlock,
  getInitialNetworkKey,
  getReadContract,
  NETWORKS,
  parseBatchTuple,
  parseWeb3Error,
  shortenAddress,
  switchToNetwork,
  verifyContractDeployed,
} from "./services/web3";
import {
  type AssignedRoleEntry,
  type LeatherBatch,
  type NetworkKey,
  ROLE_LABELS,
  Role,
  type TabKey,
} from "./types/supplyChain";

export function App() {
  const initialQueryBatch =
    new URLSearchParams(window.location.search).get("batch") || "";

  const [activeTab, setActiveTab] = useState<TabKey>("consumer");
  const [networkKey, setNetworkKey] = useState<NetworkKey>(() =>
    getInitialNetworkKey()
  );
  const [contractAddress, setContractAddress] = useState<string>(() =>
    getInitialContractAddress(getInitialNetworkKey())
  );
  const [deployBlock, setDeployBlock] = useState<number>(() =>
    getInitialDeployBlock(getInitialNetworkKey())
  );
  const [pinataJwt, setPinataJwt] = useState<string>(
    () => localStorage.getItem("halal_pinata_jwt") || ""
  );

  // Providers & Wallet State
  const [readProvider, setReadProvider] = useState<ethers.Provider | null>(null);
  const [browserProvider, setBrowserProvider] =
    useState<BrowserProvider | null>(null);
  const [connectedAddress, setConnectedAddress] = useState<string>("");
  const [walletChainId, setWalletChainId] = useState<number | null>(null);
  const [userRole, setUserRole] = useState<Role>(Role.None);
  const [isAdmin, setIsAdmin] = useState(false);

  // On-chain state
  const [contractVerified, setContractVerified] = useState<boolean>(false);
  const [batches, setBatches] = useState<LeatherBatch[]>([]);
  const [assignedRoles, setAssignedRoles] = useState<AssignedRoleEntry[]>([]);
  const [loadingState, setLoadingState] = useState(false);
  const [connectionError, setConnectionError] = useState("");
  const [toast, setToast] = useState<{ message: string; txHash?: string } | null>(
    null
  );
  const [selectedInspectBatch, setSelectedInspectBatch] =
    useState<string>(initialQueryBatch);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const targetNetwork = NETWORKS[networkKey];
  const isCorrectNetwork =
    walletChainId !== null && walletChainId === targetNetwork.chainId;

  const initReadProvider = useCallback(async () => {
    setConnectionError("");
    try {
      const provider = await createReadOnlyProvider(networkKey);
      setReadProvider(provider);
      return provider;
    } catch (err) {
      setReadProvider(null);
      setConnectionError(
        err instanceof Error ? err.message : "Failed to connect to RPC."
      );
      return null;
    }
  }, [networkKey]);

  const refreshChainData = useCallback(
    async (providerOverride?: ethers.Provider | null) => {
      const provider = providerOverride ?? readProvider;
      if (!provider || !contractAddress) {
        setContractVerified(false);
        setBatches([]);
        setAssignedRoles([]);
        return;
      }

      setLoadingState(true);
      setConnectionError("");

      try {
        const deployed = await verifyContractDeployed(provider, contractAddress);
        setContractVerified(deployed);
        if (!deployed) {
          setBatches([]);
          setAssignedRoles([]);
          setConnectionError(
            `No contract bytecode found at ${contractAddress} on ${targetNetwork.name}. Please verify the contract address or switch networks in Settings.`
          );
          return;
        }

        const contract = getReadContract(contractAddress, provider);
        const ids: string[] = await contract.getAllBatchIds();
        const batchResults = await Promise.all(
          ids.map(async (id) => parseBatchTuple(await contract.getBatchDetails(id)))
        );
        setBatches(batchResults);

        try {
          const rolesList = await fetchAssignedRoles(
            contractAddress,
            provider,
            deployBlock,
            networkKey
          );
          setAssignedRoles(rolesList);
        } catch {
          setAssignedRoles([]);
        }
      } catch (err) {
        setConnectionError(parseWeb3Error(err));
      } finally {
        setLoadingState(false);
      }
    },
    [readProvider, contractAddress, targetNetwork.name, deployBlock, networkKey]
  );

  const refreshWalletRole = useCallback(
    async (
      addr: string,
      provider: ethers.Provider | null,
      chainId: number | null
    ) => {
      if (
        !addr ||
        !provider ||
        !contractAddress ||
        chainId !== targetNetwork.chainId
      ) {
        setUserRole(Role.None);
        setIsAdmin(false);
        return;
      }

      try {
        const deployed = await verifyContractDeployed(provider, contractAddress);
        if (!deployed) {
          setUserRole(Role.None);
          setIsAdmin(false);
          return;
        }
        const contract = getReadContract(contractAddress, provider);
        const [roleVal, adminAddr] = await Promise.all([
          contract.roles(addr),
          contract.admin(),
        ]);
        setUserRole(Number(roleVal) as Role);
        setIsAdmin(String(adminAddr).toLowerCase() === addr.toLowerCase());
      } catch {
        setUserRole(Role.None);
        setIsAdmin(false);
      }
    },
    [contractAddress, targetNetwork.chainId]
  );

  useEffect(() => {
    void (async () => {
      const provider = await initReadProvider();
      await refreshChainData(provider);
    })();
  }, [initReadProvider, refreshChainData]);

  useEffect(() => {
    void refreshWalletRole(connectedAddress, readProvider, walletChainId);
  }, [connectedAddress, readProvider, walletChainId, refreshWalletRole]);

  // Listen to MetaMask account and network changes
  useEffect(() => {
    const ethereum = getEthereumProvider() as
      | (ethers.Eip1193Provider & {
          on?: (event: string, cb: (...args: unknown[]) => void) => void;
          removeListener?: (
            event: string,
            cb: (...args: unknown[]) => void
          ) => void;
        })
      | undefined;

    if (!ethereum?.on) return;

    const handleAccountsChanged = (accounts: unknown) => {
      const list = Array.isArray(accounts) ? (accounts as string[]) : [];
      if (list.length === 0) {
        setConnectedAddress("");
        setBrowserProvider(null);
      } else {
        setConnectedAddress(list[0]);
      }
    };

    const handleChainChanged = (hexChainId: unknown) => {
      const parsed = Number(hexChainId);
      setWalletChainId(Number.isNaN(parsed) ? null : parsed);
      if (ethereum) {
        setBrowserProvider(new BrowserProvider(ethereum));
      }
    };

    ethereum.on("accountsChanged", handleAccountsChanged);
    ethereum.on("chainChanged", handleChainChanged);

    return () => {
      ethereum.removeListener?.("accountsChanged", handleAccountsChanged);
      ethereum.removeListener?.("chainChanged", handleChainChanged);
    };
  }, []);

  const handleConnectWallet = async () => {
    setConnectionError("");
    try {
      const res = await connectMetaMaskWallet();
      setBrowserProvider(res.provider);
      setConnectedAddress(res.address);
      setWalletChainId(res.chainId);
    } catch (err) {
      setConnectionError(parseWeb3Error(err));
    }
  };

  const handleSwitchNetwork = async () => {
    setConnectionError("");
    try {
      await switchToNetwork(networkKey);
      if (getEthereumProvider()) {
        const provider = new BrowserProvider(getEthereumProvider()!);
        const net = await provider.getNetwork();
        setBrowserProvider(provider);
        setWalletChainId(Number(net.chainId));
      }
    } catch (err) {
      setConnectionError(parseWeb3Error(err));
    }
  };

  const handleTxSuccess = async (message: string, txHash?: string) => {
    setToast({ message, txHash });
    await refreshChainData();
    await refreshWalletRole(connectedAddress, readProvider, walletChainId);
  };

  const handleSaveSettings = (next: {
    networkKey: NetworkKey;
    contractAddress: string;
    deployBlock: number;
    pinataJwt: string;
  }) => {
    localStorage.setItem("halal_target_network", next.networkKey);
    if (next.contractAddress) {
      localStorage.setItem(
        `halal_contract_${next.networkKey}`,
        next.contractAddress
      );
    } else {
      localStorage.removeItem(`halal_contract_${next.networkKey}`);
    }
    localStorage.setItem("halal_pinata_jwt", next.pinataJwt);

    setNetworkKey(next.networkKey);
    setContractAddress(next.contractAddress);
    setDeployBlock(next.deployBlock);
    setPinataJwt(next.pinataJwt);
  };

  const roleBadgeText = isAdmin
    ? "Admin (Deployer)"
    : ROLE_LABELS[userRole] || "Consumer / Unassigned";

  const sharedActionProps = {
    browserProvider,
    connectedAddress,
    userRole,
    isAdmin,
    isCorrectNetwork,
    contractAddress,
    networkKey,
    pinataJwt,
    batches,
    assignedRoles,
    onTxSuccess: handleTxSuccess,
    onSwitchNetwork: handleSwitchNetwork,
    onConnectWallet: handleConnectWallet,
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <img
              src="/halalnodes-icon.png"
              alt="HalalNodes Logo"
              className="brand-logo"
            />
            <div>
              <h1>HalalNodes Supply Chain</h1>
              <span className="muted small">
                Halal Leather Traceability dApp • {targetNetwork.name}
              </span>
            </div>
          </div>

          <div className="topbar-actions">
            <span
              className={`pill ${
                contractVerified ? "pill-blockchain" : "pill-amber"
              }`}
              title={contractAddress || "No contract address set"}
            >
              {contractVerified && contractAddress
                ? `Contract: ${shortenAddress(contractAddress)}`
                : "Contract Not Configured"}
            </span>

            {connectedAddress ? (
              <div className="wallet-pill">
                <span className="pill pill-brand">{roleBadgeText}</span>
                <span className="wallet-addr">
                  <Wallet size={14} />
                  {shortenAddress(connectedAddress)}
                </span>
                {!isCorrectNetwork && (
                  <button
                    type="button"
                    className="btn btn-warning btn-sm"
                    onClick={() => void handleSwitchNetwork()}
                  >
                    Switch to {networkKey === "sepolia" ? "Sepolia" : "Localhost"}
                  </button>
                )}
              </div>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => void handleConnectWallet()}
              >
                <Wallet size={15} />
                Connect MetaMask
              </button>
            )}

            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void refreshChainData()}
              disabled={loadingState}
              title="Refresh on-chain data"
            >
              <RefreshCw size={15} className={loadingState ? "spin" : ""} />
            </button>

            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setSettingsOpen(true)}
              title="Network, Contract & IPFS Settings"
            >
              <Settings size={15} />
            </button>
          </div>
        </div>

        <nav className="nav-tabs" aria-label="Stakeholder Views">
          <button
            type="button"
            className={`nav-tab ${activeTab === "consumer" ? "active" : ""}`}
            onClick={() => setActiveTab("consumer")}
          >
            <ShieldCheck size={16} />
            Consumer Verify
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === "explorer" ? "active" : ""}`}
            onClick={() => setActiveTab("explorer")}
          >
            <Layers size={16} />
            All Batches ({batches.length})
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === "admin" ? "active" : ""}`}
            onClick={() => setActiveTab("admin")}
          >
            <UserCheck size={16} />
            Admin
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === "producer" ? "active" : ""}`}
            onClick={() => setActiveTab("producer")}
          >
            <Package size={16} />
            Producer
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === "jakim" ? "active" : ""}`}
            onClick={() => setActiveTab("jakim")}
          >
            <Award size={16} />
            JAKIM
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === "distributor" ? "active" : ""}`}
            onClick={() => setActiveTab("distributor")}
          >
            <Truck size={16} />
            Distributor
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === "retailer" ? "active" : ""}`}
            onClick={() => setActiveTab("retailer")}
          >
            <Store size={16} />
            Retailer
          </button>
        </nav>
      </header>

      <main className="main-content">
        {!contractAddress && (
          <div className="alert alert-warning" style={{ marginBottom: "1rem" }}>
            <AlertTriangle size={18} />
            <div className="alert-inline-action">
              <span>
                No deployed <code>HalalLeatherSupplyChain</code> contract address
                is set for <strong>{targetNetwork.name}</strong>. Deploy to
                Sepolia with <code>npm run deploy:sepolia</code> or enter your
                contract address in Settings.
              </span>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setSettingsOpen(true)}
              >
                Open Settings
              </button>
            </div>
          </div>
        )}

        {connectionError && (
          <div className="alert alert-error" style={{ marginBottom: "1rem" }}>
            <AlertTriangle size={18} />
            <span>{connectionError}</span>
          </div>
        )}

        {toast && (
          <div className="alert alert-success" style={{ marginBottom: "1rem" }}>
            <CheckCircle2 size={18} />
            <div className="alert-inline-action">
              <span>{toast.message}</span>
              {toast.txHash && targetNetwork.explorerTxBase && (
                <a
                  href={`${targetNetwork.explorerTxBase}${toast.txHash}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-link"
                >
                  View Tx <ExternalLink size={13} />
                </a>
              )}
            </div>
          </div>
        )}

        {activeTab === "consumer" && (
          <ConsumerVerifyView
            readProvider={readProvider}
            contractAddress={contractAddress}
            deployBlock={deployBlock}
            networkKey={networkKey}
            allBatchIds={batches.map((b) => b.batchId)}
            initialBatchId={selectedInspectBatch}
            onBatchLoaded={(id) => setSelectedInspectBatch(id)}
          />
        )}

        {activeTab === "explorer" && (
          <BatchExplorerPanel
            batches={batches}
            onInspectBatch={(id) => {
              setSelectedInspectBatch(id);
              setActiveTab("consumer");
            }}
          />
        )}

        {activeTab === "admin" && <AdminPanel {...sharedActionProps} />}
        {activeTab === "producer" && <ProducerPanel {...sharedActionProps} />}
        {activeTab === "jakim" && <JakimPanel {...sharedActionProps} />}
        {activeTab === "distributor" && (
          <DistributorPanel {...sharedActionProps} />
        )}
        {activeTab === "retailer" && <RetailerPanel {...sharedActionProps} />}
      </main>

      <footer className="footer">
        <span>
          BICS 4336 / CSCI 4312 — Group <strong>HalalNodes</strong> (Balqees
          Hana, Anis Daniyah, Haifa Adani)
        </span>
        <span className="muted small">
          Blockchain records tamper-evident proofs submitted by authorized
          stakeholders; physical inspection remains governed by JAKIM.
        </span>
      </footer>

      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        networkKey={networkKey}
        contractAddress={contractAddress}
        deployBlock={deployBlock}
        pinataJwt={pinataJwt}
        onSave={handleSaveSettings}
      />
    </div>
  );
}

export default App;
