const escape = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);
/** Credential-free display: never render the device secret or session token. */
export function pairingFrame(origin: string, userCode: string, failed = false) {
  const domain = new URL(origin).host;
  const text = failed
    ? "PAIRING UNAVAILABLE\nUse companion fallback, or click to retry.\n" + domain + "/pair-device\nNo account access was granted by this screen."
    : `PAIR YOUR GLASSES\n${userCode}\nOn your signed-in companion open:\n${domain}/pair-device\nApprove this exact code. Expires in 5 minutes.\nWaiting for approval. No microphone is listening.`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="576" height="288" viewBox="0 0 576 288"><rect width="576" height="288" fill="#000"/><g fill="#97ffa2" font-family="sans-serif"><text x="24" y="43" font-size="23" font-weight="700">${failed ? "PAIRING UNAVAILABLE" : "PAIR YOUR GLASSES"}</text><path d="M24 61H552" stroke="#335a39"/><text x="24" y="122" font-size="${failed ? 25 : 43}" font-weight="700" letter-spacing="3">${failed ? "Click to retry" : escape(userCode)}</text><text x="24" y="161" font-size="17">On your signed-in companion open:</text><text x="24" y="190" font-size="16">${escape(domain)}/pair-device</text><text x="24" y="226" font-size="17">${failed ? "Companion fallback remains available." : "Approve this exact code. Expires in 5 minutes."}</text><text x="24" y="260" font-size="15">No microphone is listening.</text></g></svg>`;
  return { label: "Manifest · Pair device", text, svg };
}
