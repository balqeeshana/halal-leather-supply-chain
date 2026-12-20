# HalalNodes — Halal Leather Supply Chain Tracking dApp

A full-stack Ethereum Web3 decentralized application (dApp) built with **Hardhat 3**, **Solidity 0.8.39**, **React + TypeScript + Vite**, and **ethers.js v6** for tracking halal leather product batches from manufacturing and JAKIM certification through distribution and retail to consumer verification.

## Group: HalalNodes (BICS 4336 / CSCI 4312 — Semester 1, 2026/2027)
- **Balqees Hana Binti Fairuzam** (`2419962`)
- **Anis Daniyah Binti Mohd Faizal** (`2419018`)
- **Haifa Adani Binti Hanafiah** (`2415106`)

## Project Structure

```
contracts/
  HalalLeatherSupplyChain.sol       # Core smart contract (RBAC, certification, custody, status, IPFS hashes)
ignition/modules/
  HalalLeatherSupplyChain.ts        # Hardhat Ignition deployment module
scripts/
  deploy.ts                         # Hardhat 3 deployment + frontend ABI/address export script
test/
  HalalLeatherSupplyChain.t.sol     # 16 Solidity unit tests
  HalalLeatherSupplyChain.ts        # Node.js + viem end-to-end integration tests
frontend/
  src/
    contracts/deployment.json       # Auto-generated ABI & latest deployment metadata
    services/web3.ts                # ethers.js v6 Web3 bridge (MetaMask + wallet-free RPC)
    services/ipfs.ts                # IPFS Pinata upload + deterministic SHA-256 CIDv1 fallback
    components/
      ConsumerVerifyView.tsx        # Wallet-free Consumer portal, event timeline & document verifier
      StakeholderViews.tsx          # Admin, Producer, JAKIM, Distributor, Retailer & Explorer views
      QrCodeModal.tsx               # Batch QR generator & webcam/image QR scanner
      IpfsUploadField.tsx           # IPFS document upload widget
      SettingsModal.tsx             # Network, contract address & Pinata JWT settings
hardhat.config.ts
package.json
```

## Quick Start

### 1. Install Dependencies & Run Tests

```bash
npm install
npm --prefix frontend install
npm test
```

Runs all **16 Solidity unit tests** and **2 TypeScript (`node:test` + `viem`) integration tests**.

### 2. Deploy to Ethereum Sepolia Testnet

Configure your Sepolia RPC URL and deployer private key via Hardhat keystore (recommended) or environment variables:

```bash
npx hardhat keystore set SEPOLIA_RPC_URL
npx hardhat keystore set SEPOLIA_PRIVATE_KEY
npm run deploy:sepolia
```

Or deploy via Hardhat Ignition:

```bash
npx hardhat ignition deploy ignition/modules/HalalLeatherSupplyChain.ts --network sepolia
```

`scripts/deploy.ts` automatically writes the deployed contract address, block number, and ABI into `frontend/src/contracts/deployment.json`.

### 3. Run the Front-End dApp

```bash
npm run frontend:dev
```

Open `http://localhost:5173`. Consumers can verify batches and scan QR codes without connecting MetaMask; stakeholders (Admin, Producer, JAKIM, Distributor, Retailer) connect MetaMask on Sepolia (or Localhost).
