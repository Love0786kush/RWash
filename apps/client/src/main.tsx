import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { AnimateUIProvider } from '@animate-ui/react/provider'
import { MotionConfig } from 'motion/react'
import './index.css'
import App from './App'
import { ErrorBoundary } from './components/ErrorBoundary'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      {/*
        AnimateUIProvider paces every Animate UI primitive with one `tempo`
        number. `checkAnimation="pop"` gives indicators and confirmations the
        springy pop, and `reducedMotion="user"` makes the whole app respect the
        OS setting — the library swaps springs for plain fades.
      */}
      <AnimateUIProvider tempo={1} checkAnimation="pop" reducedMotion="user">
        <MotionConfig reducedMotion="user">
          <App />
        </MotionConfig>
      </AnimateUIProvider>
    </ErrorBoundary>
  </StrictMode>,
)
