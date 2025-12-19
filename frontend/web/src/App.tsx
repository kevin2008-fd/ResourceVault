import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface VaultData {
  id: string;
  name: string;
  encryptedBudget: string;
  publicAllocation: number;
  publicSpent: number;
  description: string;
  timestamp: number;
  creator: string;
  isVerified: boolean;
  decryptedValue: number;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [vaults, setVaults] = useState<VaultData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingVault, setCreatingVault] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending", 
    message: "" 
  });
  const [newVaultData, setNewVaultData] = useState({ name: "", budget: "", allocation: "", description: "" });
  const [selectedVault, setSelectedVault] = useState<VaultData | null>(null);
  const [decryptedData, setDecryptedData] = useState<{ budget: number | null }>({ budget: null });
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [showConnectPrompt, setShowConnectPrompt] = useState(false);
  const [operationHistory, setOperationHistory] = useState<string[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [stats, setStats] = useState({ total: 0, verified: 0, totalAllocation: 0, avgSpent: 0 });

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting } = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) return;
      if (isInitialized || fhevmInitializing) return;
      try {
        setFhevmInitializing(true);
        await initialize();
        addHistory("FHEVM initialized");
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };
    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  const addHistory = (action: string) => {
    setOperationHistory(prev => [`${new Date().toLocaleTimeString()}: ${action}`, ...prev.slice(0, 9)]);
  };

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };
    loadDataAndContract();
  }, [isConnected]);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        setVaults([]);
        return;
      }
      const businessIds = await contract.getAllBusinessIds();
      const vaultsList: VaultData[] = [];
      let totalAllocation = 0;
      let totalSpent = 0;
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          const vault = {
            id: businessId,
            name: businessData.name,
            encryptedBudget: businessId,
            publicAllocation: Number(businessData.publicValue1) || 0,
            publicSpent: Number(businessData.publicValue2) || 0,
            description: businessData.description,
            timestamp: Number(businessData.timestamp),
            creator: businessData.creator,
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0
          };
          vaultsList.push(vault);
          totalAllocation += vault.publicAllocation;
          totalSpent += vault.publicSpent;
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      setVaults(vaultsList);
      setStats({
        total: vaultsList.length,
        verified: vaultsList.filter(v => v.isVerified).length,
        totalAllocation,
        avgSpent: vaultsList.length > 0 ? totalSpent / vaultsList.length : 0
      });
      addHistory(`Loaded ${vaultsList.length} vaults`);
    } catch (e) {
      console.error('Failed to load data from blockchain:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setVaults([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const handleIsAvailable = async () => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet first" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      const available = await contract.isAvailable();
      if (available) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Contract is available" 
        });
        addHistory("Checked contract availability");
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      }
    } catch (e) {
      console.error('Failed to check availability:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Availability check failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to create" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM initializing" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    setShowCreateModal(true);
  };

  const createVault = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    setCreatingVault(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating vault with FHE..." });
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract");
      const budgetValue = parseInt(newVaultData.budget) || 0;
      const businessId = `vault-${Date.now()}`;
      const encryptedResult = await encrypt(contractAddress, address, budgetValue);
      const tx = await contract.createBusinessData(
        businessId,
        newVaultData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        parseInt(newVaultData.allocation) || 0,
        0,
        newVaultData.description
      );
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for transaction..." });
      await tx.wait();
      setTransactionStatus({ visible: true, status: "success", message: "Vault created!" });
      addHistory(`Created vault: ${newVaultData.name}`);
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      await loadData();
      setShowCreateModal(false);
      setNewVaultData({ name: "", budget: "", allocation: "", description: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Submission failed";
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingVault(false); 
    }
  };

  const handleDecryptClick = async (vaultId: string) => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    return await decryptData(vaultId);
  };

  const decryptData = async (vaultId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    setIsDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      const businessData = await contractRead.getBusinessData(vaultId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        return storedValue;
      }
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      const encryptedValueHandle = await contractRead.getEncryptedValue(vaultId);
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(vaultId, abiEncodedClearValues, decryptionProof)
      );
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying decryption..." });
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      await loadData();
      setTransactionStatus({ visible: true, status: "success", message: "Data decrypted successfully!" });
      addHistory(`Decrypted vault: ${vaultId}`);
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      return Number(clearValue);
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data is already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        await loadData();
        return null;
      }
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Loading encrypted vault system...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>Vault Resource Planner</h1>
        </div>
        <div className="header-actions">
          <button 
            onClick={handleIsAvailable} 
            className={`action-btn ${!isConnected ? 'disabled' : ''}`}
            title="Check contract availability"
          >
            Check Contract
          </button>
          <button 
            onClick={handleCreateClick} 
            className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
            title={!isConnected ? "Connect wallet to create" : !isInitialized ? "FHEVM initializing" : ""}
          >
            + New Vault
          </button>
          <button 
            onClick={() => setShowHistory(!showHistory)} 
            className="history-btn"
          >
            {showHistory ? "Hide History" : "Show History"}
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>

      {showHistory && (
        <div className="history-panel">
          <h3>Operation History</h3>
          <div className="history-list">
            {operationHistory.length === 0 ? (
              <p>No operations yet</p>
            ) : (
              operationHistory.map((op, idx) => (
                <div key={idx} className="history-item">{op}</div>
              ))
            )}
          </div>
        </div>
      )}

      <div className="dashboard-container">
        <div className="stats-panel">
          <div className="stat-card">
            <h3>Total Vaults</h3>
            <div className="stat-value">{stats.total}</div>
          </div>
          <div className="stat-card">
            <h3>Verified Data</h3>
            <div className="stat-value">{stats.verified}/{stats.total}</div>
          </div>
          <div className="stat-card">
            <h3>Total Allocation</h3>
            <div className="stat-value">{stats.totalAllocation}</div>
          </div>
          <div className="stat-card">
            <h3>Avg Spent</h3>
            <div className="stat-value">{stats.avgSpent.toFixed(1)}</div>
          </div>
        </div>

        <div className="chart-panel">
          <h3>Budget Allocation</h3>
          <div className="chart-container">
            {vaults.map(vault => (
              <div key={vault.id} className="chart-bar" style={{ height: `${vault.publicAllocation / Math.max(1, stats.totalAllocation) * 100}%` }}>
                <div className="bar-label">{vault.name}</div>
                <div className="bar-value">{vault.publicAllocation}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="vaults-panel">
          <div className="panel-header">
            <h3>Vault Resources</h3>
            <button 
              onClick={loadData} 
              className="refresh-btn" 
              disabled={isRefreshing}
            >
              {isRefreshing ? "Refreshing..." : "Refresh"}
            </button>
          </div>
          <div className="vaults-list">
            {vaults.length === 0 ? (
              <div className="no-vaults">
                <p>No vaults found</p>
                <button 
                  className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                  onClick={handleCreateClick}
                  title={!isConnected ? "Connect wallet to create" : !isInitialized ? "FHEVM initializing" : ""}
                >
                  {!isConnected ? "Connect Wallet to Create" : "Create First Vault"}
                </button>
              </div>
            ) : vaults.map((vault, index) => (
              <div 
                className={`vault-item ${selectedVault?.id === vault.id ? "selected" : ""} ${vault.isVerified ? "verified" : ""}`} 
                key={index}
                onClick={() => setSelectedVault(vault)}
              >
                <div className="vault-title">{vault.name}</div>
                <div className="vault-meta">
                  <span>Allocation: {vault.publicAllocation}</span>
                  <span>Spent: {vault.publicSpent}</span>
                </div>
                <div className="vault-status">
                  Status: {vault.isVerified ? "✅ Verified" : "🔓 Not Verified"}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {showCreateModal && (
        <ModalCreateVault 
          onSubmit={createVault} 
          onClose={() => setShowCreateModal(false)} 
          creating={creatingVault} 
          vaultData={newVaultData} 
          setVaultData={setNewVaultData}
          isEncrypting={isEncrypting}
        />
      )}

      {selectedVault && (
        <VaultDetailModal 
          vault={selectedVault} 
          onClose={() => { 
            setSelectedVault(null); 
            setDecryptedData({ budget: null }); 
          }} 
          decryptedData={decryptedData} 
          setDecryptedData={setDecryptedData} 
          isDecrypting={isDecrypting || fheIsDecrypting} 
          decryptData={() => handleDecryptClick(selectedVault.id)}
          isConnected={isConnected}
          isFhevmInitialized={isInitialized && !fhevmInitializing}
        />
      )}

      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}

      {showConnectPrompt && (
        <div className="modal-overlay">
          <div className="connect-prompt-modal">
            <div className="modal-header">
              <h2>Connect Wallet</h2>
              <button onClick={() => setShowConnectPrompt(false)} className="close-modal">&times;</button>
            </div>
            <div className="modal-body">
              <p>Connect your wallet to interact with FHE contracts</p>
              <div className="wallet-connect-center">
                <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const ModalCreateVault: React.FC<{
  onSubmit: () => void; 
  onClose: () => void; 
  creating: boolean;
  vaultData: any;
  setVaultData: (data: any) => void;
  isEncrypting: boolean;
}> = ({ onSubmit, onClose, creating, vaultData, setVaultData, isEncrypting }) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    if (name === 'budget' || name === 'allocation') {
      const intValue = value.replace(/[^\d]/g, '');
      setVaultData({ ...vaultData, [name]: intValue });
    } else {
      setVaultData({ ...vaultData, [name]: value });
    }
  };

  return (
    <div className="modal-overlay">
      <div className="create-vault-modal">
        <div className="modal-header">
          <h2>New Vault Resource</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        <div className="modal-body">
          <div className="form-group">
            <label>Vault Name *</label>
            <input 
              type="text" 
              name="name" 
              value={vaultData.name} 
              onChange={handleChange} 
              placeholder="Enter vault name..." 
            />
          </div>
          <div className="form-group">
            <label>Budget (Integer only) *</label>
            <input 
              type="number" 
              name="budget" 
              value={vaultData.budget} 
              onChange={handleChange} 
              placeholder="Enter budget..." 
              step="1"
              min="0"
            />
            <div className="data-type-label">FHE Encrypted Integer</div>
          </div>
          <div className="form-group">
            <label>Allocation *</label>
            <input 
              type="number" 
              name="allocation" 
              value={vaultData.allocation} 
              onChange={handleChange} 
              placeholder="Enter allocation..." 
              step="1"
              min="0"
            />
            <div className="data-type-label">Public Data</div>
          </div>
          <div className="form-group">
            <label>Description</label>
            <textarea 
              name="description" 
              value={vaultData.description} 
              onChange={handleChange} 
              placeholder="Enter description..." 
            />
          </div>
        </div>
        <div className="modal-footer">
          <button onClick={onClose} className="cancel-btn">Cancel</button>
          <button 
            onClick={onSubmit} 
            disabled={creating || isEncrypting || !vaultData.name || !vaultData.budget || !vaultData.allocation} 
            className="submit-btn"
          >
            {creating || isEncrypting ? "Creating..." : "Create Vault"}
          </button>
        </div>
      </div>
    </div>
  );
};

const VaultDetailModal: React.FC<{
  vault: VaultData;
  onClose: () => void;
  decryptedData: { budget: number | null };
  setDecryptedData: (value: { budget: number | null }) => void;
  isDecrypting: boolean;
  decryptData: () => Promise<number | null>;
  isConnected: boolean;
  isFhevmInitialized: boolean;
}> = ({ vault, onClose, decryptedData, setDecryptedData, isDecrypting, decryptData, isConnected, isFhevmInitialized }) => {
  const handleDecrypt = async () => {
    if (!isConnected || !isFhevmInitialized) return;
    if (decryptedData.budget !== null) { 
      setDecryptedData({ budget: null }); 
      return; 
    }
    const decrypted = await decryptData();
    if (decrypted !== null) {
      setDecryptedData({ budget: decrypted });
    }
  };

  return (
    <div className="modal-overlay">
      <div className="vault-detail-modal">
        <div className="modal-header">
          <h2>Vault Details</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        <div className="modal-body">
          <div className="vault-info">
            <div className="info-item">
              <span>Name:</span>
              <strong>{vault.name}</strong>
            </div>
            <div className="info-item">
              <span>Creator:</span>
              <strong>{vault.creator.substring(0, 6)}...{vault.creator.substring(38)}</strong>
            </div>
            <div className="info-item">
              <span>Created:</span>
              <strong>{new Date(vault.timestamp * 1000).toLocaleDateString()}</strong>
            </div>
            <div className="info-item">
              <span>Public Allocation:</span>
              <strong>{vault.publicAllocation}</strong>
            </div>
            <div className="info-item">
              <span>Public Spent:</span>
              <strong>{vault.publicSpent}</strong>
            </div>
            <div className="info-item">
              <span>Description:</span>
              <strong>{vault.description}</strong>
            </div>
          </div>
          <div className="data-section">
            <h3>Encrypted Budget Data</h3>
            <div className="data-row">
              <div className="data-label">Budget Value:</div>
              <div className="data-value">
                {vault.isVerified && vault.decryptedValue ? 
                  `${vault.decryptedValue} (Verified)` : 
                  decryptedData.budget !== null ? 
                  `${decryptedData.budget} (Decrypted)` : 
                  "🔒 FHE Encrypted"
                }
              </div>
              {!isConnected ? (
                <button 
                  className="decrypt-btn disabled"
                  title="Connect wallet to decrypt"
                >
                  🔐 Connect to Decrypt
                </button>
              ) : !isFhevmInitialized ? (
                <button 
                  className="decrypt-btn disabled"
                  title="FHEVM initializing"
                >
                  ⏳ Initializing...
                </button>
              ) : (
                <button 
                  className={`decrypt-btn ${(vault.isVerified || decryptedData.budget !== null) ? 'decrypted' : ''}`}
                  onClick={handleDecrypt} 
                  disabled={isDecrypting}
                >
                  {isDecrypting ? (
                    "🔓 Verifying..."
                  ) : vault.isVerified ? (
                    "✅ Verified"
                  ) : decryptedData.budget !== null ? (
                    "🔄 Re-verify"
                  ) : (
                    "🔓 Verify Decryption"
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
        <div className="modal-footer">
          <button onClick={onClose} className="close-btn">Close</button>
        </div>
      </div>
    </div>
  );
};

export default App;