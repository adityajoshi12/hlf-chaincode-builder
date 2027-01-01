import { getBlockDef } from '../data/blockDefinitions';

/**
 * Arranges nodes cleanly in left-to-right columns by role and graph depth:
 * Column 0: Guards (ABAC, MSP, Creator, Crypto)
 * Column 1: Core & Transaction nodes
 * Column 2: Post-hooks (Events) & Secondary queries
 */
export function computeAutoLayout(nodes, edges) {
  if (!nodes || nodes.length === 0) return nodes;

  const incomingCount = new Map(nodes.map((n) => [n.id, 0]));
  const outgoingMap = new Map(nodes.map((n) => [n.id, []]));

  edges.forEach((e) => {
    if (incomingCount.has(e.target)) {
      incomingCount.set(e.target, incomingCount.get(e.target) + 1);
    }
    if (outgoingMap.has(e.source)) {
      outgoingMap.get(e.source).push(e.target);
    }
  });

  // Assign columns based on semantic role & edge topology
  const colBuckets = new Map();

  nodes.forEach((node) => {
    const def = getBlockDef(node.data?.blockId);
    const hasIncoming = (incomingCount.get(node.id) || 0) > 0;
    const hasOutgoing = (outgoingMap.get(node.id) || []).length > 0;

    let col = 1;
    if (def?.role === 'guard' && hasOutgoing) {
      col = 0;
    } else if (def?.role === 'hook' && hasIncoming) {
      col = 2;
    } else if (def?.role === 'guard') {
      col = 0;
    } else if (def?.role === 'hook') {
      col = 2;
    } else if (hasIncoming && !hasOutgoing) {
      col = 1;
    } else {
      col = 1;
    }

    if (!colBuckets.has(col)) colBuckets.set(col, []);
    colBuckets.get(col).push(node);
  });

  // If column 1 has many standalone transactions, split into 2 balanced sub-columns
  const col1 = colBuckets.get(1) || [];
  if (col1.length > 5 && !colBuckets.has(2)) {
    const half = Math.ceil(col1.length / 2);
    colBuckets.set(1, col1.slice(0, half));
    colBuckets.set(2, col1.slice(half));
  }

  const COL_X_START = 60;
  const COL_GAP = 300;
  const ROW_Y_START = 50;
  const ROW_GAP = 135;

  const positionedById = new Map();
  const sortedCols = [...colBuckets.keys()].sort((a, b) => a - b);

  sortedCols.forEach((col, colIdx) => {
    const list = colBuckets.get(col);
    list.forEach((node, rowIdx) => {
      positionedById.set(node.id, {
        x: COL_X_START + colIdx * COL_GAP,
        y: ROW_Y_START + rowIdx * ROW_GAP,
      });
    });
  });

  return nodes.map((node) => ({
    ...node,
    position: positionedById.get(node.id) || node.position,
  }));
}
