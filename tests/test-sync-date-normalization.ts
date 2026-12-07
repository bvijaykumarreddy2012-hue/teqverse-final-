import assert from 'node:assert/strict';
import { normalizeSyncDate } from '../server/routes/syncRoutes';

assert.equal(normalizeSyncDate('41673', '2012-05-15'), '2014-02-03');
assert.equal(normalizeSyncDate(41673, '2012-05-15'), '2014-02-03');
assert.equal(normalizeSyncDate('41673.4', '2012-05-15'), '2014-02-03');
assert.equal(normalizeSyncDate('2020-02-29', '2012-05-15'), '2020-02-29');
assert.equal(normalizeSyncDate('2021-02-29', '2012-05-15'), '2012-05-15');
assert.equal(normalizeSyncDate('not-a-date', '2012-05-15'), '2012-05-15');
assert.equal(normalizeSyncDate('+041673-01', '2012-05-15'), '2012-05-15');

console.log('PASS: sync date normalization handles Excel serials and validates calendar dates.');
