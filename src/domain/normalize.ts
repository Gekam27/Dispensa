/**
 * Chiave stabile per il testo di una riga di scontrino, usata da item_mappings.raw_key.
 * "Kjøttdeig 400g  " e "KJØTTDEIG 400G" danno la stessa chiave. Le lettere norvegesi restano.
 */
export function rawKey(text: string): string {
  return text
    .normalize('NFC')
    .toUpperCase()
    .replace(/[^\p{L}\p{N}%,.\s/-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
