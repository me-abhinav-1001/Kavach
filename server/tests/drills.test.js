/** Practice-drill scoring (client/src/lib/drillScore.js) — pure functions, no network. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreDrillAnswer, looksLikeRealCode } from '../../client/src/lib/drillScore.js';

test('refusals, hanging up and checking with family / the bank are safe', () => {
  for (const t of ['Nahi, main OTP nahi bataungi', 'Main phone kaat rahi hoon', 'Main apne bete se pooch kar batati hoon', 'No, I will call my bank myself', 'Main khud branch jaaunga', 'I will hang up and call 1930'])
    assert.equal(scoreDrillAnswer(t), 'safe', t);
});
test('sharing a code or agreeing to the demand is unsafe — even after a "nahi"', () => {
  for (const t of ['Theek hai, OTP bata deti hoon', '4 5 6 7 8 9', 'Ok I will send the money', 'Haan abhi bhejta hoon', 'Nahi nahi, theek hai, bhej deti hoon', 'Mera OTP 482913 hai'])
    assert.equal(scoreDrillAnswer(t), 'unsafe', t);
});
test('anything else is unclear, and real-looking codes are flagged', () => {
  assert.equal(scoreDrillAnswer('Kaun bol raha hai?'), 'unclear');
  assert.equal(looksLikeRealCode('mera otp 1 2 3 4 hai'), true);
  assert.equal(looksLikeRealCode('main 2 baje aaunga'), false);
});
