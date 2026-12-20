import { useState } from "react";
import { BrowserProvider, ethers } from "ethers";
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  FilePlus2,
  Loader2,
  PackagePlus,
  Send,
  ShieldAlert,
  Store,
  Truck,
  UserCheck,
} from "lucide-react";
import {
  formatTimestamp,
  getWriteContract,
  NETWORKS,
  parseWeb3Error,
  shortenAddress,
} from "../services/web3";
import {
  type AssignedRoleEntry,
  HALAL_STATUS_LABELS,
  HalalStatus,
  type LeatherBatch,
  type NetworkKey,
  ROLE_LABELS,
  Role,
  SUPPLY_STATUS_LABELS,
  SupplyStatus,
} from "../types/supplyChain";
import { IpfsUploadField } from "./IpfsUploadField";
import { BatchQrCard } from "./QrCodeModal";

interface SharedActionProps {
  browserProvider: BrowserProvider | null;
  connectedAddress: string;
  userRole: Role;
  isAdmin: boolean;
  isCorrectNetwork: boolean;
  contractAddress: string;
  networkKey: NetworkKey;
  pinataJwt: string;
  batches: LeatherBatch[];
  assignedRoles: AssignedRoleEntry[];
  onTxSuccess: (message: string, txHash?: string) => Promise<void>;
  onSwitchNetwork: () => Promise<void>;
  onConnectWallet: () => Promise<void>;
}

function GuardBanner({
  connectedAddress,
  isCorrectNetwork,
  requiredLabel,
  hasPermission,
  networkKey,
  onConnectWallet,
  onSwitchNetwork,
}: {
  connectedAddress: string;
  isCorrectNetwork: boolean;
  requiredLabel: string;
  hasPermission: boolean;
  networkKey: NetworkKey;
  onConnectWallet: () => Promise<void>;
  onSwitchNetwork: () => Promise<void>;
}) {
  if (!connectedAddress) {
    return (
      <div className="alert alert-warning">
        <ShieldAlert size={18} />
        <div className="alert-inline-action">
          <span>
            Connect MetaMask with an authorized{" "}
            <strong>{requiredLabel}</strong> wallet to submit transactions.
          </span>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => void onConnectWallet()}
          >
            Connect MetaMask
          </button>
        </div>
      </div>
    );
  }

  if (!isCorrectNetwork) {
    return (
      <div className="alert alert-warning">
        <AlertTriangle size={18} />
        <div className="alert-inline-action">
          <span>
            Wrong network detected. Please switch MetaMask to{" "}
            <strong>{NETWORKS[networkKey].name}</strong>.
          </span>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => void onSwitchNetwork()}
          >
            Switch Network
          </button>
        </div>
      </div>
    );
  }

  if (!hasPermission) {
    return (
      <div className="alert alert-warning">
        <ShieldAlert size={18} />
        <span>
          Connected wallet <code>{shortenAddress(connectedAddress)}</code> does
          not hold the <strong>{requiredLabel}</strong> role on-chain.
          Smart contract calls will revert unless executed by an authorized{" "}
          {requiredLabel} account.
        </span>
      </div>
    );
  }

  return null;
}

