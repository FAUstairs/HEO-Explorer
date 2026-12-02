export type Binding = { value?: string; datatype?: string; 'xml:lang'?: string } | string
export type Literal = { predicate: string; value: string; language?: string }

export function bindingValue(binding?: Binding) {
    return typeof binding === 'string' ? binding : binding?.value
}

export function addLiteral(literals: Map<string, Literal>, predicateBinding?: Binding, binding?: Binding) {
    const predicate = bindingValue(predicateBinding)
    const value = bindingValue(binding)
    if (!predicate || value === undefined) return
    const metadata = typeof binding === 'object' ? binding : undefined
    const language = metadata?.['xml:lang']
    literals.set(JSON.stringify([predicate, value, language, metadata?.datatype]), { predicate, value, language })
}

export default function StructureLiterals({ values }: { values: Map<string, Literal> }) {
    if (!values.size) return null
    const literals = [...values.entries()].sort(([, a], [, b]) =>
        a.predicate.localeCompare(b.predicate) || a.value.localeCompare(b.value))
    return <dl className="institution-literals">
        {literals.map(([key, literal]) => <div key={key}>
            <dt title={literal.predicate}>{literal.predicate.split(/[/#]/).pop() || literal.predicate}</dt>
            <dd lang={literal.language}>{literal.value}{literal.language && <small> ({literal.language})</small>}</dd>
        </div>)}
    </dl>
}
