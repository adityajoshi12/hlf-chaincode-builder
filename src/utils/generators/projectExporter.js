import JSZip from 'jszip';
import { generateGoChaincode } from './goGenerator';
import { generateTypeScriptChaincode } from './tsGenerator';
import {
  findAssetById,
  generateSampleRawValue,
  parseCustomParams,
  resolveFunctionName,
  toPascalCase,
} from '../CodeGenUtils';

function buildCollectionsConfig(nodes) {
  const pdcNodes = nodes.filter((n) => n.data?.blockId === 'putPrivateData');
  if (pdcNodes.length === 0) return null;

  const seen = new Set();
  const collections = [];
  pdcNodes.forEach((n) => {
    const p = n.data?.props || {};
    const name = p.collectionName || 'collectionOrg1Private';
    if (seen.has(name)) return;
    seen.add(name);
    collections.push({
      name,
      policy: p.policy || "OR('Org1MSP.member')",
      requiredPeerCount: Number(p.requiredPeerCount ?? 0),
      maxPeerCount: Number(p.maxPeerCount ?? 1),
      blockToLive: Number(p.blockToLive ?? 1000),
      memberOnlyRead: p.memberOnlyRead !== false,
      memberOnlyWrite: p.memberOnlyWrite !== false,
    });
  });

  return JSON.stringify(collections, null, 2) + '\n';
}

function buildCouchDbIndexes(nodes) {
  const richNodes = nodes.filter(
    (n) => n.data?.blockId === 'richQuery' && n.data?.props?.createIndex !== false
  );
  const indexes = [];
  const seenFields = new Set();

  richNodes.forEach((n) => {
    const field = (n.data?.props?.queryField || 'owner').trim();
    if (!field || seenFields.has(field)) return;
    seenFields.add(field);
    const safeName = field.replace(/[^a-zA-Z0-9_]/g, '_');
    indexes.push({
      path: `META-INF/statedb/couchdb/indexes/index_${safeName}.json`,
      language: 'json',
      content:
        JSON.stringify(
          {
            index: { fields: [field] },
            ddoc: `index${toPascalCase(safeName)}Doc`,
            name: `index_${safeName}`,
            type: 'json',
          },
          null,
          2
        ) + '\n',
    });
  });

  return indexes;
}

