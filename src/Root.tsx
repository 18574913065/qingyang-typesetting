import { useEffect, useState } from 'react'
import App from './App'
import Landing from './Landing'

export default function Root() {
  const [hash, setHash] = useState(window.location.hash)

  useEffect(() => {
    const onHash = () => setHash(window.location.hash)
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  return hash.startsWith('#/app') ? <App /> : <Landing />
}
