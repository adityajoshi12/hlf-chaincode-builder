# Hyperledger Fabric Chaincode Studio

A visual node-based IDE for designing, validating, simulating, and exporting production-ready **Hyperledger Fabric** smart contracts in **Go (Contract API v2)** and **TypeScript (`fabric-contract-api`)**.

![Hyperledger Fabric Chaincode Builder Screenshot](public/hlf-chaincode-builder.png)

## Features

- **Interactive Node-Graph Canvas** (`@xyflow/react`):
  - Drag, reposition, pan, zoom, snap-to-grid, minimap, auto-layout, and Undo/Redo (`Ctrl/Cmd+Z`, `Ctrl/Cmd+Y`).
  - Wire **Guard** blocks (`Check ACL (ABAC)`, `Check Org MSP`, `Verify Signature`, `Get Creator`) into any transaction block and connect transactions to **Post-Hook Event** blocks (`Emit Event`) to generate real control flow.
- **21 Hyperledger Fabric Blocks** across 7 categories:
  - **Core**: `Init Ledger`, `Custom Transaction`
  - **Asset Operations**: `Create`, `Read`, `Update`, `Delete`, `Transfer Ownership`, `Query All`, `Asset History` (`GetHistoryForKey`), `CouchDB Rich Query` (with Mango selector builder, pagination, and index generation)
  - **State Management**: `Put State`, `Get State`, `Delete State`, `Get State Range`, `Composite Key` (create & partial query)
  - **Private Data Collections (PDC)**: `Put Private Data`, `Get Private Data` / `GetPrivateDataHash`, plus auto-generated `collections_config.json`
  - **Identity & Access**: `Check ACL (ABAC)`, `Check Org MSP`, `Get Creator`
  - **Cryptography**: `Verify Signature` (ECDSA ASN.1 & SHA-256)
  - **Events**: `Emit Event` (`SetEvent`)
- **Multi-Asset Schema Designer**:
  - Define multiple asset models (e.g., `Product`, `Shipment`, `PatientRecord`) with configurable fields, Go/TS types, JSON tags, and primary ledger key selection.
- **Multi-Language & Production Package Export (`.zip`)**:
  - Switch seamlessly between **Go (`fabric-contract-api-go/v2`)** and **TypeScript (`fabric-contract-api`)**.
  - Live syntax-highlighted split-pane code preview that highlights and scrolls to the selected block's generated method.
  - Download a complete ready-to-deploy `.zip` package containing chaincode source, `go.mod` / `package.json`, unit test scaffold, CCaaS `Dockerfile`, `collections_config.json` (when PDC blocks are used), CouchDB index JSONs, and a tailored `README.md` with exact `peer lifecycle chaincode` & `peer chaincode invoke/query` CLI commands.
- **Real-Time Validation Diagnostics**:
  - Detects invalid identifiers, Go keyword collisions, duplicate function names, unattached guards, invalid Mango JSON selectors, and missing fields—with one-click node focus.
- **In-Browser Fabric Ledger Simulator**:
  - Test-drive your designed chaincode right in the browser with zero Docker setup.
  - Configure mock caller identity (Org MSP ID, X.509 Client ID, ABAC attributes), invoke transactions, verify guard enforcement, and inspect live **World State**, **Private Data Collections**, **Transaction Audit Log**, and **Emitted Events**.
- **Domain Templates & Backward-Compatible Project Import/Export**:
  - Built-in templates for Basic CRUD, CRUD + ABAC & Events, Multi-Asset Supply Chain, Healthcare EHR (PDC + ABAC), Land & Property Registry (CouchDB + History), and Carbon Credit Ledger.
  - Automatically migrates legacy v1 project JSON exports and `localStorage` state.

## Development

### Built With

- React 19 & Vite 6
- `@xyflow/react` (React Flow)
- TailwindCSS & Lucide React icons
- PrismJS (syntax highlighting) & JSZip (package export)
- Vitest (automated unit & simulator tests)

### Scripts

- `npm run dev`: Start development server
- `npm run build`: Build for production
- `npm run preview`: Preview production build
- `npm run lint`: Run ESLint
- `npm test`: Run Vitest unit & integration test suite

## License

This project is licensed under the MIT License.
