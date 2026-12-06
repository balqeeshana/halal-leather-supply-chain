// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "hardhat/console.sol";
import "../contracts/HalalLeatherSupplyChain.sol";

// Minimal view of the Hardhat/Foundry "cheatcode" interface.
// Only the two functions needed to read emitted events are declared,
// so no extra dependency (such as forge-std) is required.
interface Vm {
    struct Log {
        bytes32[] topics;
        bytes data;
        address emitter;
    }

    function recordLogs() external;

    function getRecordedLogs() external returns (Log[] memory);
}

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

    function callRecordDocumentHash(
        HalalLeatherSupplyChain target,
        string calldata batchId,
        string calldata ipfsHash,
        string calldata docType
    ) external {
        target.recordDocumentHash(batchId, ipfsHash, docType);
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

    function callGetBatchDocumentHashes(
        HalalLeatherSupplyChain target,
        string calldata batchId
    ) external view returns (string[] memory) {
        return target.getBatchDocumentHashes(batchId);
    }

    function callVerifyLatestDocumentHash(
        HalalLeatherSupplyChain target,
        string calldata batchId,
        string calldata candidateIpfsHash
    ) external view returns (bool) {
        return target.verifyLatestDocumentHash(batchId, candidateIpfsHash);
    }
}

contract HalalLeatherSupplyChainTest {
    // Address of the built-in cheatcode contract (used only to read emitted events).
    Vm internal constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));

    // Sample data shared by the tests.
    string internal constant BATCH_ID = "HL-BATCH-2026-001";
    string internal constant PRODUCT = "Full-Grain Cowhide Wallets & Belts (500 units)";
    string internal constant HIDE_HASH = "QmHideOriginAuditHash123456789";
    string internal constant CERT_REF = "JAKIM-HALAL-MY-998877";
    string internal constant CERT_HASH = "QmJakimHalalCertHash987654321";

    HalalLeatherSupplyChain internal chain;

    Caller internal producerCaller;
    Caller internal jakimCaller;
    Caller internal distributorCaller;
    Caller internal retailerCaller;
    Caller internal consumerCaller;
    Caller internal unauthorizedCaller;

    // Runs before every test, so each test starts with a fresh contract.
    // This test contract deploys the supply chain, so it is the admin.
    // The consumer and unauthorized callers are deliberately left without a role.
    function setUp() public {
        chain = new HalalLeatherSupplyChain();

        producerCaller = new Caller();
        jakimCaller = new Caller();
        distributorCaller = new Caller();
        retailerCaller = new Caller();
        consumerCaller = new Caller();
        unauthorizedCaller = new Caller();

        chain.assignRole(address(producerCaller), HalalLeatherSupplyChain.Role.Producer);
        chain.assignRole(address(jakimCaller), HalalLeatherSupplyChain.Role.JAKIM);
        chain.assignRole(address(distributorCaller), HalalLeatherSupplyChain.Role.Distributor);
        chain.assignRole(address(retailerCaller), HalalLeatherSupplyChain.Role.Retailer);
    }

    // =====================================================================
    // TEST 1 (compulsory): Complete supply-chain lifecycle
    // =====================================================================

    // Good day: runs the full journey in the order given in the specification,
    // checks the state after every step, and finally checks that the events
    // emitted by the contract describe the same journey.
    function test_GoodDay_CompleteSupplyChainLifecycle() public {
        vm.recordLogs();

        // 1. Producer creates a new leather batch.
        _createBatch();
        HalalLeatherSupplyChain.LeatherBatch memory batch = _getBatch();
        require(batch.exists, "Batch should exist");
        require(_same(batch.batchId, BATCH_ID), "Wrong batch ID");
        require(_same(batch.productDetails, PRODUCT), "Wrong product details");
        require(batch.currentCustodian == address(producerCaller), "Wrong initial custodian");
        require(batch.halalStatus == HalalLeatherSupplyChain.HalalStatus.Pending, "Should start Pending");
        require(batch.supplyStatus == HalalLeatherSupplyChain.SupplyStatus.Created, "Should start Created");
        require(_same(batch.documentIpfsHash, HIDE_HASH), "Wrong initial document hash");

        // 2. JAKIM certifies the batch. The certificate must be recorded on-chain.
        _certifyBatch();
        batch = _getBatch();
        require(batch.halalStatus == HalalLeatherSupplyChain.HalalStatus.Certified, "Should be Certified");
        require(_same(batch.certificateRefId, CERT_REF), "Certificate reference not recorded");
        require(_same(batch.documentIpfsHash, CERT_HASH), "Certificate hash not recorded");

        // 3. Producer transfers the certified batch to the distributor.
        _handToDistributor();
        batch = _getBatch();
        require(batch.currentCustodian == address(distributorCaller), "Custodian should be Distributor");

        // 4. Distributor updates the status to In Transit.
        distributorCaller.callUpdateStatus(chain, BATCH_ID, HalalLeatherSupplyChain.SupplyStatus.InTransit);
        batch = _getBatch();
        require(batch.supplyStatus == HalalLeatherSupplyChain.SupplyStatus.InTransit, "Should be InTransit");

        // 5. Distributor transfers custody to the retailer.
        distributorCaller.callTransferCustody(chain, BATCH_ID, address(retailerCaller));
        batch = _getBatch();
        require(batch.currentCustodian == address(retailerCaller), "Custodian should be Retailer");

        // 6. Retailer updates the status to At Retailer.
        retailerCaller.callUpdateStatus(chain, BATCH_ID, HalalLeatherSupplyChain.SupplyStatus.AtRetailer);

        // 7. Consumer (no role) retrieves the batch information and verifies the certificate hash.
        HalalLeatherSupplyChain.LeatherBatch memory finalBatch = _getBatch();
        bool hashValid = consumerCaller.callVerifyLatestDocumentHash(chain, BATCH_ID, CERT_HASH);
        string[] memory history = consumerCaller.callGetBatchDocumentHashes(chain, BATCH_ID);

        require(finalBatch.supplyStatus == HalalLeatherSupplyChain.SupplyStatus.AtRetailer, "Should be AtRetailer");
        require(hashValid, "Document hash should match");
        require(history.length == 2, "Expected two document hashes");
        require(_same(history[0], HIDE_HASH), "First hash should be the hide origin/audit hash");
        require(_same(history[1], CERT_HASH), "Second hash should be the halal certificate hash");

        // 8. Events: the batch journey can be rebuilt from the logs, in the correct order.
        Vm.Log[] memory logs = _batchLogs(vm.getRecordedLogs());
        bytes32[8] memory expectedJourney = [
            HalalLeatherSupplyChain.DocumentHashRecorded.selector, // hide origin/audit hash
            HalalLeatherSupplyChain.BatchCreated.selector,
            HalalLeatherSupplyChain.DocumentHashRecorded.selector, // halal certificate hash
            HalalLeatherSupplyChain.HalalCertified.selector,
            HalalLeatherSupplyChain.CustodyTransferred.selector,   // Producer -> Distributor
            HalalLeatherSupplyChain.StatusUpdated.selector,        // InTransit
            HalalLeatherSupplyChain.CustodyTransferred.selector,   // Distributor -> Retailer
            HalalLeatherSupplyChain.StatusUpdated.selector         // AtRetailer
        ];
        require(logs.length == expectedJourney.length, "Unexpected number of batch events");
        for (uint256 i = 0; i < expectedJourney.length; i++) {
            require(logs[i].topics[0] == expectedJourney[i], "Batch events are not in the expected order");
        }

        // Check who handed the batch to whom in the two CustodyTransferred events.
        // Indexed addresses are stored in the log topics as 32-byte values.
        require(
            logs[4].topics[2] == _toTopic(address(producerCaller)) &&
                logs[4].topics[3] == _toTopic(address(distributorCaller)),
            "First transfer should be Producer -> Distributor"
        );
        require(
            logs[6].topics[2] == _toTopic(address(distributorCaller)) &&
                logs[6].topics[3] == _toTopic(address(retailerCaller)),
            "Second transfer should be Distributor -> Retailer"
        );

        // Display the final batch details after completing the supply chain lifecycle.
        console.log("--- Good-Day Final Batch Summary (.t.sol) ---");
        console.log("Batch ID          :", finalBatch.batchId);
        console.log("Product Details   :", finalBatch.productDetails);
        console.log("JAKIM Cert Ref ID :", finalBatch.certificateRefId);
        console.log("Latest IPFS Hash  :", finalBatch.documentIpfsHash);
        console.log("Current Custodian :", finalBatch.currentCustodian);
        console.log("Batch events found:", logs.length);
    }

    // =====================================================================
    // TEST 2 (compulsory): Role enforcement
    // =====================================================================

    // An account without the Producer role must not be able to create a batch.
    // Participants holding other roles (JAKIM, Distributor) are rejected as well.
    function test_BadCase_UnauthorizedCreateBatchReverts() public {
        Caller[3] memory nonProducers = [unauthorizedCaller, jakimCaller, distributorCaller];

        for (uint256 i = 0; i < nonProducers.length; i++) {
            try nonProducers[i].callCreateBatch(chain, "HL-UNAUTH-01", "Fake Leather Bag", "") {
                revert("Expected revert for unauthorized createBatch");
            } catch Error(string memory reason) {
                _assertReason(reason, "AccessDenied: Invalid role");
            }
        }

        // No batch must have been registered.
        require(chain.getAllBatchIds().length == 0, "No batch should exist");
    }

    // Permissions are role-specific: only JAKIM can certify.
    // A caller with no role, a real Producer and a real Distributor are all rejected.
    function test_BadCase_NonJakimCannotCertify() public {
        _createBatch();

        Caller[3] memory nonJakim = [unauthorizedCaller, producerCaller, distributorCaller];

        for (uint256 i = 0; i < nonJakim.length; i++) {
            try nonJakim[i].callCertifyHalal(chain, BATCH_ID, "FAKE-CERT", "") {
                revert("Expected revert for non-JAKIM certification");
            } catch Error(string memory reason) {
                _assertReason(reason, "AccessDenied: Invalid role");
            }
        }

        // The batch must still be waiting for a genuine certification.
        HalalLeatherSupplyChain.LeatherBatch memory batch = _getBatch();
        require(batch.halalStatus == HalalLeatherSupplyChain.HalalStatus.Pending, "Should still be Pending");
        require(bytes(batch.certificateRefId).length == 0, "No certificate should be stored");
    }

    // Only the current custodian can transfer a batch.
    // A Distributor, Retailer, JAKIM and a role-less account are all rejected while the Producer holds the batch.
    function test_BadCase_NonOwnerCannotTransferBatch() public {
        _createBatch();
        _certifyBatch();

        Caller[4] memory nonCustodians = [distributorCaller, retailerCaller, jakimCaller, unauthorizedCaller];

        for (uint256 i = 0; i < nonCustodians.length; i++) {
            try nonCustodians[i].callTransferCustody(chain, BATCH_ID, address(retailerCaller)) {
                revert("Expected revert for non-owner transfer");
            } catch Error(string memory reason) {
                _assertReason(reason, "AccessDenied: Caller is not current custodian");
            }
        }

        // Custody must not have moved.
        require(_getBatch().currentCustodian == address(producerCaller), "Producer should still hold the batch");
    }

    // Only the admin can assign roles, and every assignment emits a RoleAssigned event.
    // (Recommended extra test: without it, anyone could give themselves the Producer or JAKIM role.)
    function test_RoleAssignment_AdminOnlyAndEmitsEvent() public {
        vm.recordLogs();
        chain.assignRole(address(consumerCaller), HalalLeatherSupplyChain.Role.Retailer);
        Vm.Log[] memory logs = vm.getRecordedLogs();

        require(chain.roles(address(consumerCaller)) == HalalLeatherSupplyChain.Role.Retailer, "Role not stored");
        require(logs.length == 1, "Expected exactly one RoleAssigned event");
        require(logs[0].topics[0] == HalalLeatherSupplyChain.RoleAssigned.selector, "Wrong event");
        require(logs[0].topics[1] == _toTopic(address(consumerCaller)), "Wrong account in event");
        require(
            logs[0].topics[2] == bytes32(uint256(uint8(HalalLeatherSupplyChain.Role.Retailer))),
            "Wrong role in event"
        );
        require(logs[0].topics[3] == _toTopic(address(this)), "Wrong admin in event");

        // A non-admin (even a Producer) cannot assign roles.
        try producerCaller.callAssignRole(chain, address(unauthorizedCaller), HalalLeatherSupplyChain.Role.JAKIM) {
            revert("Expected revert for non-admin role assignment");
        } catch Error(string memory reason) {
            _assertReason(reason, "AccessDenied: Caller is not Admin");
        }
        require(chain.roles(address(unauthorizedCaller)) == HalalLeatherSupplyChain.Role.None, "Role must not change");

        // The admin cannot assign a role to the zero address.
        try chain.assignRole(address(0), HalalLeatherSupplyChain.Role.Producer) {
            revert("Expected revert for zero address");
        } catch Error(string memory reason) {
            _assertReason(reason, "InvalidAddress: Zero address not allowed");
        }
    }

    // =====================================================================
    // TEST 3 (compulsory): Basic validation
    // =====================================================================

    // A batch ID that already exists must not be used again, and the original batch must stay intact.
    function test_BadCase_DuplicateBatchRejected() public {
        _createBatch();

        try producerCaller.callCreateBatch(chain, BATCH_ID, "Duplicate Batch", "") {
            revert("Expected revert for duplicate batch ID");
        } catch Error(string memory reason) {
            _assertReason(reason, "DuplicateBatch: Batch ID already exists");
        }

        require(chain.getAllBatchIds().length == 1, "Only one batch should be registered");
        require(_same(_getBatch().productDetails, PRODUCT), "Original batch must not be overwritten");
    }

    // Retrieving a batch that does not exist (or has an empty ID) must fail.
    function test_BadCase_NonExistentBatchRejected() public view {
        try consumerCaller.callGetBatchDetails(chain, "HL-DOES-NOT-EXIST") {
            revert("Expected revert for non-existent batch");
        } catch Error(string memory reason) {
            _assertReason(reason, "BatchNotFound: Batch does not exist");
        }

        try consumerCaller.callGetBatchDetails(chain, "") {
            revert("Expected revert for empty batch ID");
        } catch Error(string memory reason) {
            _assertReason(reason, "InvalidInput: Batch ID required");
        }
    }

    // Non-existent batches cannot be updated, certified or transferred.
    function test_BadCase_NonExistentBatchCannotBeUpdated() public {
        try distributorCaller.callUpdateStatus(
            chain,
            "HL-DOES-NOT-EXIST",
            HalalLeatherSupplyChain.SupplyStatus.InTransit
        ) {
            revert("Expected revert for non-existent batch update");
        } catch Error(string memory reason) {
            _assertReason(reason, "BatchNotFound: Batch does not exist");
        }

        try jakimCaller.callCertifyHalal(chain, "HL-DOES-NOT-EXIST", CERT_REF, CERT_HASH) {
            revert("Expected revert for certifying a non-existent batch");
        } catch Error(string memory reason) {
            _assertReason(reason, "BatchNotFound: Batch does not exist");
        }

        try producerCaller.callTransferCustody(chain, "HL-DOES-NOT-EXIST", address(distributorCaller)) {
            revert("Expected revert for transferring a non-existent batch");
        } catch Error(string memory reason) {
            _assertReason(reason, "BatchNotFound: Batch does not exist");
        }
    }

    // An uncertified batch must not be transferred to the next participant.
    function test_BadCase_TransferBeforeCertificationRejected() public {
        _createBatch();

        try producerCaller.callTransferCustody(chain, BATCH_ID, address(distributorCaller)) {
            revert("Expected revert when transferring before certification");
        } catch Error(string memory reason) {
            _assertReason(reason, "NotCertified: Batch must be Halal-certified before custody transfer");
        }

        require(_getBatch().currentCustodian == address(producerCaller), "Producer should still hold the batch");
    }

    // JAKIM must provide a certificate reference ID when certifying a batch.
    function test_BadCase_EmptyCertificateReferenceRejected() public {
        _createBatch();

        try jakimCaller.callCertifyHalal(chain, BATCH_ID, "", "") {
            revert("Expected revert for empty certificate reference");
        } catch Error(string memory reason) {
            _assertReason(reason, "InvalidInput: Certificate reference ID required");
        }

        require(
            _getBatch().halalStatus == HalalLeatherSupplyChain.HalalStatus.Pending,
            "Batch must stay Pending"
        );
    }

    // Halal certification is issued only once, and the first certificate must not be overwritten.
    function test_BadCase_DuplicateCertificationRejected() public {
        _createBatch();
        _certifyBatch();

        try jakimCaller.callCertifyHalal(chain, BATCH_ID, "JAKIM-HALAL-MY-000000", "QmSecondCertificateHash") {
            revert("Expected revert for second certification");
        } catch Error(string memory reason) {
            _assertReason(reason, "AlreadyCertified: Halal certification already issued for this batch");
        }

        // The first certificate is still the one recorded on-chain.
        HalalLeatherSupplyChain.LeatherBatch memory batch = _getBatch();
        require(_same(batch.certificateRefId, CERT_REF), "Original certificate reference was overwritten");
        require(_same(batch.documentIpfsHash, CERT_HASH), "Original certificate hash was overwritten");
        require(
            consumerCaller.callGetBatchDocumentHashes(chain, BATCH_ID).length == 2,
            "No extra document hash should be stored"
        );
    }

    // =====================================================================
    // Additional recommended tests: invalid transfers and status updates
    // =====================================================================

    // Custody can only move Producer -> Distributor -> Retailer, never to the zero address or to oneself.
    function test_BadCase_InvalidTransferRecipientsRejected() public {
        _createBatch();
        _certifyBatch();

        // Producer is the custodian: zero address, itself, skipping the Distributor and a role-less account are all rejected.
        try producerCaller.callTransferCustody(chain, BATCH_ID, address(0)) {
            revert("Expected revert for zero address");
        } catch Error(string memory reason) {
            _assertReason(reason, "InvalidAddress: Next custodian cannot be zero");
        }

        try producerCaller.callTransferCustody(chain, BATCH_ID, address(producerCaller)) {
            revert("Expected revert for transfer to self");
        } catch Error(string memory reason) {
            _assertReason(reason, "InvalidTransfer: Cannot transfer to self");
        }

        try producerCaller.callTransferCustody(chain, BATCH_ID, address(retailerCaller)) {
            revert("Expected revert for Producer -> Retailer");
        } catch Error(string memory reason) {
            _assertReason(reason, "InvalidRecipient: Producer can only transfer to a Distributor");
        }

        try producerCaller.callTransferCustody(chain, BATCH_ID, address(unauthorizedCaller)) {
            revert("Expected revert for Producer -> account without a role");
        } catch Error(string memory reason) {
            _assertReason(reason, "InvalidRecipient: Producer can only transfer to a Distributor");
        }

        require(_getBatch().currentCustodian == address(producerCaller), "Producer should still hold the batch");

        // Distributor is the custodian: it cannot hand the batch back or to a role-less account.
        _handToDistributor();

        try distributorCaller.callTransferCustody(chain, BATCH_ID, address(producerCaller)) {
            revert("Expected revert for Distributor -> Producer");
        } catch Error(string memory reason) {
            _assertReason(reason, "InvalidRecipient: Distributor can only transfer to a Retailer");
        }

        try distributorCaller.callTransferCustody(chain, BATCH_ID, address(unauthorizedCaller)) {
            revert("Expected revert for Distributor -> account without a role");
        } catch Error(string memory reason) {
            _assertReason(reason, "InvalidRecipient: Distributor can only transfer to a Retailer");
        }

        require(_getBatch().currentCustodian == address(distributorCaller), "Distributor should still hold the batch");
    }

    // The Distributor must mark the batch InTransit before handing it to the Retailer.
    function test_BadCase_TransferToRetailerBeforeInTransitRejected() public {
        _createBatch();
        _certifyBatch();
        _handToDistributor();

        // The Distributor holds the batch, but its status is still Created (InTransit was skipped).
        require(
            _getBatch().supplyStatus == HalalLeatherSupplyChain.SupplyStatus.Created,
            "Status should still be Created"
        );

        try distributorCaller.callTransferCustody(chain, BATCH_ID, address(retailerCaller)) {
            revert("Expected revert for transfer before InTransit");
        } catch Error(string memory reason) {
            _assertReason(reason, "InvalidStatus: Batch must be InTransit before transfer to Retailer");
        }

        // Custody must not have moved.
        require(_getBatch().currentCustodian == address(distributorCaller), "Distributor should still hold the batch");

        // Once the status is InTransit, the same transfer succeeds.
        distributorCaller.callUpdateStatus(chain, BATCH_ID, HalalLeatherSupplyChain.SupplyStatus.InTransit);
        distributorCaller.callTransferCustody(chain, BATCH_ID, address(retailerCaller));
        require(_getBatch().currentCustodian == address(retailerCaller), "Retailer should now hold the batch");
    }

    // Only the custodian can update the status, and only roles that handle logistics may do so.
    function test_BadCase_UnauthorizedStatusUpdateRejected() public {
        _createBatch();
        _certifyBatch();

        // The Producer holds the batch, but producers do not update logistics status.
        try producerCaller.callUpdateStatus(chain, BATCH_ID, HalalLeatherSupplyChain.SupplyStatus.InTransit) {
            revert("Expected revert for Producer status update");
        } catch Error(string memory reason) {
            _assertReason(reason, "AccessDenied: Caller role cannot update logistics status");
        }

        // Participants who are not the current custodian cannot update the status.
        Caller[3] memory nonCustodians = [distributorCaller, retailerCaller, unauthorizedCaller];

        for (uint256 i = 0; i < nonCustodians.length; i++) {
            try nonCustodians[i].callUpdateStatus(chain, BATCH_ID, HalalLeatherSupplyChain.SupplyStatus.InTransit) {
                revert("Expected revert for non-custodian status update");
            } catch Error(string memory reason) {
                _assertReason(reason, "AccessDenied: Caller is not current custodian");
            }
        }

        require(_getBatch().supplyStatus == HalalLeatherSupplyChain.SupplyStatus.Created, "Status must be unchanged");
    }

    // Each custodian may only set the status that belongs to its own stage, and a status cannot be set twice.
    function test_BadCase_InvalidStatusTransitionRejected() public {
        _createBatch();
        _certifyBatch();
        _handToDistributor();

        // Distributor cannot claim the batch is already at the retailer.
        try distributorCaller.callUpdateStatus(chain, BATCH_ID, HalalLeatherSupplyChain.SupplyStatus.AtRetailer) {
            revert("Expected revert for Distributor setting AtRetailer");
        } catch Error(string memory reason) {
            _assertReason(reason, "InvalidTransition: Distributor can only set status to InTransit");
        }

        // The valid update works once, but cannot be repeated.
        distributorCaller.callUpdateStatus(chain, BATCH_ID, HalalLeatherSupplyChain.SupplyStatus.InTransit);

        try distributorCaller.callUpdateStatus(chain, BATCH_ID, HalalLeatherSupplyChain.SupplyStatus.InTransit) {
            revert("Expected revert for repeating the same status");
        } catch Error(string memory reason) {
            _assertReason(reason, "InvalidStatus: Status is already set");
        }

        // Retailer cannot move the batch back to an earlier status.
        distributorCaller.callTransferCustody(chain, BATCH_ID, address(retailerCaller));

        try retailerCaller.callUpdateStatus(chain, BATCH_ID, HalalLeatherSupplyChain.SupplyStatus.Created) {
            revert("Expected revert for Retailer setting Created");
        } catch Error(string memory reason) {
            _assertReason(reason, "InvalidTransition: Retailer can only set status to AtRetailer");
        }

        require(_getBatch().supplyStatus == HalalLeatherSupplyChain.SupplyStatus.InTransit, "Status must be unchanged");
    }

    // =====================================================================
    // Additional recommended test: document hashes and consumer verification
    // =====================================================================

    // Producer and JAKIM can attach documents, nobody else can, and the consumer can detect an outdated or wrong hash.
    function test_Documents_RecordingRulesAndConsumerVerification() public {
        _createBatch();

        // Producer attaches a second document while it still holds the batch.
        producerCaller.callRecordDocumentHash(chain, BATCH_ID, "QmProcessingReportHash111", "ProcessingReport");

        require(consumerCaller.callVerifyLatestDocumentHash(chain, BATCH_ID, "QmProcessingReportHash111"), "Latest hash should verify");
        require(!consumerCaller.callVerifyLatestDocumentHash(chain, BATCH_ID, HIDE_HASH), "Old hash is no longer the latest");
        require(!consumerCaller.callVerifyLatestDocumentHash(chain, BATCH_ID, "QmTamperedHash"), "Unknown hash must fail");
        require(!consumerCaller.callVerifyLatestDocumentHash(chain, BATCH_ID, ""), "Empty hash must fail");

        // Other roles cannot attach documents.
        Caller[3] memory nonDocumentRoles = [unauthorizedCaller, distributorCaller, retailerCaller];

        for (uint256 i = 0; i < nonDocumentRoles.length; i++) {
            try nonDocumentRoles[i].callRecordDocumentHash(chain, BATCH_ID, "QmFakeHash", "Fake") {
                revert("Expected revert for unauthorized document hash");
            } catch Error(string memory reason) {
                _assertReason(reason, "AccessDenied: Only Producer or JAKIM can record document hashes");
            }
        }

        // An empty hash is rejected.
        try producerCaller.callRecordDocumentHash(chain, BATCH_ID, "", "Empty") {
            revert("Expected revert for empty hash");
        } catch Error(string memory reason) {
            _assertReason(reason, "InvalidInput: IPFS hash cannot be empty");
        }

        // After custody moves on, the Producer can no longer attach documents, but JAKIM still can.
        _certifyBatch();
        _handToDistributor();

        try producerCaller.callRecordDocumentHash(chain, BATCH_ID, "QmLateHash", "Late") {
            revert("Expected revert for Producer without custody");
        } catch Error(string memory reason) {
            _assertReason(reason, "AccessDenied: Producer must hold custody to attach document");
        }

        jakimCaller.callRecordDocumentHash(chain, BATCH_ID, "QmJakimFollowUpHash", "FollowUp");

        // The full history keeps every hash in the order it was recorded.
        string[] memory history = consumerCaller.callGetBatchDocumentHashes(chain, BATCH_ID);
        require(history.length == 4, "Expected four document hashes");
        require(_same(history[0], HIDE_HASH), "History[0] wrong");
        require(_same(history[1], "QmProcessingReportHash111"), "History[1] wrong");
        require(_same(history[2], CERT_HASH), "History[2] wrong");
        require(_same(history[3], "QmJakimFollowUpHash"), "History[3] wrong");
    }

    // =====================================================================
    // Helper functions
    // =====================================================================

    // Producer registers the sample batch.
    function _createBatch() internal {
        producerCaller.callCreateBatch(chain, BATCH_ID, PRODUCT, HIDE_HASH);
    }

    // JAKIM certifies the sample batch.
    function _certifyBatch() internal {
        jakimCaller.callCertifyHalal(chain, BATCH_ID, CERT_REF, CERT_HASH);
    }

    // Producer hands the (already certified) sample batch to the distributor.
    function _handToDistributor() internal {
        producerCaller.callTransferCustody(chain, BATCH_ID, address(distributorCaller));
    }

    // Reads the sample batch as the consumer (an account with no role).
    function _getBatch() internal view returns (HalalLeatherSupplyChain.LeatherBatch memory) {
        return consumerCaller.callGetBatchDetails(chain, BATCH_ID);
    }

    // Compares two strings by hash.
    function _same(string memory a, string memory b) internal pure returns (bool) {
        return keccak256(bytes(a)) == keccak256(bytes(b));
    }

    // Fails the test if the revert reason is not the expected one, and prints the reason as evidence.
    function _assertReason(string memory actual, string memory expected) internal pure {
        console.log("Rejected as expected:", actual);
        require(_same(actual, expected), string.concat("Unexpected revert reason: ", actual));
    }

    // Converts an address into the 32-byte form used for indexed addresses in log topics.
    function _toTopic(address account) internal pure returns (bytes32) {
        return bytes32(uint256(uint160(account)));
    }

    // Keeps only the events that the supply chain emitted for the sample batch, in order.
    // For these events, topics[1] is the hash of the indexed batch ID.
    function _batchLogs(Vm.Log[] memory allLogs) internal view returns (Vm.Log[] memory) {
        bytes32 batchTopic = keccak256(bytes(BATCH_ID));

        uint256 count = 0;
        for (uint256 i = 0; i < allLogs.length; i++) {
            if (_isBatchLog(allLogs[i], batchTopic)) count++;
        }

        Vm.Log[] memory result = new Vm.Log[](count);
        uint256 next = 0;
        for (uint256 i = 0; i < allLogs.length; i++) {
            if (_isBatchLog(allLogs[i], batchTopic)) {
                result[next] = allLogs[i];
                next++;
            }
        }
        return result;
    }

    function _isBatchLog(Vm.Log memory log, bytes32 batchTopic) internal view returns (bool) {
        return log.emitter == address(chain) && log.topics.length > 1 && log.topics[1] == batchTopic;
    }
}
