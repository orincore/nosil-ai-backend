import { logger } from "@/utils/logger";

export interface PostOffice {
  Name: string;
  District: string;
  Block: string;
  State: string;
}

/**
 * India Post's public, unauthenticated pincode lookup — no API key, no
 * SLA. Used only to confirm a pincode is real and find its official
 * state/district for zone resolution; never used for inventory/pricing.
 */
export async function lookupPincode(pincode: string): Promise<PostOffice[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);

  try {
    const res = await fetch(`https://api.postalpincode.in/pincode/${encodeURIComponent(pincode)}`, {
      signal: controller.signal,
    });
    if (!res.ok) return [];

    const body = (await res.json()) as { Status: string; PostOffice: PostOffice[] | null }[];
    const first = body[0];
    if (!first || first.Status !== "Success" || !first.PostOffice) return [];
    return first.PostOffice;
  } catch (err) {
    logger.warn({ err, pincode }, "Pincode lookup failed");
    return [];
  } finally {
    clearTimeout(timeout);
  }
}
