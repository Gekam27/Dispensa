import type { Unit } from '../../data/types'

// Ingredienti della cucina italiana come si trovano nei supermercati norvegesi.
// aliases: nomi italiani con cui l'utente può aver chiamato la voce ("Bacon" vale come pancetta).
// nor: parole norvegesi da cercare sugli scaffali e su Kassalapp (diventano search_terms se segui l'ingrediente).
// est: stima prudente kr per unità in Norvegia (fine 2026), usata solo finché non c'è un prezzo vero.

export interface Ingredient {
  id: string
  name: string
  unit: Unit
  category: string
  aliases: string[]
  nor: string[]
  est: number
}

const i = (id: string, name: string, unit: Unit, category: string, est: number, aliases: string[], nor: string[]): Ingredient =>
  ({ id, name, unit, category, est, aliases: [name.toLowerCase(), ...aliases], nor })

export const INGREDIENTS: Ingredient[] = [
  // Pasta, riso, farine, legumi
  i('pasta', 'Pasta', 'kg', 'pasta-riso', 25, ['spaghetti', 'penne', 'fusilli', 'rigatoni', 'maccheroni'], ['spaghetti', 'pasta']),
  i('riso', 'Riso', 'kg', 'pasta-riso', 30, ['riso basmati', 'riso jasmine'], ['ris']),
  i('arborio', 'Riso Arborio', 'kg', 'pasta-riso', 60, ['arborio', 'carnaroli', 'riso per risotto'], ['arborio', 'risottoris']),
  i('grotris', 'Grøtris', 'kg', 'pasta-riso', 30, ['riso da budino', 'riso tondo'], ['grøtris']),
  i('farina', 'Farina', 'kg', 'pane-cereali', 15, ['farina 00', 'farina di grano'], ['hvetemel']),
  i('polenta', 'Polenta', 'kg', 'pasta-riso', 50, ['farina di mais'], ['polenta', 'maismel']),
  i('ceci', 'Ceci', 'kg', 'pasta-riso', 40, [], ['kikerter']),
  i('fagioli', 'Fagioli', 'kg', 'pasta-riso', 40, ['cannellini', 'borlotti'], ['bønner']),
  i('lenticchie', 'Lenticchie', 'kg', 'pasta-riso', 50, [], ['linser']),
  i('pane', 'Pane', 'kg', 'pane-cereali', 55, ['pane raffermo', 'pangrattato'], ['brød']),
  i('lievito', 'Lievito', 'pz', 'pane-cereali', 5, ['lievito di birra'], ['gjær']),
  // Carne e pesce
  i('macinato', 'Macinato', 'kg', 'carne', 130, ['carne macinata', 'macinato di manzo'], ['kjøttdeig']),
  i('manzo', 'Manzo a pezzi', 'kg', 'carne', 220, ['spezzatino', 'manzo'], ['gryterett', 'grytekjøtt']),
  i('pollo', 'Pollo', 'kg', 'carne', 170, ['petto di pollo', 'cosce di pollo', 'filetto di pollo'], ['kyllingfilet', 'kylling']),
  i('salsiccia', 'Salsiccia', 'kg', 'carne', 180, ['salsiccia italiana', 'salsicce'], ['salsiccia']),
  i('macinato-maiale', 'Macinato di maiale', 'kg', 'carne', 110, [], ['svinekjøttdeig']),
  i('pancetta', 'Pancetta', 'kg', 'carne', 200, ['bacon', 'pancetta a cubetti'], ['bacon']),
  i('guanciale', 'Guanciale', 'kg', 'carne', 350, [], ['guanciale']),
  i('sideflesk', 'Sideflesk', 'kg', 'carne', 120, ['pancia di maiale'], ['sideflesk']),
  i('prosciutto', 'Prosciutto crudo', 'kg', 'carne', 450, ['prosciutto', 'prosciutto di parma'], ['prosciutto', 'parmaskinke']),
  i('spekeskinke', 'Spekeskinke', 'kg', 'carne', 250, [], ['spekeskinke']),
  i('tonno', 'Tonno', 'kg', 'pesce', 120, ['tonno in scatola'], ['tunfisk']),
  i('salmone', 'Salmone', 'kg', 'pesce', 220, ['filetto di salmone'], ['laksefilet', 'laks']),
  i('merluzzo', 'Merluzzo', 'kg', 'pesce', 200, ['baccalà fresco', 'filetto di merluzzo'], ['torskefilet', 'torsk']),
  i('acciughe', 'Acciughe', 'kg', 'pesce', 400, ['alici'], ['ansjos']),
  // Latticini e uova
  i('uova', 'Uova', 'pz', 'latticini', 3.5, ['uovo'], ['egg']),
  i('latte', 'Latte', 'l', 'latticini', 23, [], ['melk']),
  i('burro', 'Burro', 'kg', 'latticini', 110, [], ['smør']),
  i('panna', 'Panna', 'l', 'latticini', 70, ['panna da cucina', 'panna fresca'], ['kremfløte']),
  i('matflote', 'Matfløte', 'l', 'latticini', 50, ['panna leggera'], ['matfløte']),
  i('parmigiano', 'Parmigiano', 'kg', 'latticini', 400, ['parmigiano reggiano', 'parmesan'], ['parmigiano', 'parmesan']),
  i('grana', 'Grana Padano', 'kg', 'latticini', 250, ['grana'], ['grana padano']),
  i('pecorino', 'Pecorino', 'kg', 'latticini', 380, ['pecorino romano'], ['pecorino']),
  i('formaggio', 'Formaggio', 'kg', 'latticini', 140, ['formaggio a fette', 'norvegia', 'formaggio giallo'], ['norvegia', 'gulost']),
  i('mozzarella', 'Mozzarella', 'kg', 'latticini', 120, ['fior di latte'], ['mozzarella']),
  i('pizzaost', 'Formaggio per pizza', 'kg', 'latticini', 110, ['mozzarella grattugiata', 'pizzaost'], ['revet pizzaost', 'pizzaost']),
  i('ricotta', 'Ricotta', 'kg', 'latticini', 150, [], ['ricotta']),
  i('kesam', 'Kesam', 'kg', 'latticini', 60, ['quark'], ['kesam']),
  i('mascarpone', 'Mascarpone', 'kg', 'latticini', 180, [], ['mascarpone']),
  i('kremost', 'Formaggio spalmabile', 'kg', 'latticini', 120, ['philadelphia'], ['kremost naturell']),
  // Dispensa
  i('passata', 'Passata', 'kg', 'dispensa', 30, ['passata di pomodoro', 'salsa di pomodoro'], ['passata']),
  i('pelati', 'Pelati', 'kg', 'dispensa', 25, ['pomodori pelati', 'polpa di pomodoro', 'pomodori in scatola'], ['hakkede tomater']),
  i('olio', "Olio d'oliva", 'l', 'dispensa', 150, ['olio', 'olio extravergine', 'olio evo'], ['olivenolje']),
  i('olive', 'Olive', 'kg', 'dispensa', 150, [], ['oliven']),
  i('capperi', 'Capperi', 'kg', 'dispensa', 200, [], ['kapers']),
  i('caffe', 'Caffè moka', 'kg', 'dispensa', 320, ['caffè', 'caffè espresso'], ['espresso', 'kaffe']),
  // Frutta e verdura
  i('pomodori', 'Pomodori', 'kg', 'frutta-verdura', 60, ['pomodorini'], ['tomater']),
  i('cipolle', 'Cipolle', 'kg', 'frutta-verdura', 25, ['cipolla'], ['løk']),
  i('aglio', 'Aglio', 'kg', 'frutta-verdura', 120, [], ['hvitløk']),
  i('carote', 'Carote', 'kg', 'frutta-verdura', 25, ['carota'], ['gulrøtter', 'gulrot']),
  i('sedano', 'Sedano', 'kg', 'frutta-verdura', 50, [], ['stangselleri']),
  i('patate', 'Patate', 'kg', 'frutta-verdura', 20, ['patata'], ['poteter']),
  i('zucchine', 'Zucchine', 'kg', 'frutta-verdura', 60, ['zucchina'], ['squash', 'zucchini']),
  i('melanzane', 'Melanzane', 'kg', 'frutta-verdura', 70, ['melanzana'], ['aubergine']),
  i('peperoni', 'Peperoni', 'kg', 'frutta-verdura', 80, ['peperone'], ['paprika']),
  i('funghi', 'Funghi', 'kg', 'frutta-verdura', 90, ['champignon'], ['sjampinjong']),
  i('spinaci', 'Spinaci', 'kg', 'frutta-verdura', 100, [], ['spinat']),
  i('broccoli', 'Broccoli', 'kg', 'frutta-verdura', 50, [], ['brokkoli']),
  i('cavolo', 'Cavolo nero', 'kg', 'frutta-verdura', 80, ['cavolo', 'verza'], ['grønnkål']),
  i('piselli', 'Piselli', 'kg', 'surgelati', 40, ['piselli surgelati'], ['erter']),
  i('limone', 'Limone', 'pz', 'frutta-verdura', 5, ['limoni'], ['sitron']),
  i('basilico', 'Basilico', 'pz', 'frutta-verdura', 30, ['basilico fresco'], ['basilikum']),
]

export const INGREDIENT_BY_ID = new Map(INGREDIENTS.map((x) => [x.id, x]))

export function ingredient(id: string): Ingredient {
  const x = INGREDIENT_BY_ID.get(id)
  if (!x) throw new Error(`Ingrediente sconosciuto: ${id}`)
  return x
}
