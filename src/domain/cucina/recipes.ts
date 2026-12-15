import { INGREDIENT_BY_ID } from './catalog'

// Ricette base di casa, quantità per una porzione nell'unità dell'ingrediente (kg, l o pezzi).
// Sale, pepe, spezie ed erbe secche si danno per scontati. Il primo ingrediente è quello che "fa" il piatto.

export type DishKind = 'primo' | 'risotto' | 'zuppa' | 'secondo' | 'unico'

export interface Recipe {
  id: string
  name: string
  kind: DishKind
  ingredients: { id: string; qty: number }[]
}

const r = (id: string, name: string, kind: DishKind, spec: string): Recipe => ({
  id,
  name,
  kind,
  ingredients: spec.split(/\s+/).map((part) => {
    const [ing, qty] = part.split(':')
    return { id: ing, qty: Number(qty) }
  }),
})

export const RECIPES: Recipe[] = [
  // Primi
  r('carbonara', 'Spaghetti alla carbonara', 'primo', 'pasta:.1 pancetta:.05 uova:1.5 pecorino:.025'),
  r('amatriciana', "Bucatini all'amatriciana", 'primo', 'pasta:.1 pancetta:.05 pelati:.12 pecorino:.02 olio:.005'),
  r('gricia', 'Pasta alla gricia', 'primo', 'pasta:.1 pancetta:.06 pecorino:.03'),
  r('aglio-olio', 'Aglio, olio e peperoncino', 'primo', 'pasta:.1 olio:.02 aglio:.008'),
  r('pomodoro', 'Pasta al pomodoro e basilico', 'primo', 'pasta:.1 passata:.15 olio:.01 aglio:.004 basilico:.2 parmigiano:.01'),
  r('bolognese', 'Pasta al ragù', 'primo', 'macinato:.1 pasta:.1 passata:.15 cipolle:.03 carote:.03 sedano:.02 olio:.01'),
  r('puttanesca', 'Spaghetti alla puttanesca', 'primo', 'pasta:.1 pelati:.15 olive:.02 capperi:.008 acciughe:.008 aglio:.004 olio:.01'),
  r('pasta-ceci', 'Pasta e ceci', 'primo', 'ceci:.12 pasta:.07 pelati:.05 cipolle:.03 aglio:.004 olio:.015'),
  r('pasta-fagioli', 'Pasta e fagioli', 'primo', 'fagioli:.12 pasta:.07 pelati:.05 cipolle:.03 carote:.02 sedano:.02 olio:.015'),
  r('pasta-patate', 'Pasta e patate', 'primo', 'patate:.2 pasta:.07 cipolle:.03 parmigiano:.015 olio:.015'),
  r('pasta-piselli', 'Pasta e piselli', 'primo', 'piselli:.12 pasta:.08 pancetta:.03 cipolle:.03 parmigiano:.01'),
  r('pasta-tonno', 'Pasta al tonno', 'primo', 'tonno:.06 pasta:.1 pelati:.12 aglio:.004 olio:.01'),
  r('cacio-pepe', 'Cacio e pepe', 'primo', 'pecorino:.05 pasta:.1'),
  r('norma', 'Pasta alla Norma', 'primo', 'melanzane:.2 pasta:.1 passata:.12 ricotta:.03 olio:.03 basilico:.2'),
  r('pasta-zucchine', 'Pasta con le zucchine', 'primo', 'zucchine:.2 pasta:.1 parmigiano:.02 olio:.015 aglio:.004'),
  r('pasta-broccoli', 'Pasta con i broccoli', 'primo', 'broccoli:.2 pasta:.1 acciughe:.006 aglio:.004 olio:.015'),
  r('pasta-funghi', 'Pasta funghi e panna', 'primo', 'funghi:.12 pasta:.1 panna:.06 aglio:.004 parmigiano:.01'),
  r('pasta-salmone', 'Pasta al salmone', 'primo', 'salmone:.08 pasta:.1 panna:.06 cipolle:.02'),
  r('pasta-salsiccia', 'Pasta salsiccia e funghi', 'primo', 'salsiccia:.08 pasta:.1 funghi:.08 panna:.04'),
  r('lasagne', 'Lasagne al forno', 'primo', 'macinato:.1 pasta:.08 passata:.15 latte:.12 burro:.012 farina:.012 parmigiano:.025 cipolle:.03'),
  r('pasta-forno', 'Pasta al forno', 'primo', 'macinato:.08 pasta:.1 passata:.15 mozzarella:.06 parmigiano:.02'),
  r('gnocchi', 'Gnocchi al pomodoro', 'primo', 'patate:.25 farina:.08 uova:.3 passata:.12 parmigiano:.015'),
  r('spinaci-ricotta', 'Pasta spinaci e ricotta', 'primo', 'spinaci:.1 ricotta:.07 pasta:.1 parmigiano:.01'),
  // Risotti
  r('risotto-parmigiano', 'Risotto alla parmigiana', 'risotto', 'arborio:.09 parmigiano:.03 burro:.02 cipolle:.03'),
  r('risotto-funghi', 'Risotto ai funghi', 'risotto', 'funghi:.12 arborio:.09 burro:.015 parmigiano:.02 cipolle:.03'),
  r('risotto-zucchine', 'Risotto alle zucchine', 'risotto', 'zucchine:.15 arborio:.09 parmigiano:.02 burro:.01 cipolle:.03'),
  r('risi-bisi', 'Risi e bisi', 'risotto', 'piselli:.12 arborio:.08 pancetta:.03 parmigiano:.015 cipolle:.03'),
  r('risotto-salsiccia', 'Risotto alla salsiccia', 'risotto', 'salsiccia:.08 arborio:.09 parmigiano:.02 cipolle:.03'),
  // Zuppe
  r('minestrone', 'Minestrone', 'zuppa', 'zucchine:.08 patate:.1 carote:.05 sedano:.03 fagioli:.06 pasta:.04 cipolle:.03 olio:.01'),
  r('lenticchie', 'Zuppa di lenticchie', 'zuppa', 'lenticchie:.08 carote:.04 sedano:.03 cipolle:.03 pelati:.05 olio:.01'),
  r('ribollita', 'Ribollita', 'zuppa', 'cavolo:.1 fagioli:.1 pane:.06 carote:.04 sedano:.03 cipolle:.03 olio:.02'),
  r('stracciatella', 'Stracciatella in brodo', 'zuppa', 'uova:2 parmigiano:.02 pasta:.03'),
  r('pappa-pomodoro', 'Pappa al pomodoro', 'zuppa', 'pelati:.2 pane:.08 basilico:.2 aglio:.004 olio:.02'),
  r('zuppa-ceci', 'Zuppa di ceci', 'zuppa', 'ceci:.15 patate:.08 cipolle:.03 aglio:.004 olio:.015'),
  r('passato', 'Passato di verdure', 'zuppa', 'patate:.12 carote:.08 zucchine:.08 cipolle:.04 parmigiano:.01 olio:.01'),
  // Secondi
  r('cacciatora', 'Pollo alla cacciatora', 'secondo', 'pollo:.2 pelati:.12 cipolle:.04 olive:.02 olio:.01'),
  r('pollo-limone', 'Pollo al limone con patate', 'secondo', 'pollo:.18 patate:.2 limone:.5 olio:.015'),
  r('cotoletta', 'Cotoletta di pollo', 'secondo', 'pollo:.15 uova:.5 pane:.04 farina:.02 olio:.03'),
  r('polpette', 'Polpette al sugo', 'secondo', 'macinato:.13 passata:.15 uova:.4 pane:.03 parmigiano:.015'),
  r('salsiccia-patate', 'Salsiccia e patate al forno', 'secondo', 'salsiccia:.15 patate:.25 olio:.015'),
  r('frittata-patate', 'Frittata di patate e cipolle', 'secondo', 'uova:2.5 patate:.15 cipolle:.05 parmigiano:.01 olio:.01'),
  r('frittata-zucchine', 'Frittata di zucchine', 'secondo', 'uova:2.5 zucchine:.15 parmigiano:.015 olio:.01'),
  r('uova-purgatorio', 'Uova in purgatorio', 'secondo', 'uova:2 pelati:.15 pane:.06 olio:.01'),
  r('parmigiana', 'Parmigiana di melanzane', 'secondo', 'melanzane:.3 passata:.15 mozzarella:.07 parmigiano:.025 olio:.03'),
  r('peperonata', 'Peperonata con salsiccia', 'secondo', 'peperoni:.2 salsiccia:.1 cipolle:.05 pelati:.05 olio:.015'),
  r('salmone-forno', 'Salmone al forno con patate', 'secondo', 'salmone:.15 patate:.2 limone:.3 olio:.01'),
  r('livornese', 'Merluzzo alla livornese', 'secondo', 'merluzzo:.18 pelati:.12 olive:.02 capperi:.005 olio:.01'),
  r('scaloppine', 'Scaloppine al limone', 'secondo', 'pollo:.15 burro:.02 farina:.015 limone:.5'),
  r('spezzatino', 'Spezzatino con patate', 'secondo', 'manzo:.18 patate:.2 pelati:.06 carote:.04 cipolle:.03'),
  r('zucchine-ripiene', 'Zucchine ripiene', 'secondo', 'zucchine:.25 macinato:.08 parmigiano:.015 pane:.02 uova:.3'),
  r('peperoni-ripieni', 'Peperoni ripieni', 'secondo', 'peperoni:.25 macinato:.08 riso:.03 passata:.06'),
  r('tonno-fagioli', 'Insalata tonno, fagioli e cipolla', 'secondo', 'fagioli:.12 tonno:.06 cipolle:.03 olio:.015'),
  r('caprese', 'Caprese', 'secondo', 'mozzarella:.125 pomodori:.2 basilico:.2 olio:.015'),
  // Piatti unici
  r('pizza', 'Pizza margherita', 'unico', 'farina:.15 mozzarella:.08 passata:.08 lievito:.25 olio:.01'),
  r('focaccia', 'Focaccia', 'unico', 'farina:.12 olio:.025 lievito:.25'),
  r('polenta-salsiccia', 'Polenta e salsiccia', 'unico', 'polenta:.08 salsiccia:.12 pelati:.1 parmigiano:.01'),
  r('panzanella', 'Panzanella', 'unico', 'pane:.1 pomodori:.2 cipolle:.03 basilico:.2 olio:.02'),
  r('insalata-riso', 'Insalata di riso', 'unico', 'riso:.09 tonno:.05 uova:1 piselli:.04 formaggio:.03'),
  r('calzone', 'Calzone prosciutto e mozzarella', 'unico', 'farina:.15 mozzarella:.08 prosciutto:.04 passata:.05 lievito:.25'),
  r('pasta-frittata', 'Frittata di pasta', 'unico', 'pasta:.08 uova:2 parmigiano:.02 olio:.01'),
]

// Controllo all'avvio: ogni ingrediente delle ricette deve esistere nel catalogo.
for (const rec of RECIPES) for (const x of rec.ingredients) if (!INGREDIENT_BY_ID.has(x.id) || !(x.qty > 0)) throw new Error(`Ricetta ${rec.id}: ${x.id}`)
