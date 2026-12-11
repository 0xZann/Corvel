// personal_sign recovery, to check a wallet signed the exact Lighter message before it is sent. Rebuild: npm run build:rec
import { secp256k1 } from '@noble/curves/secp256k1.js';
import { keccak_256 } from '@noble/hashes/sha3.js';
const hx = b => [...b].map(x => x.toString(16).padStart(2, '0')).join('');
export function recoverPersonal(text, sigHex) {
  const m = new TextEncoder().encode(text), pre = new TextEncoder().encode('\x19Ethereum Signed Message:\n' + m.length);
  const h = keccak_256(new Uint8Array([...pre, ...m]));
  const s = sigHex.replace(/^0x/, ''); let v = parseInt(s.slice(128, 130), 16); if (v >= 27) v -= 27;
  const sig = secp256k1.Signature.fromHex(s.slice(0, 128)).addRecoveryBit(v);
  const pub = sig.recoverPublicKey(h).toBytes(false).slice(1);
  return '0x' + hx(keccak_256(pub).slice(-20));
}
