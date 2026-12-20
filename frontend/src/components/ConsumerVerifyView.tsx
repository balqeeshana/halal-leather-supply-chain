import { useEffect, useState } from "react";
import { ethers } from "ethers";
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileCheck2,
  FileSearch,
  Loader2,
  Package,
  QrCode,
  Search,
  ShieldCheck,
  Truck,
  Store,
} from "lucide-react";
import { computeFileCidV1, getIpfsGatewayUrl, getPublicIpfsIoUrl } from "../services/ipfs";
import {
  fetchBatchEvents,
  formatTimestamp,
  getReadContract,
  NETWORKS,
  parseBatchTuple,
  parseWeb3Error,
  shortenAddress,
} from "../services/web3";
import {
  HALAL_STATUS_LABELS,
  HalalStatus,
  type LeatherBatch,
  type NetworkKey,
  SUPPLY_STATUS_LABELS,
  type SupplyChainEvent,
  SupplyStatus,
} from "../types/supplyChain";
import { BatchQrCard, QrScannerModal } from "./QrCodeModal";

interface ConsumerVerifyViewProps {
  readProvider: ethers.Provider | null;
  contractAddress: string;
  deployBlock: number;
  networkKey: NetworkKey;
  allBatchIds: string[];
  initialBatchId?: string;
  onBatchLoaded?: (batchId: string) => void;
}

