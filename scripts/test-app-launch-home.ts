import assert from 'node:assert/strict';
import { shouldReturnHome } from '../src/lib/app-launch';

const now = Date.now();
const long = now - 31 * 60 * 1000;
const short = now - 5 * 60 * 1000;
assert.equal(shouldReturnHome('/quotes', long, now), true);
assert.equal(shouldReturnHome('/en/quotes', long, now), true);
assert.equal(shouldReturnHome('/quotes', short, now), false);
assert.equal(shouldReturnHome('/', long, now), false);
assert.equal(shouldReturnHome('/en', long, now), false);
assert.equal(shouldReturnHome('/studio/upload', long, now), false);
assert.equal(shouldReturnHome('/checkout/abc', long, now), false);
assert.equal(shouldReturnHome('/quotes', null, now), false);
console.log('app-launch-home: ok');
