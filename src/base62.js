const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';

function encode(n) {
  let num = BigInt(n);
  if (num === 0n) return ALPHABET[0];
  let out = '';
  while (num > 0n) {
    out = ALPHABET[Number(num % 62n)] + out;
    num /= 62n;
  }
  return out;
}

module.exports = { encode };