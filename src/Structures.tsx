import { useEffect, useState } from 'react'
import StructureTree from './StructureTree'
import ExaminationStructures from './ExaminationStructures'
import { readStructuresLocation, writeStructuresLocation, type StructuresLocation } from './structureLocation'
import { classNamespaces } from './classNamespaces'

const institutionsQuery = `
PREFIX heo: <${classNamespaces.HEO}>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
SELECT DISTINCT ?iri ?name ?parent ?predicate ?value WHERE {
    ?iri a/rdfs:subClassOf* heo:Institution .
    FILTER(isIRI(?iri))
    OPTIONAL { ?iri heo:institutionName ?name . }
    OPTIONAL { ?iri heo:partOfInstitution ?parent . }
    OPTIONAL {
        ?iri ?predicate ?value .
        FILTER(isLiteral(?value))
    }
}`

export default function Structures({ endpoint, token }: { endpoint: string; token: string }) {
    const [location, setLocation] = useState(() => readStructuresLocation(new URLSearchParams(window.location.search)))
    const { tab, selection } = location

    useEffect(() => {
        function restore() {
            setLocation(readStructuresLocation(new URLSearchParams(window.location.search)))
        }
        window.addEventListener('popstate', restore)
        return () => window.removeEventListener('popstate', restore)
    }, [])

    function navigate(next: StructuresLocation) {
        const url = new URL(window.location.href)
        writeStructuresLocation(url, next)
        if (url.href !== window.location.href) window.history.pushState({}, '', url)
        setLocation(next)
    }

    return <section className="property-page">
        <h1>Structures</h1>
        <div className="diagram-tabs structures-tabs" role="group" aria-label="Structures views">
            <button type="button" className={tab === 'institutions' ? 'active' : ''} aria-pressed={tab === 'institutions'} onClick={() => navigate({ tab: 'institutions', selection })}>Institutions</button>
            <button type="button" className={tab === 'regulations' ? 'active' : ''} aria-pressed={tab === 'regulations'} onClick={() => navigate({ tab: 'regulations', selection })}>Examination regulations</button>
        </div>
        {tab === 'institutions' ? <StructureTree endpoint={endpoint} token={token} query={institutionsQuery} label="Institution hierarchy" empty="No institutions found." /> : <ExaminationStructures endpoint={endpoint} token={token} selection={selection} onSelect={(next) => navigate({ tab, selection: next })} />}
    </section>
}