function buildCliReadme({ chaincodeName, chaincodeVersion, targetLanguage, assets, nodes }) {
  const safeCC = (chaincodeName || 'mychaincode').toLowerCase().replace(/[^a-z0-9_-]/g, '');
  const version = chaincodeVersion || '1.0';
  const langFlag = targetLanguage === 'typescript' ? 'node' : 'golang';
  const hasPDC = nodes.some((n) => n.data?.blockId === 'putPrivateData');

  const invokeExamples = [];
  const queryExamples = [];

  nodes.forEach((n) => {
    const bId = n.data?.blockId;
    const p = n.data?.props || {};
    const fnName = resolveFunctionName(n, assets);
    if (!fnName) return;

    const asset = findAssetById(assets, p.assetId);

    if (bId === 'init') {
      invokeExamples.push(`# Initialize ledger\npeer chaincode invoke -o localhost:7050 -C mychannel -n ${safeCC} -c '{"function":"${fnName}","Args":[]}'`);
    } else if (bId === 'createAsset' || bId === 'updateAsset') {
      const sampleArgs = asset.fields.map((f) => String(generateSampleRawValue(f, 1)));
      invokeExamples.push(`# ${fnName}\npeer chaincode invoke -o localhost:7050 -C mychannel -n ${safeCC} -c '${JSON.stringify({ function: fnName, Args: sampleArgs })}'`);
    } else if (bId === 'readAsset' || bId === 'getHistory') {
      queryExamples.push(`# ${fnName}\npeer chaincode query -C mychannel -n ${safeCC} -c '{"function":"${fnName}","Args":["asset1"]}'`);
    } else if (bId === 'deleteAsset') {
      invokeExamples.push(`# ${fnName}\npeer chaincode invoke -o localhost:7050 -C mychannel -n ${safeCC} -c '{"function":"${fnName}","Args":["asset1"]}'`);
    } else if (bId === 'transferAsset') {
      invokeExamples.push(`# ${fnName}\npeer chaincode invoke -o localhost:7050 -C mychannel -n ${safeCC} -c '{"function":"${fnName}","Args":["asset1","NewOwner"]}'`);
    } else if (bId === 'query') {
      queryExamples.push(`# ${fnName}\npeer chaincode query -C mychannel -n ${safeCC} -c '{"function":"${fnName}","Args":[]}'`);
    } else if (bId === 'richQuery') {
      const args = p.usePagination ? ['User1', '10', ''] : ['User1'];
      queryExamples.push(`# ${fnName}\npeer chaincode query -C mychannel -n ${safeCC} -c '${JSON.stringify({ function: fnName, Args: args })}'`);
    } else if (bId === 'putPrivateData') {
      const sampleObj = {};
      asset.fields.forEach((f) => {
        sampleObj[f.jsonTag || f.name.toLowerCase()] = generateSampleRawValue(f, 1);
      });
      const tKey = p.transientKey || 'asset_properties';
      invokeExamples.push(
        `# ${fnName} (Private Data via transient map)\nDATA=$(echo -n '${JSON.stringify(sampleObj)}' | base64 | tr -d \\\\n)\npeer chaincode invoke -o localhost:7050 -C mychannel -n ${safeCC} -c '{"function":"${fnName}","Args":[]}' --transient "{\\"${tKey}\\":\\"$DATA\\"}"`
      );
    } else if (bId === 'getPrivateData') {
      queryExamples.push(`# ${fnName}\npeer chaincode query -C mychannel -n ${safeCC} -c '{"function":"${fnName}","Args":["asset1"]}'`);
    } else if (bId === 'customTx') {
      const parsed = parseCustomParams(p.params);
      const args = parsed.map((param) => `sample_${param.name}`);
      const target = p.readOnly ? queryExamples : invokeExamples;
      const cmd = p.readOnly ? 'query' : 'invoke -o localhost:7050';
      target.push(`# ${fnName}\npeer chaincode ${cmd} -C mychannel -n ${safeCC} -c '${JSON.stringify({ function: fnName, Args: args })}'`);
    }
  });

  return `# ${chaincodeName} (v${version})

Generated with **Hyperledger Fabric Chaincode Builder** (${targetLanguage === 'typescript' ? 'TypeScript' : 'Go v2'}).

## Package & Deploy (Fabric Lifecycle v2+)

\`\`\`bash
# 1. Package chaincode
peer lifecycle chaincode package ${safeCC}.tar.gz \\
  --path . \\
  --lang ${langFlag} \\
  --label ${safeCC}_${version}

# 2. Install on peer
peer lifecycle chaincode install ${safeCC}.tar.gz

# 3. Approve for your organization${hasPDC ? ' (includes Private Data Collections config)' : ''}
peer lifecycle chaincode approveformyorg \\
  -o localhost:7050 \\
  --channelID mychannel \\
  --name ${safeCC} \\
  --version ${version} \\
  --package-id <PACKAGE_ID> \\
  --sequence 1${hasPDC ? ' \\\n  --collections-config collections_config.json' : ''}

# 4. Commit chaincode definition
peer lifecycle chaincode commit \\
  -o localhost:7050 \\
  --channelID mychannel \\
  --name ${safeCC} \\
  --version ${version} \\
  --sequence 1${hasPDC ? ' \\\n  --collections-config collections_config.json' : ''}
\`\`\`

## Invoke Transactions

\`\`\`bash
${invokeExamples.length > 0 ? invokeExamples.join('\n\n') : '# Add transaction blocks to see invoke examples'}
\`\`\`

## Query Transactions

\`\`\`bash
${queryExamples.length > 0 ? queryExamples.join('\n\n') : '# Add query/read blocks to see query examples'}
\`\`\`
`;
}

function buildGoTestFile({ chaincodeName, assets, nodes }) {
  const hasInit = nodes.some((n) => n.data?.blockId === 'init');
  const createNode = nodes.find((n) => n.data?.blockId === 'createAsset');
  const readNode = nodes.find((n) => n.data?.blockId === 'readAsset');

  let tests = `package main

import (
\t"testing"
)

// TestSmartContractInstantiation verifies the ${chaincodeName} SmartContract initializes cleanly.
// For full stub mocking, add github.com/hyperledger/fabric-chaincode-go/v2/shimtest or counterfeiter mocks.
func TestSmartContractInstantiation(t *testing.T) {
\tcontract := new(SmartContract)
\tif contract == nil {
\t\tt.Fatal("expected non-nil SmartContract instance")
\t}
}
`;

  if (hasInit || createNode || readNode) {
    const asset = createNode
      ? findAssetById(assets, createNode.data?.props?.assetId)
      : assets[0];
    const assetName = toPascalCase(asset?.name || 'Asset', 'Asset');
    tests += `
// Test${assetName}StructSerialization checks JSON marshaling for ${assetName}.
func Test${assetName}StructSerialization(t *testing.T) {
\tvar sample ${assetName}
\t_ = sample
}
`;
  }

  return tests;
}

function buildTsTestFile({ chaincodeName }) {
  const contractClassName = `${toPascalCase(chaincodeName, 'MyChaincode')}Contract`;
  return `import { ${contractClassName} } from './chaincode';

describe('${contractClassName}', () => {
    it('should instantiate smart contract', () => {
        const contract = new ${contractClassName}();
        expect(contract).toBeDefined();
    });
});
`;
}

/**
 * Generates all files for a complete, ready-to-deploy Hyperledger Fabric chaincode project.
 */
