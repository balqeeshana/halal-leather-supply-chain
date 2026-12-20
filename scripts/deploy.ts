import fs from "node:fs";
import path from "node:path";
import { network } from "hardhat";

const ROLE_ENUM = {
  None: 0,
  Producer: 1,
  JAKIM: 2,
  Distributor: 3,
  Retailer: 4,
} as const;

async function main() {
  const connection = await network.create();
  const { viem } = connection;

  const publicClient = await viem.getPublicClient();
  const [deployer] = await viem.getWalletClients();
  const chainId = await publicClient.getChainId();

  console.log("Deploying HalalLeatherSupplyChain...");
  console.log("Network name :", connection.networkName);
  console.log("Chain ID     :", chainId);
  console.log("Deployer     :", deployer.account.address);

  const contract = await viem.deployContract("HalalLeatherSupplyChain");
  const latestBlock = await publicClient.getBlockNumber();

  console.log("Deployed at  :", contract.address);
  console.log("Block number :", latestBlock.toString());

  // Optionally assign initial roles if provided via environment variables.
  const roleAssignments: Array<{
    label: string;
    address: string | undefined;
    role: number;
  }> = [
    {
      label: "Producer",
      address: process.env.PRODUCER_ADDRESS,
      role: ROLE_ENUM.Producer,
    },
    {
      label: "JAKIM",
      address: process.env.JAKIM_ADDRESS,
      role: ROLE_ENUM.JAKIM,
    },
    {
      label: "Distributor",
      address: process.env.DISTRIBUTOR_ADDRESS,
      role: ROLE_ENUM.Distributor,
    },
    {
      label: "Retailer",
      address: process.env.RETAILER_ADDRESS,
      role: ROLE_ENUM.Retailer,
    },
  ];

  for (const item of roleAssignments) {
    if (item.address && item.address.startsWith("0x")) {
      console.log(`Assigning ${item.label} role to ${item.address}...`);
      const txHash = await contract.write.assignRole([
        item.address as `0x${string}`,
        item.role,
      ]);
      await publicClient.waitForTransactionReceipt({ hash: txHash });
    }
  }

  // Export ABI and deployment metadata for the React frontend.
  const artifactPath = path.resolve(
    "artifacts/contracts/HalalLeatherSupplyChain.sol/HalalLeatherSupplyChain.json"
  );
  if (fs.existsSync(artifactPath)) {
    const artifact = JSON.parse(fs.readFileSync(artifactPath, "utf8"));
    const frontendContractsDir = path.resolve("frontend/src/contracts");
    fs.mkdirSync(frontendContractsDir, { recursive: true });

    const deploymentPayload = {
      contractName: "HalalLeatherSupplyChain",
      contractAddress: contract.address,
      chainId,
      networkName: connection.networkName,
      deployedBlock: Number(latestBlock),
      deployer: deployer.account.address,
      updatedAt: new Date().toISOString(),
      abi: artifact.abi,
    };

    const outputPath = path.join(frontendContractsDir, "deployment.json");
    fs.writeFileSync(
      outputPath,
      JSON.stringify(deploymentPayload, null, 2) + "\n",
      "utf8"
    );
    console.log("Frontend deployment config updated:", outputPath);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
