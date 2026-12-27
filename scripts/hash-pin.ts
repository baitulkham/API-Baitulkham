import { hashPin } from '../src/lib/crypto.js';

const pin = process.argv[2];
if (!pin) {
  console.error('Usage: npm run hash-pin -- 1234');
  process.exit(1);
}

const hash = await hashPin(pin);
console.log(hash);
