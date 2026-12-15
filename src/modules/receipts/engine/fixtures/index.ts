// Scontrini di prova (testo come lo darebbe l'OCR). Ricostruiti a mano sul formato delle catene, non scontrini veri.
import rema from './rema.txt?raw'
import kiwi from './kiwi.txt?raw'
import coop from './coop.txt?raw'
import meny from './meny.txt?raw'
import bunnpris from './bunnpris.txt?raw'
import noisyRema from './noisy-rema.txt?raw'

export const FIXTURES: Record<string, string> = { rema, kiwi, coop, meny, bunnpris, 'noisy-rema': noisyRema }
