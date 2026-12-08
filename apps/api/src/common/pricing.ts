// Pure pricing rules. All money is integer paise; tax rates are basis points.

export type TierInput = { minQty: number; unitPriceMinor: number };

/** Unit price for a quantity: the highest tier whose minQty <= quantity, else the base price. */
export function unitPriceFor(basePriceMinor: number, tiers: TierInput[], quantity: number): number {
  let price = basePriceMinor;
  let best = 0;
  for (const tier of tiers) {
    if (tier.minQty <= quantity && tier.minQty >= best) {
      best = tier.minQty;
      price = tier.unitPriceMinor;
    }
  }
  return price;
}

export type QuantityProblem = {
  code: 'MOQ_NOT_MET' | 'PACK_SIZE_MISMATCH';
  message: string;
};

/** Checks a quantity against MOQ and pack size. Returns null when it is valid. */
export function quantityProblem(quantity: number, moq: number, packSize: number): QuantityProblem | null {
  if (quantity < moq) return { code: 'MOQ_NOT_MET', message: `Minimum order is ${moq} units` };
  if (packSize > 1 && quantity % packSize !== 0) {
    return {
      code: 'PACK_SIZE_MISMATCH',
      message: `Order in multiples of ${packSize} units`,
    };
  }
  return null;
}

/** GST on a line, rounded to the nearest paisa. */
export const gstFor = (lineSubtotalMinor: number, rateBps: number) =>
  Math.round((lineSubtotalMinor * rateBps) / 10_000);

/**
 * Splits total GST by place of supply: same state → CGST + SGST (half each, odd paisa to SGST);
 * another state → IGST.
 */
export function splitGst(totalGstMinor: number, sellerStateCode: string, buyerStateCode: string) {
  if (sellerStateCode.toUpperCase() === buyerStateCode.toUpperCase()) {
    const cgstMinor = Math.floor(totalGstMinor / 2);
    return { cgstMinor, sgstMinor: totalGstMinor - cgstMinor, igstMinor: 0 };
  }
  return { cgstMinor: 0, sgstMinor: 0, igstMinor: totalGstMinor };
}
