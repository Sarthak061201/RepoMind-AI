import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RepositoryWorkspaceProvider } from './workspace/RepositoryWorkspaceProvider'
import App from './App'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RepositoryWorkspaceProvider><App /></RepositoryWorkspaceProvider>
  </StrictMode>,
)
