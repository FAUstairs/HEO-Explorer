import { useEffect, useRef, type ReactNode } from 'react'
import { Wrench } from 'lucide-react'
import AccountMenu from './AccountMenu'
import HomeLogo from './HomeLogo'

const toolLabels = {
    structures: 'Structures',
    diagram: 'Diagram',
    sparql: 'SPARQL',
    tbox: 'TBox',
    modules: 'Questions',
    'module-annotation': 'Module Annotation',
} as const

export type ExplorerTool = keyof typeof toolLabels

export default function ExplorerHeader({ onHome, onAdmin, onOpenTool, onLogout, onChangePassword, title, children }: {
    onHome?: () => void
    onAdmin?: () => void
    onOpenTool: (tool: ExplorerTool) => void
    onLogout: () => void
    onChangePassword: () => void
    title?: string
    children: ReactNode
}) {
    const tools = useRef<HTMLDetailsElement>(null)
    const toolsTrigger = useRef<HTMLElement>(null)

    useEffect(() => {
        function closeOutside(event: PointerEvent) {
            const menu = tools.current
            if (menu?.open && event.target instanceof Node && !menu.contains(event.target)) menu.open = false
        }
        document.addEventListener('pointerdown', closeOutside)
        return () => document.removeEventListener('pointerdown', closeOutside)
    }, [])

    return (
        <header className="topbar">
            <HomeLogo onHome={onHome} title={title} />
            <div className="header-actions">
                <div className="desktop-header-actions">{children}</div>
                <details className="account-menu" ref={tools} onKeyDown={(event) => {
                    if (event.key !== 'Escape' || !tools.current?.open) return
                    event.preventDefault()
                    tools.current.open = false
                    toolsTrigger.current?.focus()
                }}>
                    <summary className="refresh-button" ref={toolsTrigger}><Wrench size={16} aria-hidden="true" /> Tool</summary>
                    <div className="account-menu-options">
                        {(Object.keys(toolLabels) as ExplorerTool[]).map((tool) => <button key={tool} type="button" onClick={() => {
                            if (tools.current) tools.current.open = false
                            toolsTrigger.current?.focus()
                            onOpenTool(tool)
                        }}>{toolLabels[tool]}</button>)}
                    </div>
                </details>
                <AccountMenu onAdmin={onAdmin} onLogout={onLogout} onChangePassword={onChangePassword} mobileActions={children} />
            </div>
        </header>
    )
}
