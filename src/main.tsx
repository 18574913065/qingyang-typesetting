import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import DisableDevtool from 'disable-devtool'
import './index.css'
import Root from './Root.tsx'

// 开发者工具防护开关：默认关闭（生产模式下也不生效）。
// 如需临时启用改为 true；启用后带 ?ddtk=mopai-dev 可临时绕过以便调试。
const ENABLE_DEVTOOL_PROTECTION = false

if (import.meta.env.PROD && ENABLE_DEVTOOL_PROTECTION) {
  DisableDevtool({
    disableMenu: true,
    md5: '5271e332a9d8eb2aad6074c54aa41430',
    tkName: 'ddtk',
    clearIntervalWhenDevOpenTrigger: true,
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
)
