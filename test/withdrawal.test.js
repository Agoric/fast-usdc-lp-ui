import 'ses';
import '@endo/eventual-send/shim.js';
import test from 'node:test';
import assert from 'node:assert/strict';

lockdown({ errorTaming: 'unsafe' });

const { AmountMath } = await import('@agoric/ertp');
const { Far } = await import('@endo/far');
const { makeRatio, multiplyBy } = await import(
  '@agoric/zoe/src/contractSupport/ratio.js'
);
const { makeWithdrawProposal, getAvailableToWithdraw } = await import(
  '../.test-build/withdrawal.js'
);

const USDC = Far('USDC brand', {});
const PoolShares = Far('PoolShares brand', {});
const usdc = value => AmountMath.make(USDC, value);
const shares = value => AmountMath.make(PoolShares, value);
// Mainnet pool metrics published at block 27126424 reproduce both reports.
const worth = makeRatio(62829671966n, USDC, 60439964842n, PoolShares);

for (const [requested, expectedShares] of [
  [33806982500n, 32521144386n],
  [33806980000n, 32521141981n],
]) {
  test(`USDC input offers enough shares to withdraw ${requested}`, () => {
    const proposal = makeWithdrawProposal(requested, false, worth);
    assert.equal(proposal.give.PoolShare.value, expectedShares);
    assert.equal(proposal.want.USDC.value, requested);
    assert.ok(multiplyBy(proposal.give.PoolShare, worth).value >= requested);
  });
}

test('MAX uses the wallet balance when its rounded payout covers the request', () => {
  const shareBalance = shares(10n);
  const shareWorth = makeRatio(106n, USDC, 100n, PoolShares);
  const available = getAvailableToWithdraw(shareWorth, usdc(0n), shareBalance);
  const proposal = makeWithdrawProposal(available, false, shareWorth);
  assert.equal(available, 11n);
  assert.equal(proposal.give.PoolShare.value, 10n);
  assert.equal(multiplyBy(proposal.give.PoolShare, shareWorth).value, 11n);
});

test('LP-token input requests no more than the value of its shares', () => {
  const proposal = makeWithdrawProposal(32521144385n, true, worth);
  assert.equal(proposal.give.PoolShare.value, 32521144385n);
  assert.equal(proposal.want.USDC.value, 33806982499n);
  assert.ok(
    multiplyBy(proposal.give.PoolShare, worth).value >=
      proposal.want.USDC.value,
  );
});

test('available liquidity excludes the virtual initialization dust', () => {
  const available = getAvailableToWithdraw(
    worth,
    usdc(299739207n),
    shares(60439964841n),
  );
  assert.equal(available, 62529932758n);
});

test('an empty pool has no withdrawable virtual dust', () => {
  const shareWorth = makeRatio(1n, USDC, 1n, PoolShares);
  assert.equal(getAvailableToWithdraw(shareWorth, usdc(0n), shares(1n)), 0n);
});

test('parity withdrawals require exactly the requested shares', () => {
  const shareWorth = makeRatio(100n, USDC, 100n, PoolShares);
  const proposal = makeWithdrawProposal(20n, false, shareWorth);
  assert.equal(proposal.give.PoolShare.value, 20n);
  assert.equal(proposal.want.USDC.value, 20n);
});

test('liquidity-limited MAX cannot redeem shares for more than the pool holds', () => {
  const shareWorth = makeRatio(200n, USDC, 100n, PoolShares);
  const available = getAvailableToWithdraw(
    shareWorth,
    usdc(196n),
    shares(100n),
  );
  const proposal = makeWithdrawProposal(available, false, shareWorth);
  assert.equal(available, 2n);
  assert.equal(multiplyBy(proposal.give.PoolShare, shareWorth).value, 2n);
});

test('withdrawable USDC quotes fit the wallet and liquid pool across rounding boundaries', () => {
  for (const numerator of [100n, 101n, 106n, 150n, 200n, 255n]) {
    const shareWorth = makeRatio(numerator, USDC, 100n, PoolShares);
    for (const balance of [1n, 2n, 10n, 99n]) {
      for (const encumbered of [0n, numerator / 2n, numerator - 1n]) {
        const available = getAvailableToWithdraw(
          shareWorth,
          usdc(encumbered),
          shares(balance),
        );
        for (let requested = 1n; requested <= available; requested += 1n) {
          const proposal = makeWithdrawProposal(requested, false, shareWorth);
          const payout = multiplyBy(proposal.give.PoolShare, shareWorth).value;
          assert.ok(payout >= requested);
          assert.ok(proposal.give.PoolShare.value <= balance);
          assert.ok(payout <= numerator - encumbered - 1n);
        }
      }
    }
  }
});
