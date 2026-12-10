// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "../BaseIndexDefinitionRegistry.sol";

interface Vm {
    function chainId(uint256 newChainId) external;
}

contract BaseIndexDefinitionRegistryTest {
    Vm private constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    BaseIndexDefinitionRegistry private registry;

    function setUp() public {
        registry = new BaseIndexDefinitionRegistry();
    }

    function testPublishAndReadVersionedDefinition() public {
        bytes32 indexId = keccak256("ppc-index-1");
        bytes32 manifestHash = keccak256("canonical-manifest-v1");
        uint64 version = registry.publishDefinition(indexId, manifestHash, "ipfs://manifest-v1");
        require(version == 1, "first version must be 1");

        (uint64 latest, bytes32 storedHash, string memory uri, uint64 publishedAt) =
            registry.getLatestDefinition(address(this), indexId);
        require(latest == 1, "latest version mismatch");
        require(storedHash == manifestHash, "manifest hash mismatch");
        require(keccak256(bytes(uri)) == keccak256(bytes("ipfs://manifest-v1")), "URI mismatch");
        require(publishedAt > 0, "timestamp missing");
    }

    function testNewVersionPreservesPriorVersion() public {
        bytes32 indexId = keccak256("ppc-index-2");
        bytes32 firstHash = keccak256("manifest-v1");
        bytes32 secondHash = keccak256("manifest-v2");
        registry.publishDefinition(indexId, firstHash, "ipfs://v1");
        registry.publishDefinition(indexId, secondHash, "ipfs://v2");

        (bytes32 oldHash, string memory oldUri,) = registry.getDefinition(address(this), indexId, 1);
        (uint64 latest, bytes32 newHash, string memory newUri,) = registry.getLatestDefinition(address(this), indexId);
        require(oldHash == firstHash, "prior hash overwritten");
        require(keccak256(bytes(oldUri)) == keccak256(bytes("ipfs://v1")), "prior URI overwritten");
        require(latest == 2 && newHash == secondHash, "latest version mismatch");
        require(keccak256(bytes(newUri)) == keccak256(bytes("ipfs://v2")), "latest URI mismatch");
    }

    function testRejectsZeroIdentifiersAndEmptyUri() public {
        (bool zeroIndex,) = address(registry).call(
            abi.encodeWithSelector(registry.publishDefinition.selector, bytes32(0), keccak256("x"), "ipfs://x")
        );
        (bool zeroHash,) = address(registry).call(
            abi.encodeWithSelector(registry.publishDefinition.selector, keccak256("x"), bytes32(0), "ipfs://x")
        );
        (bool emptyUri,) = address(registry).call(
            abi.encodeWithSelector(registry.publishDefinition.selector, keccak256("x"), keccak256("y"), "")
        );
        require(!zeroIndex && !zeroHash && !emptyUri, "invalid definition accepted");
    }

    function testDeploymentRejectsBaseMainnet() public {
        vm.chainId(1);
        (bool success,) = address(this).call(abi.encodeWithSelector(this.deployRegistry.selector));
        vm.chainId(31337);
        require(!success, "mainnet deployment must be blocked");
    }

    function testDeploymentAllowsBaseSepolia() public {
        vm.chainId(84532);
        address deployed = address(new BaseIndexDefinitionRegistry());
        vm.chainId(31337);
        require(deployed != address(0), "Base Sepolia deployment failed");
    }

    function deployRegistry() external returns (address) {
        return address(new BaseIndexDefinitionRegistry());
    }

    function testPublishersHaveSeparateNamespaces() public {
        bytes32 indexId = keccak256("same-index-id");
        registry.publishDefinition(indexId, keccak256("publisher-a"), "ipfs://a");
        OtherIndexPublisher other = new OtherIndexPublisher(registry);
        other.publish(indexId, keccak256("publisher-b"), "ipfs://b");
        (bytes32 first,,) = registry.getDefinition(address(this), indexId, 1);
        (bytes32 second,,) = registry.getDefinition(address(other), indexId, 1);
        require(first != second, "publisher namespaces collided");
    }
}

contract OtherIndexPublisher {
    BaseIndexDefinitionRegistry private immutable registry;
    constructor(BaseIndexDefinitionRegistry target) { registry = target; }
    function publish(bytes32 id, bytes32 hash, string calldata uri) external {
        registry.publishDefinition(id, hash, uri);
    }
}
