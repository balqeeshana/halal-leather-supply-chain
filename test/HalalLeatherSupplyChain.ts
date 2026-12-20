import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { network } from "hardhat";

const Role = {
  None: 0,
  Producer: 1,
  JAKIM: 2,
  Distributor: 3,
  Retailer: 4,
} as const;

const HalalStatus = {
  Pending: 0,
  Certified: 1,
} as const;

const SupplyStatus = {
  Created: 0,
  InTransit: 1,
  AtRetailer: 2,
} as const;

describe("HalalLeatherSupplyChain (Integration)", async function () {
  const { viem, networkHelpers } = await network.create();

  async function deployWithRolesFixture() {
    const [admin, producer, jakim, distributor, retailer, consumer] =
      await viem.getWalletClients();
    const publicClient = await viem.getPublicClient();

    const supplyChain = await viem.deployContract("HalalLeatherSupplyChain");

    await supplyChain.write.assignRole([producer.account.address, Role.Producer]);
    await supplyChain.write.assignRole([jakim.account.address, Role.JAKIM]);
    await supplyChain.write.assignRole([
      distributor.account.address,
      Role.Distributor,
    ]);
    await supplyChain.write.assignRole([retailer.account.address, Role.Retailer]);

    return {
      supplyChain,
      publicClient,
      admin,
      producer,
      jakim,
      distributor,
      retailer,
      consumer,
    };
  }

  it("executes the complete end-to-end halal leather batch lifecycle and consumer verification", async function () {
    const {
      supplyChain,
      producer,
      jakim,
      distributor,
      retailer,
      consumer,
    } = await networkHelpers.loadFixture(deployWithRolesFixture);

    const batchId = "HL-BATCH-2026-001";
    const productDetails = "Full-Grain Cowhide Wallets & Belts (500 units)";
    const hideAuditCid = "bafkreihideoriginaudithash2026";
    const certRefId = "JAKIM-HALAL-MY-998877";
    const certCid = "bafkreijakimhalalcerthash2026";

    // 1. Producer creates batch
    await viem.assertions.emit(
      supplyChain.write.createBatch([batchId, productDetails, hideAuditCid], {
        account: producer.account,
      }),
      supplyChain,
      "BatchCreated"
    );

    // 2. JAKIM certifies batch
    await viem.assertions.emit(
      supplyChain.write.certifyHalal([batchId, certRefId, certCid], {
        account: jakim.account,
      }),
      supplyChain,
      "HalalCertified"
    );

    // 3. Producer transfers custody to Distributor
    await viem.assertions.emit(
      supplyChain.write.transferCustody([batchId, distributor.account.address], {
        account: producer.account,
      }),
      supplyChain,
      "CustodyTransferred"
    );

    // 4. Distributor updates status to InTransit
    await viem.assertions.emit(
      supplyChain.write.updateStatus([batchId, SupplyStatus.InTransit], {
        account: distributor.account,
      }),
      supplyChain,
      "StatusUpdated"
    );

    // 5. Distributor transfers custody to Retailer
    await viem.assertions.emit(
      supplyChain.write.transferCustody([batchId, retailer.account.address], {
        account: distributor.account,
      }),
      supplyChain,
      "CustodyTransferred"
    );

    // 6. Retailer updates status to AtRetailer
    await viem.assertions.emit(
      supplyChain.write.updateStatus([batchId, SupplyStatus.AtRetailer], {
        account: retailer.account,
      }),
      supplyChain,
      "StatusUpdated"
    );

    // 7. Consumer (no assigned role) queries batch & verifies IPFS hash
    const batch = await supplyChain.read.getBatchDetails([batchId], {
      account: consumer.account,
    });
    assert.equal(batch.batchId, batchId);
    assert.equal(batch.productDetails, productDetails);
    assert.equal(batch.halalStatus, HalalStatus.Certified);
    assert.equal(batch.certificateRefId, certRefId);
    assert.equal(batch.supplyStatus, SupplyStatus.AtRetailer);
    assert.equal(
      batch.currentCustodian.toLowerCase(),
      retailer.account.address.toLowerCase()
    );

    const isLatestValid = await supplyChain.read.verifyLatestDocumentHash(
      [batchId, certCid],
      { account: consumer.account }
    );
    assert.equal(isLatestValid, true);

    const history = await supplyChain.read.getBatchDocumentHashes([batchId], {
      account: consumer.account,
    });
    assert.deepEqual(history, [hideAuditCid, certCid]);

    const allIds = await supplyChain.read.getAllBatchIds();
    assert.deepEqual(allIds, [batchId]);
  });

  it("blocks unauthorized actions and invalid supply-chain transitions", async function () {
    const { supplyChain, producer, jakim, distributor, retailer, consumer } =
      await networkHelpers.loadFixture(deployWithRolesFixture);

    const batchId = "HL-BATCH-2026-002";

    await viem.assertions.revertWith(
      supplyChain.write.createBatch([batchId, "Unauthorized Leather", ""], {
        account: consumer.account,
      }),
      "AccessDenied: Invalid role"
    );

    await supplyChain.write.createBatch([batchId, "Halal Cowhide Belts", ""], {
      account: producer.account,
    });

    // Cannot transfer custody before JAKIM certification
    await viem.assertions.revertWith(
      supplyChain.write.transferCustody([batchId, distributor.account.address], {
        account: producer.account,
      }),
      "NotCertified: Batch must be Halal-certified before custody transfer"
    );

    await supplyChain.write.certifyHalal([batchId, "JAKIM-REF-002", "QmCert2"], {
      account: jakim.account,
    });

    await supplyChain.write.transferCustody(
      [batchId, distributor.account.address],
      { account: producer.account }
    );

    // Distributor cannot transfer to Retailer before setting InTransit
    await viem.assertions.revertWith(
      supplyChain.write.transferCustody([batchId, retailer.account.address], {
        account: distributor.account,
      }),
      "InvalidStatus: Batch must be InTransit before transfer to Retailer"
    );
  });
});
