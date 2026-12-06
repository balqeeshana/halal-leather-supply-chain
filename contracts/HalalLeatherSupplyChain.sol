
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

// Tracks halal leather batches from production until they reach retailers.
// Documents are stored on IPFS, while their hashes and supply chain updates
// are recorded on the blockchain.
contract HalalLeatherSupplyChain {

    // Defines the roles that can participate in the supply chain.
    enum Role {
        None,
        Producer,
        JAKIM,
        Distributor,
        Retailer
    }

    // Tracks whether a batch is still awaiting certification or has been certified.
    enum HalalStatus {
        Pending,
        Certified
    }

    // Shows the current stage of a batch in the delivery process.
    enum SupplyStatus {
        Created,
        InTransit,
        AtRetailer
    }

    // Stores the details and current state of each leather batch.
    struct LeatherBatch {
        string batchId;
        string productDetails;
        address currentCustodian;
        HalalStatus halalStatus;
        string certificateRefId;
        string documentIpfsHash; // Latest IPFS hash linked to the batch.
        SupplyStatus supplyStatus;
        bool exists;
        uint256 createdAt;
        uint256 updatedAt;
    }

    // The admin is the account that deploys the smart contract.
    address public immutable admin;

    // Links each participant's wallet address to their assigned role.
    mapping(address => Role) public roles;

    // Stores each batch's details using its batch ID as the key.
    mapping(string => LeatherBatch) private batches;

    // Keeps a history of all document hashes recorded for each batch.
    mapping(string => string[]) private batchDocumentHashes;

    // Keeps a list of all batch IDs created in the system.
    string[] private allBatchIds;

    // Emitted whenever an admin assigns or changes a participant's role.
    event RoleAssigned(
        address indexed account,
        Role indexed role,
        address indexed assignedBy,
        uint256 timestamp
    );

    // Emitted when a producer registers a new leather batch.
    event BatchCreated(
        string indexed batchIdIndexed,
        string batchId,
        string productDetails,
        address indexed producer,
        string documentIpfsHash,
        uint256 timestamp
    );

    // Emitted whenever a new document hash is added to a batch.
    event DocumentHashRecorded(
        string indexed batchIdIndexed,
        string batchId,
        string ipfsHash,
        string docType,
        address indexed recordedBy,
        uint256 timestamp
    );

    // Emitted when JAKIM records halal certification for a batch.
    event HalalCertified(
        string indexed batchIdIndexed,
        string batchId,
        string certificateRefId,
        string certificateIpfsHash,
        address indexed certifier,
        uint256 timestamp
    );

    // Emitted whenever custody of a batch is transferred to another participant.
    event CustodyTransferred(
        string indexed batchIdIndexed,
        string batchId,
        address indexed fromCustodian,
        address indexed toCustodian,
        SupplyStatus currentStatus,
        uint256 timestamp
    );

    // Emitted whenever the supply status of a batch is updated.
    event StatusUpdated(
        string indexed batchIdIndexed,
        string batchId,
        SupplyStatus previousStatus,
        SupplyStatus newStatus,
        address indexed updatedBy,
        uint256 timestamp
    );

    // Restricts a function to the admin who deployed the contract.
    modifier onlyAdmin() {
        require(msg.sender == admin, "AccessDenied: Caller is not Admin");
        _;
    }

    // Checks whether the caller has the required role.
    modifier onlyRole(Role requiredRole) {
        require(roles[msg.sender] == requiredRole, "AccessDenied: Invalid role");
        _;
    }

    // Checks that the batch ID is valid and the batch exists.
    modifier batchExists(string calldata batchId) {
        require(bytes(batchId).length > 0, "InvalidInput: Batch ID required");
        require(batches[batchId].exists, "BatchNotFound: Batch does not exist");
        _;
    }

    // Allows only the participant currently responsible for the batch to proceed.
    modifier onlyCustodian(string calldata batchId) {
        require(
            batches[batchId].currentCustodian == msg.sender,
            "AccessDenied: Caller is not current custodian"
        );
        _;
    }

    constructor() {
        admin = msg.sender;
        emit RoleAssigned(msg.sender, Role.None, msg.sender, block.timestamp);
    }

    // Allows the admin to assign, change, or remove participant roles.
    // Role.None can be used to remove an existing role.
    function assignRole(address account, Role role) external onlyAdmin {
        require(account != address(0), "InvalidAddress: Zero address not allowed");
        roles[account] = role;
        emit RoleAssigned(account, role, msg.sender, block.timestamp);
    }

    function createBatch(
        string calldata batchId,
        string calldata productDetails,
        string calldata initialIpfsHash
    ) external onlyRole(Role.Producer) {
        require(bytes(batchId).length > 0, "InvalidInput: Batch ID cannot be empty");
        require(bytes(productDetails).length > 0, "InvalidInput: Product details required");
        require(!batches[batchId].exists, "DuplicateBatch: Batch ID already exists");

        // Register a new batch with the producer as its first custodian.
        // All new batches begin with Pending certification and Created supply status.
        batches[batchId] = LeatherBatch({
            batchId: batchId,
            productDetails: productDetails,
            currentCustodian: msg.sender,
            halalStatus: HalalStatus.Pending,
            certificateRefId: "",
            documentIpfsHash: initialIpfsHash,
            supplyStatus: SupplyStatus.Created,
            exists: true,
            createdAt: block.timestamp,
            updatedAt: block.timestamp
        });

        allBatchIds.push(batchId);

        // Save the initial document hash if one was provided.
        if (bytes(initialIpfsHash).length > 0) {
            batchDocumentHashes[batchId].push(initialIpfsHash);
            emit DocumentHashRecorded(
                batchId,
                batchId,
                initialIpfsHash,
                "HideOriginOrAudit",
                msg.sender,
                block.timestamp
            );
        }

        emit BatchCreated(
            batchId,
            batchId,
            productDetails,
            msg.sender,
            initialIpfsHash,
            block.timestamp
        );
    }

    function recordDocumentHash(
        string calldata batchId,
        string calldata ipfsHash,
        string calldata docType
    ) external batchExists(batchId) {
        Role callerRole = roles[msg.sender];

        // Only producers and JAKIM are allowed to add document hashes.
        require(
            callerRole == Role.Producer || callerRole == Role.JAKIM,
            "AccessDenied: Only Producer or JAKIM can record document hashes"
        );
        require(bytes(ipfsHash).length > 0, "InvalidInput: IPFS hash cannot be empty");

        // Producers must still hold the batch to add documents.
        // JAKIM can add certification records even after custody is transferred.
        if (callerRole == Role.Producer) {
            require(
                batches[batchId].currentCustodian == msg.sender,
                "AccessDenied: Producer must hold custody to attach document"
            );
        }

        // Update the latest hash and keep the previous hashes in the document history.
        batches[batchId].documentIpfsHash = ipfsHash;
        batches[batchId].updatedAt = block.timestamp;
        batchDocumentHashes[batchId].push(ipfsHash);

        emit DocumentHashRecorded(
            batchId,
            batchId,
            ipfsHash,
            docType,
            msg.sender,
            block.timestamp
        );
    }

    function certifyHalal(
        string calldata batchId,
        string calldata certificateRefId,
        string calldata certificateIpfsHash
    ) external onlyRole(Role.JAKIM) batchExists(batchId) {
        LeatherBatch storage batch = batches[batchId];

        // A batch can only receive halal certification once.
        require(
            batch.halalStatus != HalalStatus.Certified,
            "AlreadyCertified: Halal certification already issued for this batch"
        );
        require(
            bytes(certificateRefId).length > 0,
            "InvalidInput: Certificate reference ID required"
        );

        batch.halalStatus = HalalStatus.Certified;
        batch.certificateRefId = certificateRefId;
        batch.updatedAt = block.timestamp;

        // Save the certificate hash if a document was provided.
        if (bytes(certificateIpfsHash).length > 0) {
            batch.documentIpfsHash = certificateIpfsHash;
            batchDocumentHashes[batchId].push(certificateIpfsHash);
            emit DocumentHashRecorded(
                batchId,
                batchId,
                certificateIpfsHash,
                "HalalCertificate",
                msg.sender,
                block.timestamp
            );
        }

        emit HalalCertified(
            batchId,
            batchId,
            certificateRefId,
            certificateIpfsHash,
            msg.sender,
            block.timestamp
        );
    }

    function transferCustody(
        string calldata batchId,
        address nextCustodian
    ) external batchExists(batchId) onlyCustodian(batchId) {
        require(nextCustodian != address(0), "InvalidAddress: Next custodian cannot be zero");
        require(nextCustodian != msg.sender, "InvalidTransfer: Cannot transfer to self");

        LeatherBatch storage batch = batches[batchId];

        // Only certified batches can be transferred to the next participant.
        require(
            batch.halalStatus == HalalStatus.Certified,
            "NotCertified: Batch must be Halal-certified before custody transfer"
        );

        // Enforce the required transfer order: Producer -> Distributor -> Retailer.
        Role callerRole = roles[msg.sender];
        if (callerRole == Role.Producer) {
            require(
                roles[nextCustodian] == Role.Distributor,
                "InvalidRecipient: Producer can only transfer to a Distributor"
            );
        } else if (callerRole == Role.Distributor) {

            require(
                roles[nextCustodian] == Role.Retailer,
                "InvalidRecipient: Distributor can only transfer to a Retailer"
            );

             // Distributor must mark the batch as InTransit before transferring it.
            require(
                batch.supplyStatus == SupplyStatus.InTransit,
                "InvalidStatus: Batch must be InTransit before transfer to Retailer"
            );
        } else {
            revert("AccessDenied: Caller role cannot transfer custody");
        }

        address previousCustodian = batch.currentCustodian;
        batch.currentCustodian = nextCustodian;
        batch.updatedAt = block.timestamp;

        emit CustodyTransferred(
            batchId,
            batchId,
            previousCustodian,
            nextCustodian,
            batch.supplyStatus,
            block.timestamp
        );
    }

    
    function updateStatus(
        string calldata batchId,
        SupplyStatus newStatus
    ) external batchExists(batchId) onlyCustodian(batchId) {
        LeatherBatch storage batch = batches[batchId];
        SupplyStatus previousStatus = batch.supplyStatus;

        require(newStatus != previousStatus, "InvalidStatus: Status is already set");

        // Allow each participant to update only the status for their delivery stage.
        Role callerRole = roles[msg.sender];

        if (callerRole == Role.Distributor) {

            // Distributor can only update Created batches to InTransit.
            require(
                previousStatus == SupplyStatus.Created,
                "InvalidTransition: Batch must be Created before InTransit"
            );

            require(
                newStatus == SupplyStatus.InTransit,
                "InvalidTransition: Distributor can only set status to InTransit"
            );

        } else if (callerRole == Role.Retailer) {

            // Retailer can only update InTransit batches to AtRetailer.
            require(
                previousStatus == SupplyStatus.InTransit,
                "InvalidTransition: Batch must be InTransit before AtRetailer"
            );

            require(
                newStatus == SupplyStatus.AtRetailer,
                "InvalidTransition: Retailer can only set status to AtRetailer"
            );

        } else {
            revert("AccessDenied: Caller role cannot update logistics status");
        }

        batch.supplyStatus = newStatus;
        batch.updatedAt = block.timestamp;

        emit StatusUpdated(
            batchId,
            batchId,
            previousStatus,
            newStatus,
            msg.sender,
            block.timestamp
        );
    }


    // Returns all stored details for a specific batch.
    function getBatchDetails(string calldata batchId)
        external
        view
        batchExists(batchId)
        returns (LeatherBatch memory)
    {
        return batches[batchId];
    }

    // Returns the full history of document hashes linked to a batch.
    function getBatchDocumentHashes(string calldata batchId)
        external
        view
        batchExists(batchId)
        returns (string[] memory)
    {
        return batchDocumentHashes[batchId];
    }

    // Checks whether a provided IPFS hash matches the latest hash stored on-chain.
    function verifyLatestDocumentHash(
        string calldata batchId,
        string calldata candidateIpfsHash
    ) external view batchExists(batchId) returns (bool) {
        string memory storedHash = batches[batchId].documentIpfsHash;

        if (bytes(storedHash).length == 0 || bytes(candidateIpfsHash).length == 0) {
            return false;
        }

        return keccak256(bytes(storedHash)) == keccak256(bytes(candidateIpfsHash));
    }

    // Returns the IDs of all batches registered in the system.
    function getAllBatchIds() external view returns (string[] memory) {
        return allBatchIds;
    }
}
