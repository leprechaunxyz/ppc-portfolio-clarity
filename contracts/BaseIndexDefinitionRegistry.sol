// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title BaseIndexDefinitionRegistry
/// @notice Anchors versioned, non-custodial PPC index definitions on Base Sepolia.
/// @dev This is NOT an ERC-20 share token. It does not custody assets, mint shares,
///      promise NAV, provide redemption, or execute rebalances.
contract BaseIndexDefinitionRegistry {
    error UnsupportedChain(uint256 chainId);
    error InvalidIndexId();
    error InvalidManifestHash();
    error InvalidMetadataURI();

    struct DefinitionVersion {
        bytes32 manifestHash;
        string metadataURI;
        uint64 publishedAt;
    }

    uint256 public constant BASE_SEPOLIA_CHAIN_ID = 84532;
    uint256 public constant MAX_METADATA_URI_LENGTH = 512;

    mapping(address publisher => mapping(bytes32 indexId => uint64 version)) public latestVersion;
    mapping(address publisher => mapping(bytes32 indexId => mapping(uint64 version => DefinitionVersion))) private definitions;

    event DefinitionPublished(
        address indexed publisher,
        bytes32 indexed indexId,
        uint64 indexed version,
        bytes32 manifestHash,
        string metadataURI,
        uint64 publishedAt
    );

    constructor() {
        // Local Foundry tests use 31337. Deployment is restricted to Base Sepolia.
        if (block.chainid != BASE_SEPOLIA_CHAIN_ID && block.chainid != 31337) {
            revert UnsupportedChain(block.chainid);
        }
    }

    function publishDefinition(bytes32 indexId, bytes32 manifestHash, string calldata metadataURI)
        external
        returns (uint64 version)
    {
        if (indexId == bytes32(0)) revert InvalidIndexId();
        if (manifestHash == bytes32(0)) revert InvalidManifestHash();
        uint256 uriLength = bytes(metadataURI).length;
        if (uriLength == 0 || uriLength > MAX_METADATA_URI_LENGTH) revert InvalidMetadataURI();

        version = latestVersion[msg.sender][indexId] + 1;
        latestVersion[msg.sender][indexId] = version;
        uint64 publishedAt = uint64(block.timestamp);
        definitions[msg.sender][indexId][version] = DefinitionVersion({
            manifestHash: manifestHash,
            metadataURI: metadataURI,
            publishedAt: publishedAt
        });

        emit DefinitionPublished(msg.sender, indexId, version, manifestHash, metadataURI, publishedAt);
    }

    function getDefinition(address publisher, bytes32 indexId, uint64 version)
        external
        view
        returns (bytes32 manifestHash, string memory metadataURI, uint64 publishedAt)
    {
        DefinitionVersion storage item = definitions[publisher][indexId][version];
        return (item.manifestHash, item.metadataURI, item.publishedAt);
    }

    function getLatestDefinition(address publisher, bytes32 indexId)
        external
        view
        returns (uint64 version, bytes32 manifestHash, string memory metadataURI, uint64 publishedAt)
    {
        version = latestVersion[publisher][indexId];
        DefinitionVersion storage item = definitions[publisher][indexId][version];
        return (version, item.manifestHash, item.metadataURI, item.publishedAt);
    }
}
