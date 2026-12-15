// La chiave Gemini resta solo su questo dispositivo (localStorage), mai nel database.
const KEY = 'dispensa.geminiKey'
export const getGeminiKey = () => (typeof localStorage === 'undefined' ? '' : localStorage.getItem(KEY) ?? '')
export const setGeminiKey = (v: string) => (v.trim() ? localStorage.setItem(KEY, v.trim()) : localStorage.removeItem(KEY))
