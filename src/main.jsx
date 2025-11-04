import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './App.css'
import ChatOverlay from './App.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ChatOverlay />
  </StrictMode>,
)
