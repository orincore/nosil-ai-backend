import { lookupPincode } from "@/modules/shipping/pincodeLookup";
import { resolveZoneForState } from "@/modules/shipping/zoneResolver";
import type { VerifiedAddress } from "@/modules/shipping/shipping.types";
import { AppError } from "@/utils/AppError";

function normalize(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * Strips trailing east/west/north/south qualifiers — "Badlapur (W)",
 * "Andheri East" — which customers commonly include but India Post's
 * place names usually don't, so they'd otherwise never match.
 */
function stripDirectionalSuffix(value: string): string {
  return value
    .replace(/\(\s*[ewns]\s*\)\s*$/i, "")
    .replace(/\b(east|west|north|south)\s*$/i, "")
    .trim();
}

/**
 * Strips India Post's own designation suffixes — "Badlapur E.D."
 * (Extra Departmental), "Thane H.O." (Head Office), S.O. (Sub Office),
 * B.O. (Branch Office) — official nomenclature a customer would never
 * type themselves.
 */
function stripPostalDesignation(value: string): string {
  return value.replace(/\s+(e\.?\s*d\.?|s\.?\s*o\.?|b\.?\s*o\.?|h\.?\s*o\.?)\.?\s*$/i, "").trim();
}

/**
 * Confirms a delivery address is real to at least city/area level (India
 * Post's official pincode/city data, not just freeform text) and resolves
 * the delivery zone + nearest warehouse from it — knowledge-base doc
 * §4.3.0. The customer is never asked to pick a zone directly; this is
 * the only path that produces one.
 */
export async function verifyAddress(
  addressLine: string,
  city: string,
  pincode: string,
): Promise<VerifiedAddress> {
  const trimmedAddressLine = addressLine.trim();
  const trimmedCity = city.trim();
  const trimmedPincode = pincode.trim();

  if (!trimmedAddressLine) {
    throw new AppError("A street/area address line is required.", 400);
  }
  if (!trimmedCity) {
    throw new AppError("City is required.", 400);
  }
  if (!/^\d{6}$/.test(trimmedPincode)) {
    throw new AppError("Pincode must be exactly 6 digits.", 400);
  }

  const postOffices = await lookupPincode(trimmedPincode);
  if (postOffices.length === 0) {
    throw new AppError(
      `We couldn't find pincode ${trimmedPincode} — please double-check it and try again.`,
      400,
    );
  }

  const normalizedCity = normalize(stripDirectionalSuffix(trimmedCity));
  const match = postOffices.find((po) =>
    [po.Name, po.District, po.Block].some((field) => {
      const normalizedField = normalize(stripPostalDesignation(stripDirectionalSuffix(field)));
      return (
        normalizedField.length > 0 &&
        (normalizedField === normalizedCity ||
          normalizedField.includes(normalizedCity) ||
          normalizedCity.includes(normalizedField))
      );
    }),
  );

  if (!match) {
    const district = postOffices[0]?.District ?? "a different area";
    throw new AppError(
      `Pincode ${trimmedPincode} is registered to ${district}, not "${trimmedCity}" — please confirm or correct the city.`,
      400,
    );
  }

  const { zone, nearestWarehouse } = resolveZoneForState(match.State);

  return {
    addressLine: trimmedAddressLine,
    city: trimmedCity,
    state: match.State,
    pincode: trimmedPincode,
    zone,
    nearestWarehouse,
  };
}
