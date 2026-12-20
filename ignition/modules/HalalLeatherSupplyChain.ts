import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

const HalalLeatherSupplyChainModule = buildModule(
  "HalalLeatherSupplyChainModule",
  (m) => {
    const halalLeatherSupplyChain = m.contract("HalalLeatherSupplyChain");

    return { halalLeatherSupplyChain };
  }
);

export default HalalLeatherSupplyChainModule;