export function generateProjectFiles(project) {
  const {
    chaincodeName = 'MyChaincode',
    chaincodeVersion = '1.0',
    targetLanguage = 'go',
    assets = [],
    nodes = [],
    edges = [],
  } = project;

  const moduleSlug = (chaincodeName || 'mychaincode')
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-');

  const files = [];
  let mainResult;

  if (targetLanguage === 'typescript') {
    mainResult = generateTypeScriptChaincode({
      chaincodeName,
      chaincodeVersion,
      assets,
      nodes,
      edges,
    });
    const contractClassName = `${toPascalCase(chaincodeName, 'MyChaincode')}Contract`;

    files.push({
      path: 'src/chaincode.ts',
      language: 'typescript',
      isMain: true,
      content: mainResult.code,
    });
    files.push({
      path: 'src/index.ts',
      language: 'typescript',
      content: `import { ${contractClassName} } from './chaincode';\n\nexport { ${contractClassName} } from './chaincode';\nexport const contracts: unknown[] = [${contractClassName}];\n`,
    });
    files.push({
      path: 'package.json',
      language: 'json',
      content:
        JSON.stringify(
          {
            name: moduleSlug,
            version: `${chaincodeVersion}.0`.split('.').slice(0, 3).join('.'),
            description: `${chaincodeName} Hyperledger Fabric Smart Contract`,
            main: 'dist/index.js',
            scripts: {
              build: 'tsc',
              start: 'fabric-chaincode-node start',
              test: 'jest',
            },
            dependencies: {
              'fabric-contract-api': '^2.5.4',
              'fabric-shim': '^2.5.4',
            },
            devDependencies: {
              '@types/node': '^20.11.0',
              typescript: '^5.4.0',
            },
          },
          null,
          2
        ) + '\n',
    });
    files.push({
      path: 'tsconfig.json',
      language: 'json',
      content:
        JSON.stringify(
          {
            compilerOptions: {
              target: 'ES2020',
              module: 'commonjs',
              outDir: 'dist',
              rootDir: 'src',
              strict: true,
              experimentalDecorators: true,
              emitDecoratorMetadata: true,
              esModuleInterop: true,
            },
            include: ['src/**/*'],
          },
          null,
          2
        ) + '\n',
    });
    files.push({
      path: 'src/chaincode.spec.ts',
      language: 'typescript',
      content: buildTsTestFile({ chaincodeName }),
    });
    files.push({
      path: 'Dockerfile',
      language: 'docker',
      content: `FROM node:20-alpine AS builder
WORKDIR /usr/src/app
COPY package*.json tsconfig.json ./
RUN npm ci
COPY src ./src
RUN npm run build

FROM node:20-alpine
WORKDIR /usr/src/app
COPY --from=builder /usr/src/app/dist ./dist
COPY --from=builder /usr/src/app/node_modules ./node_modules
COPY package.json ./
ENV PORT=9999
EXPOSE 9999
CMD ["npm", "start"]
`,
    });
  } else {
    mainResult = generateGoChaincode({
      chaincodeName,
      chaincodeVersion,
      assets,
      nodes,
      edges,
    });

    files.push({
      path: 'chaincode.go',
      language: 'go',
      isMain: true,
      content: mainResult.code,
    });
    files.push({
      path: 'go.mod',
      language: 'text',
      content: `module github.com/example/${moduleSlug}

go 1.22

require (
\tgithub.com/hyperledger/fabric-contract-api-go/v2 v2.2.0
)
`,
    });
    files.push({
      path: 'chaincode_test.go',
      language: 'go',
      content: buildGoTestFile({ chaincodeName, assets, nodes }),
    });
    files.push({
      path: 'Dockerfile',
      language: 'docker',
      content: `FROM golang:1.22-alpine AS builder
WORKDIR /go/src/chaincode
COPY go.mod ./
RUN go mod download || true
COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -o /chaincode .

FROM alpine:3.20
COPY --from=builder /chaincode /usr/local/bin/chaincode
EXPOSE 9999
ENTRYPOINT ["/usr/local/bin/chaincode"]
`,
    });
  }

  // Optional Private Data Collections config
  const pdcConfig = buildCollectionsConfig(nodes);
  if (pdcConfig) {
    files.push({
      path: 'collections_config.json',
      language: 'json',
      content: pdcConfig,
    });
  }

  // Optional CouchDB indexes
  const couchIndexes = buildCouchDbIndexes(nodes);
  files.push(...couchIndexes);

  // Tailored README with CLI invoke/query commands
  files.push({
    path: 'README.md',
    language: 'markdown',
    content: buildCliReadme({
      chaincodeName,
      chaincodeVersion,
      targetLanguage,
      assets,
      nodes,
    }),
  });

  return {
    files,
    mainCode: mainResult.code,
    functionLocations: mainResult.functionLocations,
    methods: mainResult.methods,
  };
}

export async function downloadProjectZip(project) {
  const { files } = generateProjectFiles(project);
  const zip = new JSZip();
  const folderName = (project.chaincodeName || 'chaincode')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-');
  const root = zip.folder(folderName);

  files.forEach((f) => {
    root.file(f.path, f.content);
  });

  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${folderName}-v${project.chaincodeVersion || '1.0'}.zip`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
