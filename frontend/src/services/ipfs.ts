const BASE32_ALPHABET = "abcdefghijklmnopqrstuvwxyz234567";

export interface IpfsUploadResult {
  cid: string;
  mode: "pinata" | "local-cidv1";
  fileName: string;
  fileSize: number;
  gatewayUrl: string;
}

/**
 * Encodes bytes into RFC 4648 lowercase base32 without padding (used by IPFS CIDv1).
 */
function toBase32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let output = "";

  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;

    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }

  return output;
}

/**
 * Computes a deterministic IPFS CIDv1 (version 1, raw codec 0x55, sha2-256 0x12, length 32)
 * directly from the file bytes in the browser. The same file always produces the exact same CID.
 */
export async function computeFileCidV1(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const hashBuffer = await crypto.subtle.digest("SHA-256", buffer);
  const digest = new Uint8Array(hashBuffer);

  // CIDv1 binary layout: [0x01 (v1), 0x55 (raw), 0x12 (sha2-256), 0x20 (32 bytes), ...digest]
  const cidBytes = new Uint8Array(4 + digest.length);
  cidBytes[0] = 0x01;
  cidBytes[1] = 0x55;
  cidBytes[2] = 0x12;
  cidBytes[3] = 0x20;
  cidBytes.set(digest, 4);

  return "b" + toBase32(cidBytes);
}

/**
 * Uploads a file to IPFS via Pinata if a Pinata JWT is configured,
 * or falls back to computing a deterministic content-addressed CIDv1 locally.
 */
export async function uploadDocumentToIpfs(
  file: File,
  pinataJwt?: string
): Promise<IpfsUploadResult> {
  const trimmedJwt = (pinataJwt || import.meta.env.VITE_PINATA_JWT || "").trim();

  if (trimmedJwt) {
    const formData = new FormData();
    formData.append("file", file);
    formData.append(
      "pinataMetadata",
      JSON.stringify({
        name: `halal-leather-${file.name}`,
      })
    );

    const response = await fetch(
      "https://api.pinata.cloud/pinning/pinFileToIPFS",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${trimmedJwt}`,
        },
        body: formData,
      }
    );

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(
        `Pinata upload failed (${response.status}): ${errorText || response.statusText}`
      );
    }

    const data = (await response.json()) as { IpfsHash: string };
    return {
      cid: data.IpfsHash,
      mode: "pinata",
      fileName: file.name,
      fileSize: file.size,
      gatewayUrl: getIpfsGatewayUrl(data.IpfsHash),
    };
  }

  const cid = await computeFileCidV1(file);
  return {
    cid,
    mode: "local-cidv1",
    fileName: file.name,
    fileSize: file.size,
    gatewayUrl: getIpfsGatewayUrl(cid),
  };
}

export function getIpfsGatewayUrl(cid: string): string {
  const cleaned = cid.trim();
  if (!cleaned) return "";
  return `https://gateway.pinata.cloud/ipfs/${encodeURIComponent(cleaned)}`;
}

export function getPublicIpfsIoUrl(cid: string): string {
  const cleaned = cid.trim();
  if (!cleaned) return "";
  return `https://ipfs.io/ipfs/${encodeURIComponent(cleaned)}`;
}
