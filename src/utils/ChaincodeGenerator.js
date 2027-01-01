import { generateGoChaincode } from './generators/goGenerator';
import { generateTypeScriptChaincode } from './generators/tsGenerator';
import { generateProjectFiles, downloadProjectZip } from './generators/projectExporter';
import { normalizeProject } from './projectMigration';

export { generateGoChaincode, generateTypeScriptChaincode, generateProjectFiles, downloadProjectZip };

/**
 * Generates chaincode for either Go (v2) or TypeScript from a v2 project state.
 */
export function generateChaincode(project) {
  if (project.targetLanguage === 'typescript') {
    return generateTypeScriptChaincode(project);
  }
  return generateGoChaincode(project);
}

/**
 * Legacy v1-compatible signature so older callers/tests continue working seamlessly.
 */
export function generateChaincodeCode(
  chaincodeName,
  chaincodeVersion,
  canvas,
  blockProps,
  assetFields
) {
  const normalized = normalizeProject({
    chaincodeName,
    chaincodeVersion,
    canvas,
    blockProps,
    assetFields,
  });
  return generateGoChaincode(normalized).code;
}
