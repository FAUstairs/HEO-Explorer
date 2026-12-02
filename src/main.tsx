import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import Disco from './Disco'
import RickRoll from './RickRoll'
import Snowfall from './Snowfall'
import { initialiseTheme } from './theme'
import './styles.css'

initialiseTheme()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <Snowfall />
    <Disco />
    <RickRoll />
  </StrictMode>,
)
