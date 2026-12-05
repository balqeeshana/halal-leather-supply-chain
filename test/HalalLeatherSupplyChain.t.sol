// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "hardhat/console.sol";
import "../contracts/HalalLeatherSupplyChain.sol";

// Helper contract used to simulate different participants calling the smart contract.
// Each Caller contract has its own address, which acts as msg.sender.
contract Caller {
    function callAssignRole(
        HalalLeatherSupplyChain target,
        address account,
        HalalLeatherSupplyChain.Role role
    ) external {
        target.assignRole(account, role);
    }

    function callCreateBatch(
        HalalLeatherSupplyChain target,
        string calldata batchId,
        string calldata productDetails,
        string calldata initialIpfsHash
    ) external {
        target.createBatch(batchId, productDetails, initialIpfsHash);
    }

    function callCertifyHalal(
        HalalLeatherSupplyChain target,
        string calldata batchId,
        string calldata certificateRefId,
        string calldata certificateIpfsHash
    ) external {
        target.certifyHalal(batchId, certificateRefId, certificateIpfsHash);
    }

    function callTransferCustody(
        HalalLeatherSupplyChain target,
        string calldata batchId,
        address nextCustodian
    ) external {
        target.transferCustody(batchId, nextCustodian);
    }

    function callUpdateStatus(
        HalalLeatherSupplyChain target,
        string calldata batchId,
        HalalLeatherSupplyChain.SupplyStatus newStatus
    ) external {
        target.updateStatus(batchId, newStatus);
    }

    function callGetBatchDetails(
        HalalLeatherSupplyChain target,
        string calldata batchId
    ) external view returns (HalalLeatherSupplyChain.LeatherBatch memory) {
        return target.getBatchDetails(batchId);
    }
}

