import { useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import { AlertCircle, ArrowLeft, ChevronDown, ChevronRight, LoaderCircle } from 'lucide-react'
import { authenticatedFetch } from './api'
import { sparqlIri } from './sparqlIri'
import { classNamespaces } from './classNamespaces'
import type { ExaminationSelection } from './structureLocation'
import FloatingResourcePreview from './FloatingResourcePreview'
import StructureLiterals, { addLiteral, bindingValue, type Binding, type Literal } from './StructureLiterals'

type Entry = { iri: string; name: string; literals: Map<string, Literal> }
type Access = { endpoint: string; token: string }
type Row = Partial<Record<'iri' | 'predicate' | 'value' | 'spec', Binding>>

const labels = {
    Subject: 'subjectName',
    CourseOfStudy: 'programTitle',
    ExamRegulation: 'regulationCode',
    ModuleAccount: 'moduleAccountName',
    Module: 'moduleName',
    CourseSpec: 'courseTitle',
    CourseOffering: 'courseOfferingTitle',
} as const
type Kind = keyof typeof labels

function entryQuery(kind: Kind, relation = '') {
    return `
PREFIX heo: <${classNamespaces.HEO}>
SELECT DISTINCT ?iri ?predicate ?value WHERE {
    ?iri a heo:${kind} .
    ${relation}
    FILTER(isIRI(?iri))
    OPTIONAL { ?iri ?predicate ?value . FILTER(isLiteral(?value)) }
}`
}

function accountParentPattern(account: string, regulation: string) {
    return `
        ${account} heo:partOfModuleAccount ?parentAccount .
        ?parentAccount a heo:ModuleAccount ; heo:moduleAccountDefinedBy ${regulation} .
        FILTER(?parentAccount != ${account})`
}

function totalAccountName(account: string) {
    return `
        ${account} heo:moduleAccountName ?totalName .
        FILTER(LCASE(STR(?totalName)) = "gesamtkonto")`
}

function topLevelTotalAccount(regulation: string) {
    return `
        ?totalAccount a heo:ModuleAccount ; heo:moduleAccountDefinedBy ${regulation} .
        ${totalAccountName('?totalAccount')}
        FILTER NOT EXISTS { ${accountParentPattern('?totalAccount', regulation)} }`
}

function moduleAccountsQuery(regulation: string, programme: string, parents: Entry[]) {
    const regulationIri = sparqlIri(regulation)
    const parent = parents[parents.length - 1]
    const branches = parent
        ? `?iri heo:partOfModuleAccount ${sparqlIri(parent.iri)} .
           FILTER(?iri NOT IN (${parents.map((entry) => sparqlIri(entry.iri)).join(', ')}))`
        : `FILTER(
            (NOT EXISTS { ${accountParentPattern('?iri', regulationIri)} }
                && NOT EXISTS { ${totalAccountName('?iri')} })
            || EXISTS {
                ?iri heo:partOfModuleAccount ?totalAccount .
                ${topLevelTotalAccount(regulationIri)}
                FILTER(?iri != ?totalAccount)
            }
        )`
    return entryQuery('ModuleAccount', `
        ${regulationIri} heo:definesProgram ${sparqlIri(programme)} .
        ?iri heo:moduleAccountDefinedBy ${regulationIri} .
        ${branches}`)
}

function modulesQuery(regulation: string, programme: string, parent?: Entry) {
    const regulationIri = sparqlIri(regulation)
    const account = parent ? sparqlIri(parent.iri) : '?totalAccount'
    return entryQuery('Module', `
        ${regulationIri} heo:definesProgram ${sparqlIri(programme)} .
        ${parent ? '' : topLevelTotalAccount(regulationIri)}
        ?placement heo:isInModuleAccount ${account} ;
                   heo:basedOnModule ?iri .`)
}

function modulesInRegulation(regulation: string, programme: string, module: string) {
    const regulationIri = sparqlIri(regulation)
    return `
        ${regulationIri} heo:definesProgram ${sparqlIri(programme)} .
        ?account a heo:ModuleAccount ; heo:moduleAccountDefinedBy ${regulationIri} .
        ?placement heo:isInModuleAccount ?account ; heo:basedOnModule ${module} .`
}

function courseTypeMatches(regulation: string, programme: string) {
    return `
        ${modulesInRegulation(regulation, programme, '?iri')}
        ?iri a heo:Module .
        ?spec a heo:CourseSpec ; heo:partOfModule ?iri ; heo:courseType ?type .
        FILTER(isLiteral(?type) && STRLEN(STR(?type)) > 0)`
}

function courseTypesQuery(regulation: string, programme: string) {
    return `
PREFIX heo: <${classNamespaces.HEO}>
SELECT DISTINCT ?value WHERE {
    ${courseTypeMatches(regulation, programme)}
    BIND(STR(?type) AS ?value)
}`
}

function modulesByCourseTypeQuery(regulation: string, programme: string, type: string) {
    return `
PREFIX heo: <${classNamespaces.HEO}>
SELECT DISTINCT ?iri ?predicate ?value WHERE {
    {
        SELECT DISTINCT ?iri WHERE {
            ${courseTypeMatches(regulation, programme)}
            FILTER(isIRI(?iri) && STR(?type) = ${JSON.stringify(type)})
        }
    }
    OPTIONAL { ?iri ?predicate ?value . FILTER(isLiteral(?value)) }
}`
}

function courseDetailsQuery(module: string) {
    return `
PREFIX heo: <${classNamespaces.HEO}>
SELECT DISTINCT ?spec ?iri ?predicate ?value WHERE {
    {
        ?iri a heo:CourseSpec ; heo:partOfModule ${sparqlIri(module)} .
        BIND(?iri AS ?spec)
    }
    UNION
    {
        ?spec a heo:CourseSpec ; heo:partOfModule ${sparqlIri(module)} .
        ?iri a heo:CourseOffering ; heo:offeringOf ?spec .
    }
    FILTER(isIRI(?spec) && isIRI(?iri))
    OPTIONAL { ?iri ?predicate ?value . FILTER(isLiteral(?value)) }
}`
}

async function fetchStructureRows({ endpoint, token }: Access, query: string, signal: AbortSignal): Promise<Row[]> {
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
    return rows
}

function parseEntries(rows: Row[], kind: Kind): Entry[] {
    const entries = new Map<string, Entry>()
    for (const row of rows as Row[]) {
        const iri = bindingValue(row.iri)
        if (!iri) continue
        const name = bindingValue(row.predicate) === `${classNamespaces.HEO}${labels[kind]}` ? bindingValue(row.value) : undefined
        const entry = entries.get(iri) ?? { iri, name: iri, literals: new Map<string, Literal>() }
        if (name && (entry.name === iri || name.localeCompare(entry.name) < 0)) entry.name = name
        addLiteral(entry.literals, row.predicate, row.value)
        entries.set(iri, entry)
    }
    return [...entries.values()].sort((a, b) => a.name.localeCompare(b.name) || a.iri.localeCompare(b.iri))
}

function EntryRow({ entry, selected, onSelect, showPreview }: {
    entry: Entry
    selected: boolean
    showPreview: boolean
    onSelect?: (entry: Entry) => void
}) {
    const previewId = useId()
    const [hover, setHover] = useState<HTMLElement | null>(null)
    const [focus, setFocus] = useState<HTMLElement | null>(null)
    const anchor = hover ?? focus
    const hasPreview = showPreview && entry.literals.size > 0
    const props = {
        className: 'structure-column-entry',
        'aria-describedby': anchor && hasPreview ? previewId : undefined,
        onMouseEnter: hasPreview ? (event: React.MouseEvent<HTMLElement>) => setHover(event.currentTarget) : undefined,
        onMouseLeave: hasPreview ? () => setHover(null) : undefined,
        onFocus: hasPreview ? (event: React.FocusEvent<HTMLElement>) => {
            if (event.currentTarget.matches(':focus-visible')) setFocus(event.currentTarget)
        } : undefined,
        onBlur: hasPreview ? () => setFocus(null) : undefined,
    }
    return <li>
        {onSelect
            ? <button {...props} type="button" aria-pressed={selected} onClick={() => onSelect(entry)}>{entry.name}</button>
            : <span {...props} tabIndex={hasPreview ? 0 : undefined}>{entry.name}</span>}
        {anchor && hasPreview && <FloatingResourcePreview anchor={anchor}>
            <div className="resource-preview subject-preview" role="tooltip" id={previewId}>
                <strong>{entry.name}</strong>
                <StructureLiterals values={entry.literals} />
            </div>
        </FloatingResourcePreview>}
    </li>
}

function matchSubject(entry: Entry, search: string) {
    const words = search.toLowerCase().trim().split(/\s+/).filter(Boolean)
    const text = entry.name.toLowerCase()
    return words.every((word) => text.includes(word))
}

function EntryList({ endpoint, token, kind, query, empty, heading, search, selected, onSelect, showPreview = true }: Access & {
    kind: Kind
    query: string
    empty?: string
    heading?: string
    showPreview?: boolean
    search?: string
    selected?: string
    onSelect?: (entry: Entry) => void
}) {
    const [entries, setEntries] = useState<Entry[] | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [attempt, setAttempt] = useState(0)

    useEffect(() => {
        const controller = new AbortController()
        const { signal } = controller
        setEntries(null)
        setError(null)
        async function load() {
            try {
                const rows = parseEntries(await fetchStructureRows({ endpoint, token }, query, signal), kind)
                if (!signal.aborted) setEntries(rows)
            } catch (cause) {
                if (!signal.aborted) setError(cause instanceof Error ? cause.message : 'The structure could not be loaded.')
            }
        }
        void load()
        return () => controller.abort()
    }, [attempt, endpoint, kind, query, token])

    if (error) return <div className="notice error"><AlertCircle size={20} /><div><strong>Loading failed</strong><p>{error}</p></div>
        <button type="button" onClick={() => setAttempt((value) => value + 1)}>Try again</button>
    </div>
    if (!entries) return <div className="loading" role="status"><LoaderCircle className="spin" size={20} /> Loading …</div>
    const visible = search ? entries.filter((entry) => matchSubject(entry, search)) : entries
    if (!visible.length) return empty ? <p className="regulation-empty" role="status">{empty}</p> : null
    return <>
        {heading && <h4>{heading}</h4>}
        <ul>{visible.map((entry) => <EntryRow key={entry.iri} entry={entry} selected={entry.iri === selected} onSelect={onSelect} showPreview={showPreview} />)}</ul>
    </>
}

function ModuleAccountColumns({ programme, regulation, onSelectModule, ...access }: Access & {
    programme: string
    regulation: string
    onSelectModule: (module: Entry) => void
}) {
    const [path, setPath] = useState<Entry[]>([])
    const columns = useRef<HTMLDivElement>(null)

    useEffect(() => {
        const container = columns.current
        if (container && container.scrollWidth > container.clientWidth) container.scrollLeft = container.scrollWidth
    }, [path.length])

    return <div ref={columns} className="structure-columns module-account-columns">
        {Array.from({ length: path.length + 1 }, (_, level) => {
            const parent = path[level - 1]
            return <section key={parent?.iri ?? 'root'} className="structure-column"
                aria-label={parent ? `Contents of ${parent.name}` : 'Module accounts'}>
                <h3>{parent?.name ?? 'Module accounts'}</h3>
                {parent && <h4>Subaccounts</h4>}
                <EntryList {...access} kind="ModuleAccount" showPreview={false}
                    query={moduleAccountsQuery(regulation, programme, path.slice(0, level))}
                    empty={parent ? 'No subaccounts.' : 'No module accounts found for this examination regulation.'}
                    selected={path[level]?.iri} onSelect={(entry) => {
                        if (entry.iri !== path[level]?.iri) setPath([...path.slice(0, level), entry])
                    }} />
                <section className="structure-module-list" aria-label="Modules">
                    {parent && <h4>Modules</h4>}
                    <EntryList {...access} kind="Module" showPreview={false} query={modulesQuery(regulation, programme, parent)}
                        onSelect={onSelectModule} heading={parent ? undefined : 'Modules'} empty={parent ? 'No modules directly assigned to this account.' : undefined} />
                </section>
            </section>
        })}
    </div>
}

function groupCourses(rows: Row[]) {
    const specRows: Row[] = []
    const offerings = new Map<string, Row[]>()
    for (const row of rows) {
        const spec = bindingValue(row.spec)
        const iri = bindingValue(row.iri)
        if (!spec || !iri) continue
        if (iri === spec) {
            specRows.push(row)
        } else {
            const values = offerings.get(spec) ?? []
            values.push(row)
            offerings.set(spec, values)
        }
    }
    return parseEntries(specRows, 'CourseSpec').map((spec) => ({
        spec,
        offerings: parseEntries(offerings.get(spec.iri) ?? [], 'CourseOffering'),
    }))
}

const courseTypeHues: ReadonlyMap<string, number> = new Map([
    ['vorlesung', 213], ['übung', 151], ['seminar', 272],
    ['hauptseminar', 324], ['vorlesung mit übung', 185], ['kurs', 32],
    ['praktikum', 105], ['proseminar', 292], ['tutorium', 9],
])

function courseTypeHue(type: string) {
    const key = type.trim().toLowerCase()
    const preset = courseTypeHues.get(key)
    if (preset !== undefined) return preset
    return Array.from(key).reduce((hue, character) => (hue * 31 + character.codePointAt(0)!) % 360, 0)
}

function CourseSpecCard({ spec, offerings }: { spec: Entry; offerings: Entry[] }) {
    const [expanded, setExpanded] = useState(false)
    const panelId = useId()
    const type = [...spec.literals.values()]
        .filter((literal) => literal.predicate === `${classNamespaces.HEO}courseType`)
        .map((literal) => literal.value.trim())
        .filter(Boolean)
        .sort()[0]
    const tint = type ? { '--course-type-hue': courseTypeHue(type) } as CSSProperties : undefined

    return <article className={`module-course${type ? ' module-course-typed' : ''}`} style={tint}>
        <h4><button type="button" className="course-spec-toggle" aria-expanded={expanded} aria-controls={panelId}
            onClick={() => setExpanded(!expanded)}>
            {expanded ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}
            {spec.name}
        </button></h4>
        <StructureLiterals values={spec.literals} />
        <div id={panelId} hidden={!expanded}>
            {expanded && <>
                <h5>Course offerings</h5>
                {offerings.length ? <ul>
                    {offerings.map((offering) => <li key={offering.iri}>
                        <strong>{offering.name}</strong>
                        <StructureLiterals values={offering.literals} />
                    </li>)}
                </ul> : <p>No course offerings found.</p>}
            </>}
        </div>
    </article>
}

function ModuleDetails({ entry, endpoint, token, onBack, backLabel }: Access & { entry: Entry; onBack: () => void; backLabel: string }) {
    const [courses, setCourses] = useState<ReturnType<typeof groupCourses> | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [attempt, setAttempt] = useState(0)

    useEffect(() => {
        const controller = new AbortController()
        setError(null)
        void fetchStructureRows({ endpoint, token }, courseDetailsQuery(entry.iri), controller.signal)
            .then((rows) => { if (!controller.signal.aborted) setCourses(groupCourses(rows)) })
            .catch((cause) => {
                if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Course details could not be loaded.')
            })
        return () => controller.abort()
    }, [attempt, endpoint, entry.iri, token])

    return <section className="module-details">
        <button type="button" className="back-link" onClick={onBack}><ArrowLeft size={16} /> {backLabel}</button>
        <h2>{entry.name}</h2>
        <StructureLiterals values={entry.literals} />
        <h3>Course specifications</h3>
        {error ? <div className="notice error"><AlertCircle size={20} /><div><strong>Loading failed</strong><p>{error}</p></div>
            <button type="button" onClick={() => setAttempt((value) => value + 1)}>Try again</button>
        </div> : !courses ? <div className="loading" role="status"><LoaderCircle className="spin" size={20} /> Loading courses …</div>
            : courses.length === 0 ? <p>No course specifications found for this module.</p>
            : courses.map(({ spec, offerings }) => <CourseSpecCard key={spec.iri} spec={spec} offerings={offerings} />)}
    </section>
}

function CourseTypes({ programme, regulation, onSelectModule, endpoint, token }: Access & {
    programme: string
    regulation: string
    onSelectModule: (module: Entry) => void
}) {
    const [types, setTypes] = useState<string[] | null>(null)
    const [selected, setSelected] = useState<string | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [attempt, setAttempt] = useState(0)

    useEffect(() => {
        const controller = new AbortController()
        const { signal } = controller
        setError(null)
        void fetchStructureRows({ endpoint, token }, courseTypesQuery(regulation, programme), signal)
            .then((rows) => {
                if (signal.aborted) return
                const names = new Set(rows.map((row) => bindingValue(row.value)).filter((name): name is string => Boolean(name)))
                setTypes([...names].sort((a, b) => a.localeCompare(b)))
            }).catch((cause) => {
                if (!signal.aborted) setError(cause instanceof Error ? cause.message : 'Course types could not be loaded.')
            })
        return () => controller.abort()
    }, [attempt, endpoint, programme, regulation, token])

    return <div className="structure-columns course-type-columns">
        <section className="structure-column" aria-label="Course types">
            <h3>Course types</h3>
            {error ? <div className="notice error"><AlertCircle size={20} /><div><strong>Loading failed</strong><p>{error}</p></div>
                <button type="button" onClick={() => setAttempt((value) => value + 1)}>Try again</button>
            </div> : !types ? <div className="loading" role="status"><LoaderCircle className="spin" size={20} /> Loading …</div>
                : types.length ? <ul>
                    {types.map((type) => <li key={type}>
                        <button type="button" className="structure-column-entry" aria-pressed={selected === type}
                            onClick={() => setSelected(type)}>{type}</button>
                    </li>)}
                </ul> : <p className="regulation-empty">No course types found.</p>}
        </section>
        <section className="structure-column" aria-label="Modules">
            <h3>{selected ? `Modules · ${selected}` : 'Modules'}</h3>
            {selected
                ? <EntryList key={selected} endpoint={endpoint} token={token} kind="Module" showPreview={false}
                    query={modulesByCourseTypeQuery(regulation, programme, selected)}
                    empty="No matching modules found." onSelect={onSelectModule} />
                : <p className="regulation-empty">Select a course type.</p>}
        </section>
    </div>
}

function RegulationDetails({ programme, regulation, onBack, ...access }: Access & {
    programme: NonNullable<ExaminationSelection['programme']>
    regulation: NonNullable<ExaminationSelection['regulation']>
    onBack: () => void
}) {
    const [tab, setTab] = useState<'hierarchy' | 'course-types'>('hierarchy')
    const [module, setModule] = useState<Entry | null>(null)
    const scrollPosition = useRef(0)

    function openModule(entry: Entry) {
        scrollPosition.current = window.scrollY
        setModule(entry)
        window.scrollTo(0, 0)
    }

    return <>
        <div hidden={Boolean(module)}>
            <section className="regulation-accounts" aria-label="Course of study structure">
                <button type="button" className="back-link" onClick={onBack}>
                    <ArrowLeft size={16} /> Back to the table
                </button>
                <h2>{programme.name}</h2>
                <p className="intro">Examination regulation {regulation.name}</p>
                <div className="diagram-tabs structures-tabs" role="group" aria-label="Course of study views">
                    <button type="button" className={tab === 'hierarchy' ? 'active' : ''} aria-pressed={tab === 'hierarchy'}
                        onClick={() => setTab('hierarchy')}>Hierarchy</button>
                    <button type="button" className={tab === 'course-types' ? 'active' : ''} aria-pressed={tab === 'course-types'}
                        onClick={() => setTab('course-types')}>Course types</button>
                </div>
                <div hidden={tab !== 'hierarchy'}>
                    <ModuleAccountColumns {...access} programme={programme.iri} regulation={regulation.iri} onSelectModule={openModule} />
                </div>
                {tab === 'course-types' && <CourseTypes {...access} programme={programme.iri}
                    regulation={regulation.iri} onSelectModule={openModule} />}
            </section>
        </div>
        {module && <ModuleDetails {...access} entry={module} backLabel={tab === 'hierarchy' ? 'Back to module accounts' : 'Back to course types'} onBack={() => {
            setModule(null)
            window.requestAnimationFrame(() => window.scrollTo(0, scrollPosition.current))
        }} />}
    </>
}

export default function ExaminationStructures({ selection, onSelect, ...access }: Access & {
    selection: ExaminationSelection
    onSelect: (selection: ExaminationSelection) => void
}) {
    const [search, setSearch] = useState('')
    const { subject, programme, regulation } = selection

    return <>
        <div hidden={Boolean(regulation)}>
            <div className="structure-columns">
                <section className="structure-column" aria-label="Subjects">
                    <h2>Subjects</h2>
                    <label className="diagram-search regulation-search">
                        <span>Search subjects</span>
                        <input type="search" value={search} placeholder="Subject name" onChange={(event) => setSearch(event.currentTarget.value)} />
                    </label>
                    <EntryList {...access} kind="Subject" query={entryQuery('Subject')} empty="No subjects found."
                        search={search} selected={subject} onSelect={(entry) => {
                            if (entry.iri === subject) return
                            onSelect({ subject: entry.iri })
                        }} />
                </section>
                <section className="structure-column" aria-label="Courses of study">
                    <h2>Courses of study</h2>
                    {subject
                        ? <EntryList key={subject} {...access} kind="CourseOfStudy"
                            query={entryQuery('CourseOfStudy', `?iri heo:teachesSubject ${sparqlIri(subject)} .`)}
                            empty="No courses of study found." selected={programme?.iri} onSelect={(entry) => onSelect({
                                subject, programme: { iri: entry.iri, name: entry.name },
                            })} />
                        : <p className="regulation-empty">Select a subject.</p>}
                </section>
                <section className="structure-column" aria-label="Examination regulations">
                    <h2>Examination regulations</h2>
                    {programme
                        ? <EntryList key={programme.iri} {...access} kind="ExamRegulation"
                            query={entryQuery('ExamRegulation', `?iri heo:definesProgram ${sparqlIri(programme.iri)} .`)}
                            empty="No examination regulations found." onSelect={(entry) => {
                                onSelect({ subject, programme, regulation: { iri: entry.iri, name: entry.name } })
                                window.scrollTo(0, 0)
                            }} />
                        : <p className="regulation-empty">Select a course of study.</p>}
                </section>
            </div>
        </div>
        {programme && regulation && <RegulationDetails key={`${programme.iri}|${regulation.iri}`} {...access}
            programme={programme} regulation={regulation} onBack={() => onSelect({ subject, programme })} />}
    </>
}
