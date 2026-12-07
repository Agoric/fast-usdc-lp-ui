import type { Amount } from '@agoric/ertp';
import {
  ceilDivideBy,
  floorDivideBy,
  floorMultiplyBy,
  multiplyBy,
  type makeRatio,
} from '@agoric/zoe/src/contractSupport/ratio.js';

type ShareWorth = ReturnType<typeof makeRatio>;

/** Build the withdrawal amounts used by the preview and wallet offer. */
export const makeWithdrawProposal = (
  value: bigint,
  isLpInput: boolean,
  shareWorth: ShareWorth,
) => {
  const usdcAmount = isLpInput
    ? floorMultiplyBy(
        harden({ brand: shareWorth.denominator.brand, value }),
        shareWorth,
      )
    : harden({ brand: shareWorth.numerator.brand, value });
  const floorShares = floorDivideBy(usdcAmount, shareWorth);
  // The contract rounds payouts to nearest. At MAX, the lower share count
  // can already cover the request without spending an extra wallet share.
  const lpAmount = isLpInput
    ? harden({ brand: shareWorth.denominator.brand, value })
    : multiplyBy(floorShares, shareWorth).value >= usdcAmount.value
      ? floorShares
      : ceilDivideBy(usdcAmount, shareWorth);
  return harden({ give: { PoolShare: lpAmount }, want: { USDC: usdcAmount } });
};

/** Limit withdrawals by both the wallet's shares and the pool's liquidity. */
export const getAvailableToWithdraw = (
  shareWorth: ShareWorth,
  encumberedBalance: Amount<'nat'>,
  shareBalance: Amount<'nat'>,
) => {
  const walletValue = multiplyBy(shareBalance, shareWorth).value;
  // shareWorth includes one virtual USDC unit that is not in the pool seat.
  const liquid = shareWorth.numerator.value - encumberedBalance.value - 1n;
  // Whole shares can redeem for more than the requested minimum. Limit MAX
  // to a payout that the liquid pool can actually fund.
  const liquidAmount = harden({
    brand: shareWorth.numerator.brand,
    value: liquid,
  });
  const roundedUpPayout = multiplyBy(
    ceilDivideBy(liquidAmount, shareWorth),
    shareWorth,
  ).value;
  const liquidPayout =
    roundedUpPayout <= liquid
      ? roundedUpPayout
      : multiplyBy(floorDivideBy(liquidAmount, shareWorth), shareWorth).value;
  return liquidPayout < walletValue ? liquidPayout : walletValue;
};