contract HalalLeatherSupplyChainTest {
    Caller internal producerCaller;
    Caller internal jakimCaller;
    Caller internal distributorCaller;
    Caller internal retailerCaller;
    Caller internal consumerCaller;
    Caller internal unauthorizedCaller;

    // Deploy separate caller contracts to represent participants in each test.
    function setUp() public {
        producerCaller = new Caller();
        jakimCaller = new Caller();
        distributorCaller = new Caller();
        retailerCaller = new Caller();
        consumerCaller = new Caller();
        unauthorizedCaller = new Caller();
    }

    function test_GoodDay_CompleteSupplyChainLifecycle() public {
        // Deploy the contract. The test contract becomes its admin.
        HalalLeatherSupplyChain chain = new HalalLeatherSupplyChain();

        // Assign the required roles to each supply chain participant.
        chain.assignRole(address(producerCaller), HalalLeatherSupplyChain.Role.Producer);
        chain.assignRole(address(jakimCaller), HalalLeatherSupplyChain.Role.JAKIM);
        chain.assignRole(address(distributorCaller), HalalLeatherSupplyChain.Role.Distributor);
        chain.assignRole(address(retailerCaller), HalalLeatherSupplyChain.Role.Retailer);

        string memory batchId = "HL-BATCH-2026-001";
        string memory productDetails = "Full-Grain Cowhide Wallets & Belts (500 units)";
        string memory hideAuditHash = "QmHideOriginAuditHash123456789";
        string memory certRefId = "JAKIM-HALAL-MY-998877";
        string memory certIpfsHash = "QmJakimHalalCertHash987654321";

        // 1. Producer creates a new leather batch.
        producerCaller.callCreateBatch(chain, batchId, productDetails, hideAuditHash);

        // Check that the batch starts with the producer and is still pending certification.
        HalalLeatherSupplyChain.LeatherBatch memory batch =
            consumerCaller.callGetBatchDetails(chain, batchId);

        require(batch.currentCustodian == address(producerCaller), "Wrong initial custodian");
        require(batch.halalStatus == HalalLeatherSupplyChain.HalalStatus.Pending, "Should start Pending");

        // 2. JAKIM records the halal certification for the batch.
        jakimCaller.callCertifyHalal(chain, batchId, certRefId, certIpfsHash);
        batch = consumerCaller.callGetBatchDetails(chain, batchId);

        require(batch.halalStatus == HalalLeatherSupplyChain.HalalStatus.Certified, "Should be Certified");

        // 3. Producer transfers the certified batch to the distributor.
        producerCaller.callTransferCustody(chain, batchId, address(distributorCaller));
        batch = consumerCaller.callGetBatchDetails(chain, batchId);

        require(batch.currentCustodian == address(distributorCaller), "Custodian should be Distributor");

        // 4. Distributor updates the batch status when it is in transit.
        distributorCaller.callUpdateStatus(chain, batchId, HalalLeatherSupplyChain.SupplyStatus.InTransit);
        batch = consumerCaller.callGetBatchDetails(chain, batchId);

        require(batch.supplyStatus == HalalLeatherSupplyChain.SupplyStatus.InTransit, "Should be InTransit");

        // 5. Distributor transfers custody to the retailer.
        distributorCaller.callTransferCustody(chain, batchId, address(retailerCaller));
        batch = consumerCaller.callGetBatchDetails(chain, batchId);

        require(batch.currentCustodian == address(retailerCaller), "Custodian should be Retailer");

        // 6. Retailer updates the status after receiving the batch.
        retailerCaller.callUpdateStatus(chain, batchId, HalalLeatherSupplyChain.SupplyStatus.AtRetailer);

        // 7. Consumer retrieves the final batch details and verifies the latest document hash.
        HalalLeatherSupplyChain.LeatherBatch memory finalBatch =
            consumerCaller.callGetBatchDetails(chain, batchId);

        bool hashValid = chain.verifyLatestDocumentHash(batchId, certIpfsHash);

        require(finalBatch.supplyStatus == HalalLeatherSupplyChain.SupplyStatus.AtRetailer, "Should be AtRetailer");
        require(hashValid, "Document hash should match");

        // Display the final batch details after completing the supply chain lifecycle.
        console.log("--- Good-Day Final Batch Summary (.t.sol) ---");
        console.log("Batch ID          :", finalBatch.batchId);
        console.log("Product Details   :", finalBatch.productDetails);
        console.log("JAKIM Cert Ref ID :", finalBatch.certificateRefId);
        console.log("Latest IPFS Hash  :", finalBatch.documentIpfsHash);
        console.log("Current Custodian :", finalBatch.currentCustodian);
    }

    function test_BadCase_UnauthorizedCreateBatchReverts() public {
        HalalLeatherSupplyChain chain = new HalalLeatherSupplyChain();

        // An account without the Producer role should not be able to create a batch.
        try unauthorizedCaller.callCreateBatch(
            chain,
            "HL-UNAUTH-01",
            "Fake Leather Bag",
            ""
        ) {
            revert("Expected revert for unauthorized createBatch");
        } catch Error(string memory reason) {
            require(
                keccak256(bytes(reason)) == keccak256(bytes("AccessDenied: Invalid role")),
                "Unexpected revert reason"
            );
        }
    }

    function test_BadCase_NonJakimCannotCertify() public {
        HalalLeatherSupplyChain chain = new HalalLeatherSupplyChain();
        chain.assignRole(address(producerCaller), HalalLeatherSupplyChain.Role.Producer);

        producerCaller.callCreateBatch(chain, "HL-BATCH-002", "Leather Handbags", "");

        // A participant without the JAKIM role must not be allowed to certify a batch.
        try unauthorizedCaller.callCertifyHalal(chain, "HL-BATCH-002", "FAKE-CERT", "") {
            revert("Expected revert for non-JAKIM certification");
        } catch Error(string memory reason) {
            require(
                keccak256(bytes(reason)) == keccak256(bytes("AccessDenied: Invalid role")),
                "Unexpected revert reason"
            );
        }
    }

    function test_BadCase_DuplicateBatchRejected() public {
        HalalLeatherSupplyChain chain = new HalalLeatherSupplyChain();
        chain.assignRole(address(producerCaller), HalalLeatherSupplyChain.Role.Producer);

        producerCaller.callCreateBatch(chain, "HL-DUP-001", "Cowhide Wallets", "");

        // A batch ID that already exists must not be used again.
        try producerCaller.callCreateBatch(chain, "HL-DUP-001", "Duplicate Batch", "") {
            revert("Expected revert for duplicate batch ID");
        } catch Error(string memory reason) {
            require(
                keccak256(bytes(reason)) == keccak256(bytes("DuplicateBatch: Batch ID already exists")),
                "Unexpected revert reason"
            );
        }
    }

    function test_BadCase_TransferBeforeCertificationRejected() public {
        HalalLeatherSupplyChain chain = new HalalLeatherSupplyChain();
        chain.assignRole(address(producerCaller), HalalLeatherSupplyChain.Role.Producer);
        chain.assignRole(address(distributorCaller), HalalLeatherSupplyChain.Role.Distributor);

        producerCaller.callCreateBatch(chain, "HL-UNCERT-01", "Uncertified Boots", "");

        // An uncertified batch must not be transferred to the next participant.
        try producerCaller.callTransferCustody(chain, "HL-UNCERT-01", address(distributorCaller)) {
            revert("Expected revert when transferring before certification");
        } catch Error(string memory reason) {
            require(
                keccak256(bytes(reason)) ==
                    keccak256(bytes("NotCertified: Batch must be Halal-certified before custody transfer")),
                "Unexpected revert reason"
            );
        }
    }

    function test_BadCase_NonExistentBatchRejected() public {
        HalalLeatherSupplyChain chain = new HalalLeatherSupplyChain();

        // Retrieving details for a batch that does not exist should fail.
        try consumerCaller.callGetBatchDetails(chain, "HL-DOES-NOT-EXIST") {
            revert("Expected revert for non-existent batch");
        } catch Error(string memory reason) {
            require(
                keccak256(bytes(reason)) == keccak256(bytes("BatchNotFound: Batch does not exist")),
                "Unexpected revert reason"
            );
        }
    }

    function test_BadCase_NonOwnerCannotTransferBatch() public {
        HalalLeatherSupplyChain chain = new HalalLeatherSupplyChain();

        // Assign roles to the supply chain participants.
        chain.assignRole(address(producerCaller), HalalLeatherSupplyChain.Role.Producer);
        chain.assignRole(address(jakimCaller), HalalLeatherSupplyChain.Role.JAKIM);
        chain.assignRole(address(distributorCaller), HalalLeatherSupplyChain.Role.Distributor);
        chain.assignRole(address(retailerCaller), HalalLeatherSupplyChain.Role.Retailer);

        // Producer creates a batch and JAKIM certifies it.
        producerCaller.callCreateBatch(chain, "HL-NONOWNER-01", "Leather Wallets", "");
        jakimCaller.callCertifyHalal(chain, "HL-NONOWNER-01", "JAKIM-CERT-001", "");

        // Distributor cannot transfer the batch because it is not the current custodian.
        try distributorCaller.callTransferCustody(
            chain,
            "HL-NONOWNER-01",
            address(retailerCaller)
        ) {
            revert("Expected revert for non-owner transfer");
        } catch Error(string memory reason) {
            require(
                keccak256(bytes(reason)) ==
                    keccak256(bytes("AccessDenied: Caller is not current custodian")),
                "Unexpected revert reason"
            );
        }
    }

    function test_BadCase_NonExistentBatchCannotBeUpdated() public {
        HalalLeatherSupplyChain chain = new HalalLeatherSupplyChain();

        // Assign the Distributor role to the participant.
        chain.assignRole(address(distributorCaller), HalalLeatherSupplyChain.Role.Distributor);

        // Attempt to update the status of a batch that does not exist.
        try distributorCaller.callUpdateStatus(
            chain,
            "HL-DOES-NOT-EXIST",
            HalalLeatherSupplyChain.SupplyStatus.InTransit
        ) {
            revert("Expected revert for non-existent batch update");
        } catch Error(string memory reason) {
            require(
                keccak256(bytes(reason)) ==
                    keccak256(bytes("BatchNotFound: Batch does not exist")),
                "Unexpected revert reason"
            );
        }
    }

    function test_BadCase_EmptyCertificateReferenceRejected() public {
        HalalLeatherSupplyChain chain = new HalalLeatherSupplyChain();

        // Assign Producer and JAKIM roles.
        chain.assignRole(address(producerCaller), HalalLeatherSupplyChain.Role.Producer);
        chain.assignRole(address(jakimCaller), HalalLeatherSupplyChain.Role.JAKIM);

        // Producer creates a batch.
        producerCaller.callCreateBatch(chain, "HL-INVALID-CERT-01", "Leather Belts", "");

        // JAKIM must provide a certificate reference ID when certifying a batch.
        try jakimCaller.callCertifyHalal(
            chain,
            "HL-INVALID-CERT-01",
            "",
            ""
        ) {
            revert("Expected revert for empty certificate reference");
        } catch Error(string memory reason) {
            require(
                keccak256(bytes(reason)) ==
                    keccak256(bytes("InvalidInput: Certificate reference ID required")),
                "Unexpected revert reason"
            );
        }
    }
}