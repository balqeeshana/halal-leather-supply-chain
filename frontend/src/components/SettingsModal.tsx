import { useState } from "react";
import { ethers } from "ethers";
import { Settings, X } from "lucide-react";
import { NETWORKS } from "../services/web3";
import { type NetworkKey } from "../types/supplyChain";

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  networkKey: NetworkKey;
  contractAddress: string;
  deployBlock: number;
  pinataJwt: string;
  onSave: (next: {
    networkKey: NetworkKey;
    contractAddress: string;
    deployBlock: number;
    pinataJwt: string;
  }) => void;
}

export function SettingsModal({
  isOpen,
  onClose,
  networkKey,
  contractAddress,
  deployBlock,
  pinataJwt,
  onSave,
}: SettingsModalProps) {
  const [nextNetwork, setNextNetwork] = useState<NetworkKey>(networkKey);
  const [nextAddress, setNextAddress] = useState(contractAddress);
  const [nextBlock, setNextBlock] = useState(String(deployBlock));
  const [nextJwt, setNextJwt] = useState(pinataJwt);
  const [error, setError] = useState("");

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = nextAddress.trim();
    if (cleaned && !ethers.isAddress(cleaned)) {
      setError("Invalid contract address. Must be a valid 0x Ethereum address.");
      return;
    }
    setError("");
    onSave({
      networkKey: nextNetwork,
      contractAddress: cleaned,
      deployBlock: Math.max(0, Number(nextBlock) || 0),
      pinataJwt: nextJwt.trim(),
    });
    onClose();
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-card">
        <div className="modal-header">
          <div className="modal-title">
            <Settings size={20} />
            <h3>Network & IPFS Settings</h3>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close settings"
          >
            <X size={18} />
          </button>
        </div>

        <form className="stack-md" onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label">Target Blockchain Network</label>
            <select
              className="input"
              value={nextNetwork}
              onChange={(e) => setNextNetwork(e.target.value as NetworkKey)}
            >
              <option value="sepolia">{NETWORKS.sepolia.name}</option>
              <option value="localhost">{NETWORKS.localhost.name}</option>
            </select>
          </div>

          <div className="form-group">
            <label className="form-label">
              Deployed HalalLeatherSupplyChain Contract Address
            </label>
            <input
              type="text"
              className="input"
              value={nextAddress}
              onChange={(e) => setNextAddress(e.target.value)}
              placeholder="0x..."
            />
          </div>

          <div className="form-group">
            <label className="form-label">
              Deployment Block Number (Optional, speeds up Sepolia logs)
            </label>
            <input
              type="number"
              className="input"
              value={nextBlock}
              onChange={(e) => setNextBlock(e.target.value)}
              min={0}
            />
          </div>

          <div className="form-group">
            <label className="form-label">
              Pinata JWT for Live IPFS Pinning (Optional)
            </label>
            <input
              type="password"
              className="input"
              value={nextJwt}
              onChange={(e) => setNextJwt(e.target.value)}
              placeholder="eyJ... (leave blank to use deterministic local CIDv1)"
            />
          </div>

          {error && <div className="alert alert-error">{error}</div>}

          <div className="form-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              Save Configuration
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
