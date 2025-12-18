pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract ResourceVault is ZamaEthereumConfig {
    
    struct AllocationData {
        string allocationId;                    
        euint32 encryptedAllocation;        
        uint256 publicAllocation1;          
        uint256 publicAllocation2;          
        string description;            
        address creator;               
        uint256 timestamp;             
        uint32 decryptedAllocation; 
        bool isVerified; 
    }
    

    mapping(string => AllocationData) public allocationData;
    
    string[] public allocationIds;
    
    event AllocationDataCreated(string indexed allocationId, address indexed creator);
    event DecryptionVerified(string indexed allocationId, uint32 decryptedAllocation);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createAllocationData(
        string calldata allocationId,
        string calldata name,
        externalEuint32 encryptedAllocation,
        bytes calldata inputProof,
        uint256 publicAllocation1,
        uint256 publicAllocation2,
        string calldata description
    ) external {
        require(bytes(allocationData[allocationId].allocationId).length == 0, "Allocation data already exists");
        
        require(FHE.isInitialized(FHE.fromExternal(encryptedAllocation, inputProof)), "Invalid encrypted input");
        
        allocationData[allocationId] = AllocationData({
            allocationId: allocationId,
            encryptedAllocation: FHE.fromExternal(encryptedAllocation, inputProof),
            publicAllocation1: publicAllocation1,
            publicAllocation2: publicAllocation2,
            description: description,
            creator: msg.sender,
            timestamp: block.timestamp,
            decryptedAllocation: 0,
            isVerified: false
        });
        
        FHE.allowThis(allocationData[allocationId].encryptedAllocation);
        
        FHE.makePubliclyDecryptable(allocationData[allocationId].encryptedAllocation);
        
        allocationIds.push(allocationId);
        
        emit AllocationDataCreated(allocationId, msg.sender);
    }
    
    function verifyDecryption(
        string calldata allocationId, 
        bytes memory abiEncodedClearValue,
        bytes memory decryptionProof
    ) external {
        require(bytes(allocationData[allocationId].allocationId).length > 0, "Allocation data does not exist");
        require(!allocationData[allocationId].isVerified, "Data already verified");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(allocationData[allocationId].encryptedAllocation);
        
        FHE.checkSignatures(cts, abiEncodedClearValue, decryptionProof);
        
        uint32 decodedValue = abi.decode(abiEncodedClearValue, (uint32));
        
        allocationData[allocationId].decryptedAllocation = decodedValue;
        allocationData[allocationId].isVerified = true;
        
        emit DecryptionVerified(allocationId, decodedValue);
    }
    
    function getEncryptedAllocation(string calldata allocationId) external view returns (euint32) {
        require(bytes(allocationData[allocationId].allocationId).length > 0, "Allocation data does not exist");
        return allocationData[allocationId].encryptedAllocation;
    }
    
    function getAllocationData(string calldata allocationId) external view returns (
        string memory allocationId,
        uint256 publicAllocation1,
        uint256 publicAllocation2,
        string memory description,
        address creator,
        uint256 timestamp,
        bool isVerified,
        uint32 decryptedAllocation
    ) {
        require(bytes(allocationData[allocationId].allocationId).length > 0, "Allocation data does not exist");
        AllocationData storage data = allocationData[allocationId];
        
        return (
            data.allocationId,
            data.publicAllocation1,
            data.publicAllocation2,
            data.description,
            data.creator,
            data.timestamp,
            data.isVerified,
            data.decryptedAllocation
        );
    }
    
    function getAllAllocationIds() external view returns (string[] memory) {
        return allocationIds;
    }
    
    function isAvailable() public pure returns (bool) {
        return true;
    }
}