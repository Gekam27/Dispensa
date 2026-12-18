import { useSyncExternalStore } from 'react'
import { getValute, iscriviValute } from '../domain/currency'

/** Le valute scelte in Impostazioni; il componente si ridisegna quando cambiano. */
export const useValute = () => useSyncExternalStore(iscriviValute, getValute, getValute)
