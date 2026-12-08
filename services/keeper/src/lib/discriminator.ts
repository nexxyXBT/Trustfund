import crypto from "crypto";

/**
 * Computes Anchor's 8-byte instruction discriminator: sha256("global:<name>")[0..8]
 */
export function anchorDiscriminator(ixName: string): Buffer {
  return crypto
    .createHash("sha256")
    .update(`global:${ixName}`)
    .digest()
    .subarray(0, 8);
}
