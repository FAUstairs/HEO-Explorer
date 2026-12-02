import { useEffect, useState } from 'react'
import { AlertCircle, ChevronDown, ChevronRight, LoaderCircle } from 'lucide-react'
import { authenticatedFetch } from './api'
import StructureLiterals, { addLiteral, bindingValue, type Binding, type Literal } from './StructureLiterals'

type TreeEntry = { iri: string; name: string; parents: Set<string>; literals: Map<string, Literal> }
type TreeRow = Partial<Record<'iri' | 'name' | 'parent' | 'predicate' | 'value', Binding>>

function buildHierarchy(rows: TreeRow[]) {
    const institutions = new Map<string, TreeEntry>()
    for (const row of rows) {
        const iri = bindingValue(row.iri)
        if (!iri) continue
        const institution = institutions.get(iri) ?? { iri, name: '', parents: new Set<string>(), literals: new Map<string, Literal>() }
        const name = bindingValue(row.name)
        if (name && (!institution.name || name.localeCompare(institution.name) < 0)) institution.name = name
        const parent = bindingValue(row.parent)
        if (parent && parent !== iri) institution.parents.add(parent)
        addLiteral(institution.literals, row.predicate, row.value)
        institutions.set(iri, institution)
    }

    const ordered = [...institutions.values()].sort((a, b) => label(a).localeCompare(label(b)) || a.iri.localeCompare(b.iri))
    const children = new Map<string, TreeEntry[]>()
    const roots = []
    for (const institution of ordered) {
        const knownParents = [...institution.parents].filter((parent) => institutions.has(parent))
        if (!knownParents.length) roots.push(institution)
        for (const parent of knownParents) {
            const siblings = children.get(parent) ?? []
            siblings.push(institution)
            children.set(parent, siblings)
        }
    }

    // Make components with circular parent data reachable without recursing indefinitely.
    const visited = new Set<string>()
    function visit(start: TreeEntry) {
        const pending = [start]
        while (pending.length) {
            const current = pending.pop()!
            if (visited.has(current.iri)) continue
            visited.add(current.iri)
            for (const child of children.get(current.iri) ?? []) pending.push(child)
        }
    }
    roots.forEach(visit)
    for (const institution of ordered) {
        if (visited.has(institution.iri)) continue
        roots.push(institution)
        visit(institution)
    }

    return { roots, children, count: ordered.length }
}

function label(institution: TreeEntry) {
    return institution.name || institution.iri
}

const levelColors = ['blue', 'green', 'amber', 'violet', 'rose'] as const

function TreeItem({ institution, children, path }: {
    institution: TreeEntry
    children: Map<string, TreeEntry[]>
    path: ReadonlySet<string>
}) {
    const [expanded, setExpanded] = useState(false)
    const nextPath = new Set(path).add(institution.iri)
    const branches = (children.get(institution.iri) ?? []).filter((child) => !nextPath.has(child.iri))
    const name = label(institution)
    return <li data-level-color={levelColors[path.size % levelColors.length]}>
        {branches.length > 0
            ? <button type="button" className="institution-branch" aria-expanded={expanded} title={institution.iri}
                onClick={() => setExpanded(!expanded)}>
                {expanded ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}
                {name}
            </button>
            : <span className="institution-leaf" title={institution.iri}>{name}</span>}
        <StructureLiterals values={institution.literals} />
        {expanded && <ul>{branches.map((child) =>
            <TreeItem key={child.iri} institution={child} children={children} path={nextPath} />
        )}</ul>}
    </li>
}

export default function StructureTree({ endpoint, token, query, label, empty }: {
    endpoint: string
    token: string
    query: string
    label: string
    empty: string
}) {
    const [hierarchy, setHierarchy] = useState<ReturnType<typeof buildHierarchy> | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [attempt, setAttempt] = useState(0)

    useEffect(() => {
        const controller = new AbortController()
        const { signal } = controller
        setHierarchy(null)
        setError(null)
        async function load() {
            try {
                const response = await authenticatedFetch(endpoint, token, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
                    body: new URLSearchParams({ query }),
                    signal,
                })
                if (!response.ok) throw new Error(`The ontology service returned HTTP ${response.status}.`)
                const payload = await response.json()
                const rows = Array.isArray(payload) ? payload : payload?.results?.bindings ?? payload?.bindings
                if (!Array.isArray(rows)) throw new Error('The ontology service returned unexpected data.')
                if (!signal.aborted) setHierarchy(buildHierarchy(rows))
            } catch (cause) {
                if (!signal.aborted) setError(cause instanceof Error ? cause.message : 'The structure could not be loaded.')
            }
        }
        void load()
        return () => controller.abort()
    }, [attempt, endpoint, query, token])

    return <>
        {error ? <div className="notice error">
            <AlertCircle size={20} /><div><strong>Loading failed</strong><p>{error}</p></div>
            <button type="button" onClick={() => setAttempt((value) => value + 1)}>Try again</button>
        </div> : !hierarchy ? <div className="loading" role="status"><LoaderCircle className="spin" size={24} /> Loading …</div>
            : !hierarchy.count ? <p>{empty}</p>
            : <ul className="institution-tree" aria-label={label}>
                {hierarchy.roots.map((root) => <TreeItem key={root.iri} institution={root} children={hierarchy.children} path={new Set()} />)}
            </ul>}
    </>
}
