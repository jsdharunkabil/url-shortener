const { encode } = require('../src/base62');

test('encodes boundaries correctly', () => {
  expect(encode(0)).toBe('0');
  expect(encode(61)).toBe('Z');
  expect(encode(62)).toBe('10');
});

test('different ids give different codes', () => {
  const codes = new Set();
  for (let i = 100000; i < 100100; i++) codes.add(encode(i));
  expect(codes.size).toBe(100);
});