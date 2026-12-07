export type ScanMode = 'auto' | 'text' | 'table'
let mode: ScanMode = 'auto'
export const getScanMode = () => mode
export const setScanMode = (next: ScanMode) => { mode = next }
