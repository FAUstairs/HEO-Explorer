import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export default function FloatingResourcePreview({ anchor, children, interactive = false }: {
    anchor: Element
    children: ReactNode
    interactive?: boolean
}) {
    const previewFrame = useRef<HTMLDivElement>(null)

    useLayoutEffect(() => {
        const frame = previewFrame.current
        if (!frame || !anchor) return

        const visualViewport = window.visualViewport

        function positionPreview() {
            if (!frame || !anchor) return
            const gap = 8
            const separation = interactive ? 0 : gap
            const left = visualViewport?.offsetLeft ?? 0
            const top = visualViewport?.offsetTop ?? 0
            const widthAvailable = visualViewport?.width ?? document.documentElement.clientWidth
            const heightAvailable = visualViewport?.height ?? document.documentElement.clientHeight
            const right = left + widthAvailable
            const bottom = top + heightAvailable
            const node = anchor.getBoundingClientRect()
            const viewport = anchor.closest('.instance-diagram-viewport')?.getBoundingClientRect()
            if (!anchor.isConnected || node.bottom <= Math.max(viewport?.top ?? top, top)
                || node.top >= Math.min(viewport?.bottom ?? bottom, bottom)
                || node.right <= Math.max(viewport?.left ?? left, left)
                || node.left >= Math.min(viewport?.right ?? right, right)) {
                frame.style.visibility = 'hidden'
                return
            }

            const spaces = [
                { side: 'right', size: right - node.right - gap - separation },
                { side: 'left', size: node.left - left - gap - separation },
                { side: 'bottom', size: bottom - node.bottom - gap - separation },
                { side: 'top', size: node.top - top - gap - separation },
            ]
            const naturalWidth = Math.max(0, Math.min(440, widthAvailable - 2 * gap))
            const naturalHeight = Math.max(0, Math.min(280, heightAvailable - 2 * gap))
            const horizontal = (side: string) => side === 'right' || side === 'left'
            const placement = spaces.find(({ side, size }) => size >= (horizontal(side) ? naturalWidth : naturalHeight))
                ?? spaces.reduce((best, candidate) => candidate.size > best.size ? candidate : best)
            if (placement.size <= 0 || !naturalWidth || !naturalHeight) {
                frame.style.visibility = 'hidden'
                return
            }

            const { side, size } = placement
            frame.style.width = `${horizontal(side) ? Math.min(size, naturalWidth) : naturalWidth}px`
            frame.style.maxHeight = `${horizontal(side) ? naturalHeight : Math.min(size, naturalHeight)}px`
            const { width, height } = frame.getBoundingClientRect()
            const x = side === 'right' ? node.right + separation : side === 'left' ? node.left - width - separation : node.left
            const y = side === 'bottom' ? node.bottom + separation : side === 'top' ? node.top - height - separation : node.top
            frame.style.left = `${Math.max(left + gap, Math.min(x, right - width - gap))}px`
            frame.style.top = `${Math.max(top + gap, Math.min(y, bottom - height - gap))}px`
            frame.style.visibility = 'visible'
        }

        positionPreview()
        const observer = new ResizeObserver(positionPreview)
        observer.observe(frame)
        observer.observe(anchor)
        visualViewport?.addEventListener('resize', positionPreview)
        visualViewport?.addEventListener('scroll', positionPreview)
        window.addEventListener('resize', positionPreview)
        window.addEventListener('scroll', positionPreview, true)
        return () => {
            observer.disconnect()
            visualViewport?.removeEventListener('resize', positionPreview)
            visualViewport?.removeEventListener('scroll', positionPreview)
            window.removeEventListener('resize', positionPreview)
            window.removeEventListener('scroll', positionPreview, true)
        }
    }, [anchor, interactive])

    return createPortal(
        <div className={`floating-resource-preview${interactive ? ' interactive' : ''}`} ref={previewFrame}>{children}</div>,
        document.body,
    )
}