export function ConsumerVerifyView({
  readProvider,
  contractAddress,
  deployBlock,
  networkKey,
  allBatchIds,
  initialBatchId = "",
  onBatchLoaded,
}: ConsumerVerifyViewProps) {
  const [queryId, setQueryId] = useState(initialBatchId);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [batch, setBatch] = useState<LeatherBatch | null>(null);
  const [docHistory, setDocHistory] = useState<string[]>([]);
  const [events, setEvents] = useState<SupplyChainEvent[]>([]);

  // Document verification state
  const [candidateHash, setCandidateHash] = useState("");
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [verifyResult, setVerifyResult] = useState<{
    checkedHash: string;
    isMatch: boolean;
  } | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);

  const explorerTxBase = NETWORKS[networkKey].explorerTxBase;
  const explorerAddrBase = NETWORKS[networkKey].explorerAddressBase;

  const lookupBatch = async (targetBatchId: string) => {
    const cleaned = targetBatchId.trim();
    if (!cleaned) {
      setError("Please enter or select a Batch ID.");
      return;
    }
    if (!readProvider || !contractAddress) {
      setError(
        "Blockchain connection or contract address is not configured yet. Open Settings to set the deployed contract address."
      );
      return;
    }

    setLoading(true);
    setError("");
    setVerifyResult(null);
    setCandidateHash("");

    try {
      const contract = getReadContract(contractAddress, readProvider);
      const rawBatch = await contract.getBatchDetails(cleaned);
      const parsedBatch = parseBatchTuple(rawBatch);
      const hashes: string[] = await contract.getBatchDocumentHashes(cleaned);

      let batchEvents: SupplyChainEvent[] = [];
      try {
        batchEvents = await fetchBatchEvents(
          contractAddress,
          readProvider,
          cleaned,
          deployBlock,
          networkKey
        );
      } catch {
        // If public RPC rate-limits log query, still display core batch state cleanly.
        batchEvents = [];
      }

      setBatch(parsedBatch);
      setDocHistory(hashes);
      setEvents(batchEvents);
      setQueryId(cleaned);
      onBatchLoaded?.(cleaned);
    } catch (err) {
      setBatch(null);
      setDocHistory([]);
      setEvents([]);
      setError(parseWeb3Error(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialBatchId && readProvider && contractAddress) {
      setQueryId(initialBatchId);
      void lookupBatch(initialBatchId);
    }
  }, [initialBatchId, readProvider, contractAddress]);

  const handleVerifyCandidateHash = async (hashToCheck: string) => {
    if (!batch || !readProvider || !contractAddress) return;
    const cleaned = hashToCheck.trim();
    if (!cleaned) return;

    setVerifyLoading(true);
    try {
      const contract = getReadContract(contractAddress, readProvider);
      const isMatch: boolean = await contract.verifyLatestDocumentHash(
        batch.batchId,
        cleaned
      );
      setVerifyResult({ checkedHash: cleaned, isMatch });
    } catch (err) {
      setError(parseWeb3Error(err));
    } finally {
      setVerifyLoading(false);
    }
  };

  const handleVerifyLocalFile = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const cid = await computeFileCidV1(file);
    setCandidateHash(cid);
    await handleVerifyCandidateHash(cid);
    event.target.value = "";
  };

  return (
    <div className="stack-lg">
      <section className="card hero-search-card">
        <div className="section-head">
          <div>
            <span className="eyebrow">
              <ShieldCheck size={13} />
              Wallet-Free Public Verification
            </span>
            <h2>Verify Halal Leather Authenticity</h2>
            <p className="muted">
              Enter a product Batch ID or scan its packaging QR code to inspect
              JAKIM certification, custody history, and IPFS document proof
              directly from the blockchain—no MetaMask wallet required.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setScannerOpen(true)}
          >
            <QrCode size={16} />
            Scan QR Code
          </button>
        </div>

        <form
          className="search-bar"
          onSubmit={(e) => {
            e.preventDefault();
            void lookupBatch(queryId);
          }}
        >
          <div className="search-input-wrap">
            <Search size={18} className="search-icon" />
            <input
              type="text"
              className="input search-input"
              value={queryId}
              onChange={(e) => setQueryId(e.target.value)}
              placeholder="Enter Batch ID (e.g. HL-BATCH-2026-001)"
            />
          </div>
          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? (
              <Loader2 size={16} className="spin" />
            ) : (
              <Search size={16} />
            )}
            {loading ? "Verifying..." : "Verify Batch"}
          </button>
        </form>

        {allBatchIds.length > 0 && (
          <div className="quick-batches">
            <span className="muted small">Registered batches on-chain:</span>
            <div className="chip-row">
              {allBatchIds.map((id) => (
                <button
                  key={id}
                  type="button"
                  className={`chip ${batch?.batchId === id ? "chip-active" : ""}`}
                  onClick={() => void lookupBatch(id)}
                >
                  {id}
                </button>
              ))}
            </div>
          </div>
        )}

        {error && (
          <div className="alert alert-error">
            <AlertTriangle size={18} />
            <span>{error}</span>
          </div>
        )}
      </section>

      {!batch && !loading && !error && (
        <div className="empty-state">
          <Package size={24} />
          <strong>Ready to verify a leather batch</strong>
          <span className="small">
            Search for a Batch ID above, select a registered batch, or scan a
            packaging QR code to inspect on-chain provenance.
          </span>
        </div>
      )}

      {batch && (
        <>
          <section
            className={`card verification-banner ${
              batch.halalStatus === HalalStatus.Certified
                ? "banner-certified"
                : "banner-pending"
            }`}
          >
            <div className="banner-left">
              {batch.halalStatus === HalalStatus.Certified ? (
                <CheckCircle2 size={36} className="banner-icon" />
              ) : (
                <Clock size={36} className="banner-icon" />
              )}
              <div>
                <div className="banner-title-row">
                  <h3>
                    {batch.halalStatus === HalalStatus.Certified
                      ? "HALAL CERTIFIED LEATHER BATCH"
                      : "HALAL CERTIFICATION PENDING"}
                  </h3>
                  <span
                    className={`pill ${
                      batch.halalStatus === HalalStatus.Certified
                        ? "pill-emerald"
                        : "pill-amber"
                    }`}
                  >
                    {HALAL_STATUS_LABELS[batch.halalStatus]}
                  </span>
                </div>
                <p className="muted">
                  Batch <strong>{batch.batchId}</strong> — {batch.productDetails}
                </p>
                {batch.certificateRefId && (
                  <div className="cert-ref-badge">
                    <Award size={15} />
                    <span>
                      JAKIM Certificate Ref:{" "}
                      <strong>{batch.certificateRefId}</strong>
                    </span>
                  </div>
                )}
              </div>
            </div>
          </section>

          <section className="card">
            <h3>Supply-Chain Progress</h3>
            <div className="stepper">
              <div
                className={`step ${
                  batch.supplyStatus >= SupplyStatus.Created ? "step-done" : ""
                }`}
              >
                <div className="step-circle">
                  <Package size={18} />
                </div>
                <div className="step-label">
                  <strong>1. Created</strong>
                  <span className="muted small">Registered by Producer</span>
                </div>
              </div>
              <div
                className={`step-line ${
                  batch.supplyStatus >= SupplyStatus.InTransit ? "line-done" : ""
                }`}
              />
              <div
                className={`step ${
                  batch.supplyStatus >= SupplyStatus.InTransit
                    ? "step-done"
                    : ""
                }`}
              >
                <div className="step-circle">
                  <Truck size={18} />
                </div>
                <div className="step-label">
                  <strong>2. In Transit</strong>
                  <span className="muted small">Distributor Logistics</span>
                </div>
              </div>
              <div
                className={`step-line ${
                  batch.supplyStatus >= SupplyStatus.AtRetailer
                    ? "line-done"
                    : ""
                }`}
              />
              <div
                className={`step ${
                  batch.supplyStatus >= SupplyStatus.AtRetailer
                    ? "step-done"
                    : ""
                }`}
              >
                <div className="step-circle">
                  <Store size={18} />
                </div>
                <div className="step-label">
                  <strong>3. At Retailer</strong>
                  <span className="muted small">Available for Consumers</span>
                </div>
              </div>
            </div>
          </section>

          <div className="two-col-grid">
            <section className="card">
              <h3>On-Chain Batch Record</h3>
              <dl className="detail-list">
                <div>
                  <dt>Batch ID</dt>
                  <dd>
                    <code>{batch.batchId}</code>
                  </dd>
                </div>
                <div>
                  <dt>Product Details</dt>
                  <dd>{batch.productDetails}</dd>
                </div>
                <div>
                  <dt>Supply Status</dt>
                  <dd>
                    <span className="pill pill-slate">
                      {SUPPLY_STATUS_LABELS[batch.supplyStatus]}
                    </span>
                  </dd>
                </div>
                <div>
                  <dt>Current Custodian</dt>
                  <dd>
                    <code>{batch.currentCustodian}</code>
                    {explorerAddrBase && (
                      <a
                        href={`${explorerAddrBase}${batch.currentCustodian}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-link"
                      >
                        <ExternalLink size={13} />
                      </a>
                    )}
                  </dd>
                </div>
                <div>
                  <dt>Latest IPFS CID</dt>
                  <dd className="break-all">
                    {batch.documentIpfsHash ? (
                      <code>{batch.documentIpfsHash}</code>
                    ) : (
                      <span className="muted">None recorded</span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt>Created At</dt>
                  <dd>{formatTimestamp(batch.createdAt)}</dd>
                </div>
                <div>
                  <dt>Last Updated</dt>
                  <dd>{formatTimestamp(batch.updatedAt)}</dd>
                </div>
              </dl>
            </section>

            <section className="card center-card">
              <BatchQrCard
                batchId={batch.batchId}
                productDetails={batch.productDetails}
              />
            </section>
          </div>

          <section className="card">
            <div className="section-head">
              <div>
                <h3>IPFS Document Integrity & Certificate Proof</h3>
                <p className="muted small">
                  Off-chain certificates and hide-origin audits are anchored
                  on-chain via their immutable IPFS content hashes.
                </p>
              </div>
            </div>

            {docHistory.length === 0 ? (
              <p className="muted">No IPFS document hashes attached yet.</p>
            ) : (
              <div className="doc-list">
                {docHistory.map((cid, index) => {
                  const isLatest = index === docHistory.length - 1;
                  return (
                    <div key={`${cid}-${index}`} className="doc-row">
                      <div className="doc-row-main">
                        <span className="pill pill-slate">#{index + 1}</span>
                        {isLatest && (
                          <span className="pill pill-emerald">Latest</span>
                        )}
                        <code className="break-all">{cid}</code>
                      </div>
                      <div className="doc-row-links">
                        <a
                          href={getIpfsGatewayUrl(cid)}
                          target="_blank"
                          rel="noreferrer"
                          className="btn btn-secondary btn-sm"
                        >
                          Pinata Gateway <ExternalLink size={13} />
                        </a>
                        <a
                          href={getPublicIpfsIoUrl(cid)}
                          target="_blank"
                          rel="noreferrer"
                          className="btn btn-secondary btn-sm"
                        >
                          ipfs.io <ExternalLink size={13} />
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="divider" />

            <div className="verify-box">
              <h4>
                <FileCheck2 size={17} />
                Verify Against Latest On-Chain Hash (
                <code>verifyLatestDocumentHash</code>)
              </h4>
              <div className="verify-controls">
                <input
                  type="text"
                  className="input"
                  value={candidateHash}
                  onChange={(e) => setCandidateHash(e.target.value)}
                  placeholder="Paste IPFS CID or upload original certificate file to compute & verify"
                />
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={verifyLoading || !candidateHash.trim()}
                  onClick={() => void handleVerifyCandidateHash(candidateHash)}
                >
                  {verifyLoading ? (
                    <Loader2 size={16} className="spin" />
                  ) : (
                    <FileSearch size={16} />
                  )}
                  Verify CID
                </button>
                <label className="btn btn-secondary file-btn">
                  Check File
                  <input
                    type="file"
                    onChange={(e) => void handleVerifyLocalFile(e)}
                    hidden
                  />
                </label>
              </div>

              {verifyResult && (
                <div
                  className={`alert ${
                    verifyResult.isMatch ? "alert-success" : "alert-error"
                  }`}
                >
                  {verifyResult.isMatch ? (
                    <CheckCircle2 size={18} />
                  ) : (
                    <AlertTriangle size={18} />
                  )}
                  <span>
                    {verifyResult.isMatch
                      ? `Authentic! "${verifyResult.checkedHash}" matches the latest on-chain document hash.`
                      : `Mismatch! "${verifyResult.checkedHash}" does NOT match the latest on-chain document hash.`}
                  </span>
                </div>
              )}
            </div>
          </section>

          <section className="card">
            <h3>Immutable Supply-Chain Event Timeline</h3>
            {events.length === 0 ? (
              <p className="muted small">
                No event logs loaded for the configured block window. If deployed
                on Sepolia, set the contract&apos;s deploy block in Settings for
                faster historical log lookup.
              </p>
            ) : (
              <div className="timeline">
                {events.map((ev, idx) => (
                  <div key={`${ev.txHash}-${idx}`} className="timeline-item">
                    <div className="timeline-dot" />
                    <div className="timeline-content">
                      <div className="timeline-header">
                        <span className="pill pill-slate">{ev.type}</span>
                        <span className="muted small">
                          {formatTimestamp(ev.timestamp)} • Block #{ev.blockNumber}
                        </span>
                      </div>
                      <p className="timeline-summary">{ev.summary}</p>
                      <div className="timeline-meta">
                        {Object.entries(ev.details).map(([k, v]) => (
                          <span key={k} className="meta-kv">
                            <strong>{k}:</strong>{" "}
                            <code className="break-all">
                              {v.startsWith("0x") && v.length === 42
                                ? shortenAddress(v)
                                : v}
                            </code>
                          </span>
                        ))}
                      </div>
                      {explorerTxBase && (
                        <a
                          href={`${explorerTxBase}${ev.txHash}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-link small"
                        >
                          View transaction on Sepolia Etherscan{" "}
                          <ExternalLink size={12} />
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      <QrScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onBatchScanned={(scannedBatchId) => {
          void lookupBatch(scannedBatchId);
        }}
      />
    </div>
  );
}
