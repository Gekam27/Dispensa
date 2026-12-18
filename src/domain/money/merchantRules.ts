// Regole di base: esercente → categoria (e catena, per abbinare gli scontrini).
// Catene della spesa norvegesi, trasporti di Trondheim e della Norvegia, abbonamenti e negozi comuni.
// Le frasi sono già nella forma di normalizeMerchant (minuscole, senza accenti, æ→ae, ø→o) e valgono a parole intere.
import type { SpendCategory } from '../../data/types'

export interface BuiltinRule { phrases: string[]; category: SpendCategory; chain?: string }

export const BUILTIN_RULES: BuiltinRule[] = [
  // Spesa: le catene della tabella chains (id uguali)
  { phrases: ['rema 1000', 'rema'], category: 'spesa', chain: 'rema' },
  { phrases: ['kiwi'], category: 'spesa', chain: 'kiwi' },
  { phrases: ['bunnpris'], category: 'spesa', chain: 'bunnpris' },
  { phrases: ['coop extra', 'extra'], category: 'spesa', chain: 'coop-extra' },
  { phrases: ['coop prix', 'prix'], category: 'spesa', chain: 'coop-prix' },
  { phrases: ['coop mega', 'mega'], category: 'spesa', chain: 'coop-mega' },
  { phrases: ['coop obs', 'obs'], category: 'spesa', chain: 'obs' },
  { phrases: ['coop marked'], category: 'spesa', chain: 'coop-marked' },
  { phrases: ['meny'], category: 'spesa', chain: 'meny' },
  { phrases: ['eurospar', 'spar'], category: 'spesa', chain: 'spar' },
  { phrases: ['joker'], category: 'spesa', chain: 'joker' },
  { phrases: ['oda', 'oda no', 'kolonial'], category: 'spesa', chain: 'oda' },
  { phrases: ['europris'], category: 'spesa', chain: 'europris' },
  { phrases: ['matkroken', 'naerbutikken', 'coop', 'lidl', 'holdbart', 'gulating'], category: 'spesa' },
  // Casa e negozi
  { phrases: ['normal'], category: 'casa', chain: 'normal' },
  { phrases: ['clas ohlson'], category: 'casa', chain: 'clas-ohlson' },
  { phrases: ['biltema'], category: 'casa', chain: 'biltema' },
  { phrases: ['ikea', 'jysk', 'rusta', 'jernia', 'nille', 'flying tiger', 'sostrene grene', 'kid interior', 'obs bygg', 'coop obs bygg', 'byggmakker', 'coop bygg', 'tilbords', 'sit bolig', 'boligbygg'], category: 'casa' },
  // Shopping: vestiti, elettronica, sport
  { phrases: ['elkjop', 'power', 'komplett', 'netonnet', 'kjell', 'apple store', 'xxl', 'intersport', 'sport 1', 'hm', 'h m', 'cubus', 'dressmann', 'bik bok', 'carlings', 'zara', 'lindex', 'kappahl', 'cos', 'weekday', 'monki', 'skoringen', 'eurosko', 'nordstan', 'zalando', 'boozt', 'amazon', 'temu', 'shein', 'aliexpress', 'finn'], category: 'shopping' },
  // Bollette: telefono, internet, luce
  { phrases: ['telenor', 'telia', 'ice', 'talkmore', 'chilimobil', 'onecall', 'happybytes', 'altibox', 'telia norge', 'fjordkraft', 'tibber', 'trondelag kraft', 'tensio', 'hafslund', 'fortum', 'gudbrandsdal energi'], category: 'bollette' },
  // Studio
  { phrases: ['akademika', 'ark', 'norli', 'tanum', 'adlibris', 'ntnu', 'sit', 'studentsamskipnaden', 'coursera', 'udemy'], category: 'studio' },
  // Cura personale
  { phrases: ['frisor', 'barber', 'cutters', 'vita', 'kicks'], category: 'cura' },
  // Trasporti (Trondheim e Norvegia)
  { phrases: ['atb', 'atb as', 'atb mobillett', 'trondheim bysykkel', 'bysykkel'], category: 'trasporti' },
  { phrases: ['vy', 'vy tog', 'vy buss', 'nsb', 'sj nord', 'go ahead', 'entur', 'flytoget', 'flybussen', 'vaernes ekspressen', 'vaernesekspressen'], category: 'trasporti' },
  { phrases: ['sas', 'scandinavian airlines', 'norwegian', 'norwegian air', 'wideroe', 'ryanair', 'klm', 'lufthansa', 'flyr', 'airbnb', 'booking com', 'hotels com', 'scandic', 'thon hotel', 'nordic choice', 'strawberry', 'hostelworld'], category: 'viaggi' },
  { phrases: ['ruter', 'skyss', 'kolumbus', 'brakar', 'fram', 'boreal', 'tide', 'fjord1', 'hurtigruten'], category: 'trasporti' },
  { phrases: ['taxi', 'trondheim taxi', 'uber', 'bolt', 'voi', 'tier', 'ryde', 'easypark', 'apcoa', 'onepark', 'parkering', 'parking', 'autopass', 'circle k', 'esso', 'shell', 'uno x', 'yx', 'st1'], category: 'trasporti' },
  // Mangiare fuori
  { phrases: ['7 eleven', 'narvesen', 'deli de luca', 'mix', 'mcdonalds', 'mcdonald s', 'burger king', 'max burgers', 'peppes', 'peppes pizza', 'dominos', 'egon', 'starbucks', 'espresso house', 'kaffebrenneriet', 'baker brun', 'godt brod', 'foodora', 'wolt', 'just eat', 'samfundet', 'sit kafe'], category: 'fuori' },
  { phrases: ['restaurant', 'restaurang', 'cafe', 'kafe', 'kaffe', 'bar', 'pub', 'pizza', 'pizzeria', 'sushi', 'burger', 'kebab', 'bakeri', 'bakery'], category: 'fuori' },
  // Abbonamenti
  { phrases: ['spotify', 'netflix', 'apple com bill', 'apple com', 'icloud', 'youtube', 'google', 'disney', 'hbo', 'max', 'viaplay', 'tv 2 play', 'nrk', 'chatgpt', 'openai', 'claude', 'anthropic', 'patreon', 'storytel', 'audible'], category: 'abbonamenti' },
  // Salute
  { phrases: ['apotek', 'apotek 1', 'vitusapotek', 'boots', 'boots apotek', 'legevakt', 'tannlege', 'lege', 'fysioterapi', 'sats', 'evo', 'fresh fitness', 'sit trening'], category: 'salute' },
  // Svago
  { phrases: ['kino', 'nova kino', 'trondheim kino', 'ticketmaster', 'billettservice', 'tikkio', 'steam', 'playstation', 'xbox', 'nintendo', 'vinmonopolet', 'olavshallen', 'trondelag teater'], category: 'svago' },
]
