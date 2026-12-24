import React from 'react'
import ReactDOM from 'react-dom/client'
import { App } from './App'
// React Flow's stylesheet first, so ours can override it.
import '@xyflow/react/dist/style.css'
import './styles.css'
import './simulator.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
