/** Mappe senza componenti (per il fast refresh): emoji salvate nei dati → disegno a inchiostro. */
export const EMOJI: Record<string, string> = {
  '🛒': 'basket', '🏠': 'house', '💡': 'bulb', '🚆': 'train', '☕': 'cup', '🔁': 'repeat', '🛍️': 'bag', '🎟️': 'ticket',
  '💊': 'heart', '🧴': 'bottle', '📚': 'book', '✈️': 'plane', '🎁': 'gift', '📦': 'box', '💼': 'briefcase', '🎓': 'cap',
  '🏡': 'homeheart', '💰': 'coins', '🏋️': 'dumbbell', '🐾': 'paw', '🎮': 'game', '🎵': 'music', '🍷': 'wine', '🚗': 'car',
  '🚲': 'bike', '💻': 'laptop', '📱': 'phone', '👶': 'baby', '💇': 'scissors', '🎨': 'palette', '⚽': 'ball', '🏥': 'cross',
  '🧾': 'receipt', '💳': 'card', '🏦': 'bank', '🌱': 'sprout', '🍕': 'pizza', '🍝': 'bowl', '🎯': 'target', '📊': 'chart', '🏷️': 'tag',
}


/** Nome italiano di ogni disegno, per le etichette accessibili. */
const NOMI: Record<string, string> = {
  basket: 'spesa', house: 'casa', bulb: 'bollette', train: 'treno', cup: 'caffè', repeat: 'abbonamenti',
  bag: 'shopping', ticket: 'svago', heart: 'salute', bottle: 'cura', book: 'libri', plane: 'viaggi',
  gift: 'regali', box: 'altro', briefcase: 'lavoro', cap: 'studio', homeheart: 'famiglia', coins: 'risparmi',
  dumbbell: 'palestra', paw: 'animali', game: 'giochi', music: 'musica', wine: 'vino', car: 'auto',
  bike: 'bici', laptop: 'computer', phone: 'telefono', baby: 'bambini', scissors: 'parrucchiere', palette: 'arte',
  ball: 'sport', cross: 'medico', receipt: 'scontrini', card: 'carta', bank: 'banca', sprout: 'piante',
  pizza: 'pizza', bowl: 'cucina', target: 'obiettivi', chart: 'grafici', tag: 'etichette',
}

/** Nome leggibile dell'icona di una categoria (emoji nei dati o nome del disegno). */
export const inkName = (icon: string) => { const n = EMOJI[icon] ?? icon; return NOMI[n] ?? n }
