import { useState } from "react";
import { CheckCircle2, FileUp, Loader2 } from "lucide-react";
import { uploadDocumentToIpfs } from "../services/ipfs";

interface IpfsUploadFieldProps {
  label: string;
  value: string;
  onChange: (cid: string) => void;
  pinataJwt?: string;
  placeholder?: string;
  helperText?: string;
}

export function IpfsUploadField({
  label,
  value,
  onChange,
  pinataJwt,
  placeholder = "Qm... or bafkrei... (upload file or paste IPFS CID)",
  helperText,
}: IpfsUploadFieldProps) {
  const [uploading, setUploading] = useState(false);
  const [uploadNote, setUploadNote] = useState<string>("");
  const [uploadError, setUploadError] = useState<string>("");

  const handleFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setUploading(true);
    setUploadError("");
    setUploadNote("");

    try {
      const result = await uploadDocumentToIpfs(file, pinataJwt);
      onChange(result.cid);
      setUploadNote(
        result.mode === "pinata"
          ? `Pinned "${result.fileName}" to IPFS via Pinata.`
          : `Computed deterministic SHA-256 CIDv1 for "${result.fileName}". (Configure Pinata JWT in Settings for public IPFS pinning.)`
      );
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "Failed to process IPFS document."
      );
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  };

  return (
    <div className="form-group">
      <label className="form-label">{label}</label>
      <div className="ipfs-input-row">
        <input
          type="text"
          className="input"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
        />
        <label className="btn btn-secondary file-btn">
          {uploading ? (
            <Loader2 size={16} className="spin" />
          ) : (
            <FileUp size={16} />
          )}
          {uploading ? "Hashing..." : "Upload to IPFS"}
          <input
            type="file"
            onChange={(e) => void handleFileChange(e)}
            disabled={uploading}
            hidden
          />
        </label>
      </div>
      {helperText && <span className="muted small">{helperText}</span>}
      {uploadNote && (
        <div className="inline-feedback success">
          <CheckCircle2 size={14} />
          <span>{uploadNote}</span>
        </div>
      )}
      {uploadError && (
        <div className="inline-feedback error">{uploadError}</div>
      )}
    </div>
  );
}