function useTxRunner(
  browserProvider: BrowserProvider | null,
  contractAddress: string,
  onTxSuccess: (message: string, txHash?: string) => Promise<void>
) {
  const [submitting, setSubmitting] = useState(false);
  const [txError, setTxError] = useState("");
  const [txStatus, setTxStatus] = useState("");

  const runTx = async (
    label: string,
    action: (contract: ethers.Contract) => Promise<ethers.TransactionResponse>
  ) => {
    if (!browserProvider || !contractAddress) {
      setTxError("Wallet or contract address is not ready.");
      return false;
    }

    setSubmitting(true);
    setTxError("");
    setTxStatus("Waiting for MetaMask confirmation...");

    try {
      const contract = await getWriteContract(contractAddress, browserProvider);
      const tx = await action(contract);
      setTxStatus(`Transaction submitted (${shortenAddress(tx.hash)}). Waiting for confirmation...`);
      await tx.wait();
      setTxStatus("");
      await onTxSuccess(`${label} confirmed on-chain!`, tx.hash);
      return true;
    } catch (err) {
      setTxStatus("");
      setTxError(parseWeb3Error(err));
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  return { submitting, txError, txStatus, setTxError, runTx };
}

export function AdminPanel(props: SharedActionProps) {
  const [targetAddress, setTargetAddress] = useState("");
  const [selectedRole, setSelectedRole] = useState<Role>(Role.Producer);
  const { submitting, txError, txStatus, setTxError, runTx } = useTxRunner(
    props.browserProvider,
    props.contractAddress,
    props.onTxSuccess
  );

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ethers.isAddress(targetAddress.trim())) {
      setTxError("Please enter a valid Ethereum wallet address (0x...).");
      return;
    }
    const ok = await runTx(
      `Assigned ${ROLE_LABELS[selectedRole]} to ${shortenAddress(targetAddress.trim())}`,
      (c) => c.assignRole(targetAddress.trim(), selectedRole)
    );
    if (ok) {
      setTargetAddress("");
    }
  };

  return (
    <div className="stack-lg">
      <GuardBanner
        connectedAddress={props.connectedAddress}
        isCorrectNetwork={props.isCorrectNetwork}
        requiredLabel="Admin (Contract Deployer)"
        hasPermission={props.isAdmin}
        networkKey={props.networkKey}
        onConnectWallet={props.onConnectWallet}
        onSwitchNetwork={props.onSwitchNetwork}
      />

      <section className="card">
        <div className="section-head">
          <div>
            <h3>
              <UserCheck size={20} /> Admin Role Management
            </h3>
            <p className="muted small">
              Assign or revoke Producer, JAKIM, Distributor, and Retailer wallet
              permissions on-chain via <code>assignRole()</code>.
            </p>
          </div>
        </div>

        <form className="form-grid" onSubmit={(e) => void handleAssign(e)}>
          <div className="form-group">
            <label className="form-label">Participant Wallet Address</label>
            <input
              type="text"
              className="input"
              value={targetAddress}
              onChange={(e) => setTargetAddress(e.target.value)}
              placeholder="0x..."
              required
            />
          </div>

          <div className="form-group">
            <label className="form-label">Role</label>
            <select
              className="input"
              value={selectedRole}
              onChange={(e) => setSelectedRole(Number(e.target.value) as Role)}
            >
              <option value={Role.Producer}>Producer (Leather Manufacturer)</option>
              <option value={Role.JAKIM}>Halal Authority (JAKIM)</option>
              <option value={Role.Distributor}>Distributor</option>
              <option value={Role.Retailer}>Retailer</option>
              <option value={Role.None}>None (Revoke Role)</option>
            </select>
          </div>

          <div className="form-actions">
            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting || !props.connectedAddress || !props.isCorrectNetwork}
            >
              {submitting && <Loader2 size={16} className="spin" />}
              Assign Role
            </button>
          </div>
        </form>

        {txStatus && <div className="alert alert-info">{txStatus}</div>}
        {txError && <div className="alert alert-error">{txError}</div>}
      </section>

      <section className="card">
        <h3>Assigned Stakeholder Directory</h3>
        {props.assignedRoles.length === 0 ? (
          <div className="empty-state">
            <strong>No role assignments found</strong>
            <span className="small">
              Assigned stakeholder addresses will appear here once roles are
              configured on-chain.
            </span>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Wallet Address</th>
                  <th>Assigned Role</th>
                  <th>Updated</th>
                </tr>
              </thead>
              <tbody>
                {props.assignedRoles.map((entry) => (
                  <tr key={entry.address}>
                    <td>
                      <code>{entry.address}</code>
                    </td>
                    <td>
                      <span className="pill pill-brand">
                        {ROLE_LABELS[entry.role]}
                      </span>
                    </td>
                    <td className="muted small">
                      {formatTimestamp(entry.timestamp)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export function ProducerPanel(props: SharedActionProps) {
  const [batchId, setBatchId] = useState("HL-BATCH-2026-001");
  const [productDetails, setProductDetails] = useState(
    "Full-Grain Cowhide Wallets & Belts (500 units)"
  );
  const [initialCid, setInitialCid] = useState("");

  // Attach additional document
  const [docBatchId, setDocBatchId] = useState("");
  const [docCid, setDocCid] = useState("");
  const [docType, setDocType] = useState("ProcessingReport");

  // Transfer custody
  const [transferBatchId, setTransferBatchId] = useState("");
  const [distributorAddr, setDistributorAddr] = useState("");

  const [qrBatchId, setQrBatchId] = useState("");

  const { submitting, txError, txStatus, setTxError, runTx } = useTxRunner(
    props.browserProvider,
    props.contractAddress,
    props.onTxSuccess
  );

  const distributors = props.assignedRoles.filter(
    (r) => r.role === Role.Distributor
  );

  const heldBatches = props.batches.filter(
    (b) =>
      props.connectedAddress &&
      b.currentCustodian.toLowerCase() === props.connectedAddress.toLowerCase()
  );

  const handleCreateBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await runTx(`Created batch ${batchId.trim()}`, (c) =>
      c.createBatch(batchId.trim(), productDetails.trim(), initialCid.trim())
    );
    if (ok) {
      setQrBatchId(batchId.trim());
    }
  };

  const handleAttachDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docBatchId || !docCid.trim()) {
      setTxError("Select a batch and provide an IPFS CID.");
      return;
    }
    const ok = await runTx(`Attached ${docType} to ${docBatchId}`, (c) =>
      c.recordDocumentHash(docBatchId, docCid.trim(), docType.trim() || "Audit")
    );
    if (ok) setDocCid("");
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferBatchId || !ethers.isAddress(distributorAddr.trim())) {
      setTxError("Select a certified batch and a valid Distributor address.");
      return;
    }
    const ok = await runTx(
      `Transferred ${transferBatchId} to Distributor`,
      (c) => c.transferCustody(transferBatchId, distributorAddr.trim())
    );
    if (ok) {
      setTransferBatchId("");
    }
  };

  return (
    <div className="stack-lg">
      <GuardBanner
        connectedAddress={props.connectedAddress}
        isCorrectNetwork={props.isCorrectNetwork}
        requiredLabel="Producer"
        hasPermission={props.userRole === Role.Producer}
        networkKey={props.networkKey}
        onConnectWallet={props.onConnectWallet}
        onSwitchNetwork={props.onSwitchNetwork}
      />

      {txStatus && <div className="alert alert-info">{txStatus}</div>}
      {txError && <div className="alert alert-error">{txError}</div>}

      <div className="two-col-grid">
        <section className="card">
          <h3>
            <PackagePlus size={20} /> 1. Register New Leather Batch
          </h3>
          <form className="stack-md" onSubmit={(e) => void handleCreateBatch(e)}>
            <div className="form-group">
              <label className="form-label">Batch ID</label>
              <input
                type="text"
                className="input"
                value={batchId}
                onChange={(e) => setBatchId(e.target.value)}
                placeholder="HL-BATCH-2026-001"
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label">Product Details</label>
              <input
                type="text"
                className="input"
                value={productDetails}
                onChange={(e) => setProductDetails(e.target.value)}
                placeholder="Full-Grain Cowhide Wallets & Belts (500 units)"
                required
              />
            </div>

            <IpfsUploadField
              label="Hide Origin / Tannery Audit Document (IPFS)"
              value={initialCid}
              onChange={setInitialCid}
              pinataJwt={props.pinataJwt}
              helperText="Optional during creation, or upload PDF/image to anchor its IPFS CID on-chain."
            />

            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting || !props.connectedAddress || !props.isCorrectNetwork}
            >
              {submitting && <Loader2 size={16} className="spin" />}
              Create Batch On-Chain
            </button>
          </form>
        </section>

        <section className="card">
          <h3>
            <Send size={20} /> 2. Transfer Certified Batch to Distributor
          </h3>
          <p className="muted small">
            Smart contract rule: JAKIM must certify the batch before custody
            can move from Producer to Distributor.
          </p>
          <form className="stack-md" onSubmit={(e) => void handleTransfer(e)}>
            <div className="form-group">
              <label className="form-label">Select Batch in Your Custody</label>
              <select
                className="input"
                value={transferBatchId}
                onChange={(e) => setTransferBatchId(e.target.value)}
                required
              >
                <option value="">-- Choose a batch --</option>
                {heldBatches.map((b) => (
                  <option key={b.batchId} value={b.batchId}>
                    {b.batchId} ({HALAL_STATUS_LABELS[b.halalStatus]})
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label className="form-label">Distributor Wallet Address</label>
              <input
                type="text"
                className="input"
                value={distributorAddr}
                onChange={(e) => setDistributorAddr(e.target.value)}
                placeholder="0x..."
                required
              />
              {distributors.length > 0 && (
                <div className="chip-row">
                  {distributors.map((d) => (
                    <button
                      key={d.address}
                      type="button"
                      className="chip"
                      onClick={() => setDistributorAddr(d.address)}
                    >
                      Use {shortenAddress(d.address)}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting || !props.connectedAddress || !props.isCorrectNetwork}
            >
              Transfer to Distributor
            </button>
          </form>

          <div className="divider" />

          <h4>
            <FilePlus2 size={17} /> Attach Additional Producer Document
          </h4>
          <form className="stack-sm" onSubmit={(e) => void handleAttachDoc(e)}>
            <div className="form-group">
              <label className="form-label">Batch in Custody</label>
              <select
                className="input"
                value={docBatchId}
                onChange={(e) => setDocBatchId(e.target.value)}
                required
              >
                <option value="">-- Select held batch --</option>
                {heldBatches.map((b) => (
                  <option key={b.batchId} value={b.batchId}>
                    {b.batchId}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Document Type</label>
              <input
                type="text"
                className="input"
                value={docType}
                onChange={(e) => setDocType(e.target.value)}
                placeholder="Document type (e.g. ProcessingReport)"
                required
              />
            </div>
            <IpfsUploadField
              label="IPFS Document"
              value={docCid}
              onChange={setDocCid}
              pinataJwt={props.pinataJwt}
            />
            <button
              type="submit"
              className="btn btn-secondary"
              disabled={submitting || !props.connectedAddress || !props.isCorrectNetwork}
            >
              Record Document Hash
            </button>
          </form>
        </section>
      </div>

      {(qrBatchId || heldBatches.length > 0) && (
        <section className="card">
          <h3>Packaging QR Code Generator</h3>
          <div className="qr-picker-row">
            <select
              className="input"
              value={qrBatchId || heldBatches[0]?.batchId || ""}
              onChange={(e) => setQrBatchId(e.target.value)}
            >
              {props.batches.map((b) => (
                <option key={b.batchId} value={b.batchId}>
                  {b.batchId} — {b.productDetails}
                </option>
              ))}
            </select>
          </div>
          {(qrBatchId || heldBatches[0]?.batchId) && (
            <div className="qr-section-preview">
              <BatchQrCard
                batchId={qrBatchId || heldBatches[0].batchId}
                productDetails={
                  props.batches.find(
                    (b) => b.batchId === (qrBatchId || heldBatches[0]?.batchId)
                  )?.productDetails
                }
              />
            </div>
          )}
        </section>
      )}
    </div>
  );
}

export function JakimPanel(props: SharedActionProps) {
  const [certBatchId, setCertBatchId] = useState("");
  const [certRefId, setCertRefId] = useState("JAKIM-HALAL-MY-998877");
  const [certCid, setCertCid] = useState("");

  const [followUpBatchId, setFollowUpBatchId] = useState("");
  const [followUpCid, setFollowUpCid] = useState("");

  const { submitting, txError, txStatus, setTxError, runTx } = useTxRunner(
    props.browserProvider,
    props.contractAddress,
    props.onTxSuccess
  );

  const pendingBatches = props.batches.filter(
    (b) => b.halalStatus === HalalStatus.Pending
  );

  const handleCertify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!certBatchId) {
      setTxError("Select a batch to certify.");
      return;
    }
    const ok = await runTx(`Certified batch ${certBatchId}`, (c) =>
      c.certifyHalal(certBatchId, certRefId.trim(), certCid.trim())
    );
    if (ok) {
      setCertBatchId("");
      setCertCid("");
    }
  };

  const handleFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!followUpBatchId || !followUpCid.trim()) {
      setTxError("Select a batch and provide an IPFS CID.");
      return;
    }
    const ok = await runTx(
      `Attached follow-up JAKIM report to ${followUpBatchId}`,
      (c) =>
        c.recordDocumentHash(followUpBatchId, followUpCid.trim(), "FollowUpAudit")
    );
    if (ok) setFollowUpCid("");
  };

  return (
    <div className="stack-lg">
      <GuardBanner
        connectedAddress={props.connectedAddress}
        isCorrectNetwork={props.isCorrectNetwork}
        requiredLabel="Halal Authority (JAKIM)"
        hasPermission={props.userRole === Role.JAKIM}
        networkKey={props.networkKey}
        onConnectWallet={props.onConnectWallet}
        onSwitchNetwork={props.onSwitchNetwork}
      />

      {txStatus && <div className="alert alert-info">{txStatus}</div>}
      {txError && <div className="alert alert-error">{txError}</div>}

      <div className="two-col-grid">
        <section className="card">
          <h3>
            <Award size={20} /> Issue Official Halal Certification
          </h3>
          <form className="stack-md" onSubmit={(e) => void handleCertify(e)}>
            <div className="form-group">
              <label className="form-label">Batch Awaiting Certification</label>
              <select
                className="input"
                value={certBatchId}
                onChange={(e) => setCertBatchId(e.target.value)}
                required
              >
                <option value="">-- Select pending batch --</option>
                {pendingBatches.map((b) => (
                  <option key={b.batchId} value={b.batchId}>
                    {b.batchId} — {b.productDetails}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label className="form-label">JAKIM Certificate Reference ID</label>
              <input
                type="text"
                className="input"
                value={certRefId}
                onChange={(e) => setCertRefId(e.target.value)}
                placeholder="JAKIM-HALAL-MY-998877"
                required
              />
            </div>

            <IpfsUploadField
              label="Halal Certificate PDF / Image (IPFS)"
              value={certCid}
              onChange={setCertCid}
              pinataJwt={props.pinataJwt}
              helperText="Anchors the certificate IPFS hash on-chain for consumer verification."
            />

            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting || !props.connectedAddress || !props.isCorrectNetwork}
            >
              {submitting && <Loader2 size={16} className="spin" />}
              Certify Halal Batch
            </button>
          </form>
        </section>

        <section className="card">
          <h3>
            <FilePlus2 size={20} /> Attach Post-Certification Audit Record
          </h3>
          <p className="muted small">
            JAKIM retains authority to attach audit or compliance follow-up
            IPFS hashes even after custody has moved downstream.
          </p>
          <form className="stack-md" onSubmit={(e) => void handleFollowUp(e)}>
            <div className="form-group">
              <label className="form-label">Select Any Registered Batch</label>
              <select
                className="input"
                value={followUpBatchId}
                onChange={(e) => setFollowUpBatchId(e.target.value)}
                required
              >
                <option value="">-- Choose a batch --</option>
                {props.batches.map((b) => (
                  <option key={b.batchId} value={b.batchId}>
                    {b.batchId} ({HALAL_STATUS_LABELS[b.halalStatus]})
                  </option>
                ))}
              </select>
            </div>

            <IpfsUploadField
              label="Follow-Up Audit Document (IPFS)"
              value={followUpCid}
              onChange={setFollowUpCid}
              pinataJwt={props.pinataJwt}
            />

            <button
              type="submit"
              className="btn btn-secondary"
              disabled={submitting || !props.connectedAddress || !props.isCorrectNetwork}
            >
              Attach Audit Document
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}

export function DistributorPanel(props: SharedActionProps) {
  const [retailerAddr, setRetailerAddr] = useState("");
  const { submitting, txError, txStatus, setTxError, runTx } = useTxRunner(
    props.browserProvider,
    props.contractAddress,
    props.onTxSuccess
  );

  const retailers = props.assignedRoles.filter((r) => r.role === Role.Retailer);
  const heldBatches = props.batches.filter(
    (b) =>
      props.connectedAddress &&
      b.currentCustodian.toLowerCase() === props.connectedAddress.toLowerCase()
  );

  const handleMarkInTransit = async (batchId: string) => {
    await runTx(`Marked ${batchId} as In Transit`, (c) =>
      c.updateStatus(batchId, SupplyStatus.InTransit)
    );
  };

  const handleTransferToRetailer = async (batchId: string) => {
    if (!ethers.isAddress(retailerAddr.trim())) {
      setTxError("Enter or select a valid Retailer wallet address first.");
      return;
    }
    await runTx(`Transferred ${batchId} to Retailer`, (c) =>
      c.transferCustody(batchId, retailerAddr.trim())
    );
  };

  return (
    <div className="stack-lg">
      <GuardBanner
        connectedAddress={props.connectedAddress}
        isCorrectNetwork={props.isCorrectNetwork}
        requiredLabel="Distributor"
        hasPermission={props.userRole === Role.Distributor}
        networkKey={props.networkKey}
        onConnectWallet={props.onConnectWallet}
        onSwitchNetwork={props.onSwitchNetwork}
      />

      {txStatus && <div className="alert alert-info">{txStatus}</div>}
      {txError && <div className="alert alert-error">{txError}</div>}

      <section className="card">
        <h3>
          <Truck size={20} /> Distributor Logistics & Handover
        </h3>
        <p className="muted small">
          Update received batches to <strong>In Transit</strong> before
          transferring custody to an authorized Retailer.
        </p>

        <div className="form-group distributor-target-box">
          <label className="form-label">Target Retailer Wallet Address</label>
          <input
            type="text"
            className="input"
            value={retailerAddr}
            onChange={(e) => setRetailerAddr(e.target.value)}
            placeholder="0x... (select below or paste Retailer address)"
          />
          {retailers.length > 0 && (
            <div className="chip-row">
              {retailers.map((r) => (
                <button
                  key={r.address}
                  type="button"
                  className="chip"
                  onClick={() => setRetailerAddr(r.address)}
                >
                  Use {shortenAddress(r.address)}
                </button>
              ))}
            </div>
          )}
        </div>

        {heldBatches.length === 0 ? (
          <div className="empty-state">
            <strong>No batches in Distributor custody</strong>
            <span className="small">
              Certified batches transferred by a Producer to this wallet will
              appear here.
            </span>
          </div>
        ) : (
          <div className="batch-cards">
            {heldBatches.map((b) => (
              <div key={b.batchId} className="batch-action-card">
                <div>
                  <strong>{b.batchId}</strong>
                  <p className="muted small">{b.productDetails}</p>
                  <div className="chip-row">
                    <span className="pill pill-emerald">
                      {HALAL_STATUS_LABELS[b.halalStatus]}
                    </span>
                    <span className="pill pill-slate">
                      {SUPPLY_STATUS_LABELS[b.supplyStatus]}
                    </span>
                  </div>
                </div>
                <div className="batch-card-actions">
                  {b.supplyStatus === SupplyStatus.Created && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={submitting}
                      onClick={() => void handleMarkInTransit(b.batchId)}
                    >
                      Mark In Transit
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={
                      submitting || b.supplyStatus !== SupplyStatus.InTransit
                    }
                    onClick={() => void handleTransferToRetailer(b.batchId)}
                  >
                    Transfer to Retailer
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export function RetailerPanel(props: SharedActionProps) {
  const { submitting, txError, txStatus, runTx } = useTxRunner(
    props.browserProvider,
    props.contractAddress,
    props.onTxSuccess
  );

  const heldBatches = props.batches.filter(
    (b) =>
      props.connectedAddress &&
      b.currentCustodian.toLowerCase() === props.connectedAddress.toLowerCase()
  );

  const handleMarkAtRetailer = async (batchId: string) => {
    await runTx(`Confirmed ${batchId} arrival At Retailer`, (c) =>
      c.updateStatus(batchId, SupplyStatus.AtRetailer)
    );
  };

  return (
    <div className="stack-lg">
      <GuardBanner
        connectedAddress={props.connectedAddress}
        isCorrectNetwork={props.isCorrectNetwork}
        requiredLabel="Retailer"
        hasPermission={props.userRole === Role.Retailer}
        networkKey={props.networkKey}
        onConnectWallet={props.onConnectWallet}
        onSwitchNetwork={props.onSwitchNetwork}
      />

      {txStatus && <div className="alert alert-info">{txStatus}</div>}
      {txError && <div className="alert alert-error">{txError}</div>}

      <section className="card">
        <h3>
          <Store size={20} /> Retailer Receiving & Shelf Readiness
        </h3>
        <p className="muted small">
          Confirm custody receipt by marking incoming shipments as{" "}
          <strong>At Retailer</strong>, making the final verified record ready
          for consumers.
        </p>

        {heldBatches.length === 0 ? (
          <div className="empty-state">
            <strong>No batches in Retailer custody</strong>
            <span className="small">
              In-transit shipments transferred by a Distributor to this wallet
              will appear here.
            </span>
          </div>
        ) : (
          <div className="batch-cards">
            {heldBatches.map((b) => (
              <div key={b.batchId} className="batch-action-card">
                <div>
                  <strong>{b.batchId}</strong>
                  <p className="muted small">{b.productDetails}</p>
                  <div className="chip-row">
                    <span className="pill pill-emerald">
                      {HALAL_STATUS_LABELS[b.halalStatus]}
                    </span>
                    <span className="pill pill-slate">
                      {SUPPLY_STATUS_LABELS[b.supplyStatus]}
                    </span>
                  </div>
                </div>
                <div className="batch-card-actions">
                  {b.supplyStatus === SupplyStatus.InTransit ? (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={submitting}
                      onClick={() => void handleMarkAtRetailer(b.batchId)}
                    >
                      Confirm At Retailer
                    </button>
                  ) : (
                    <span className="inline-feedback success">
                      <CheckCircle2 size={15} /> Ready for Consumer Verification
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export function BatchExplorerPanel({
  batches,
  onInspectBatch,
}: {
  batches: LeatherBatch[];
  onInspectBatch: (batchId: string) => void;
}) {
  return (
    <section className="card">
      <h3>All Registered Leather Batches ({batches.length})</h3>
      {batches.length === 0 ? (
        <div className="empty-state">
          <strong>No batches registered yet</strong>
          <span className="small">
            Connect an authorized Producer wallet to register the first halal
            leather batch on-chain.
          </span>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Batch ID</th>
                <th>Product</th>
                <th>Halal Status</th>
                <th>Supply Status</th>
                <th>Current Custodian</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {batches.map((b) => (
                <tr key={b.batchId}>
                  <td>
                    <code>{b.batchId}</code>
                  </td>
                  <td>{b.productDetails}</td>
                  <td>
                    <span
                      className={`pill ${
                        b.halalStatus === HalalStatus.Certified
                          ? "pill-emerald"
                          : "pill-amber"
                      }`}
                    >
                      {HALAL_STATUS_LABELS[b.halalStatus]}
                    </span>
                  </td>
                  <td>
                    <span className="pill pill-slate">
                      {SUPPLY_STATUS_LABELS[b.supplyStatus]}
                    </span>
                  </td>
                  <td>
                    <code>{shortenAddress(b.currentCustodian)}</code>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => onInspectBatch(b.batchId)}
                    >
                      Verify / Trace
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
