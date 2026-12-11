// POST /api/rpc  -> read-only JSON-RPC relay to Robinhood Chain, for browsers/wallet apps that block the public RPC.
// Only read methods plus eth_sendRawTransaction-free calls are allowed; signing always stays in the wallet.
const UP = ['https://rpc.mainnet.chain.robinhood.com'];
const OK = new Set(['eth_call', 'eth_getBalance', 'eth_blockNumber', 'eth_gasPrice', 'eth_chainId', 'eth_estimateGas', 'eth_getTransactionReceipt', 'eth_getTransactionByHash', 'eth_getTransactionCount', 'eth_getCode', 'eth_feeHistory', 'eth_maxPriorityFeePerGas', 'eth_getBlockByNumber']);
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  let b = req.body; if (typeof b === 'string') { try { b = JSON.parse(b) } catch { b = null } }
  if (!b || Array.isArray(b) || !OK.has(b.method)) return res.status(400).json({ jsonrpc: '2.0', id: b && b.id || 1, error: { code: -32601, message: 'Method not allowed' } });
  for (const u of UP) {
    try {
      const r = await fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: b.id || 1, method: b.method, params: b.params || [] }), signal: AbortSignal.timeout(8000) });
      if (r.status >= 500 || r.status === 429) continue;
      return res.status(200).json(await r.json());
    } catch { }
  }
  return res.status(502).json({ jsonrpc: '2.0', id: b.id || 1, error: { code: -32000, message: 'Robinhood Chain RPC unreachable' } });
};
