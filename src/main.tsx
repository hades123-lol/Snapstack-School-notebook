import { createRoot } from 'react-dom/client'
import '@fontsource/lora/latin-400.css'
import '@fontsource/lora/latin-400-italic.css'
import '@fontsource/lora/latin-700.css'
import '@fontsource/caveat/latin-400.css'
import '@fontsource/caveat/latin-700.css'
import '@fontsource/jetbrains-mono/latin-400.css'
import '@fontsource/jetbrains-mono/latin-700.css'
import '@fontsource/nunito/latin-400.css'
import '@fontsource/nunito/latin-700.css'
import { App } from './App'
import { applySettings, watchSystemTheme } from './settings'
import './css/base.css'
import './css/editor.css'
import './css/features.css'

applySettings()
watchSystemTheme()
createRoot(document.getElementById('root')!).render(<App />)

