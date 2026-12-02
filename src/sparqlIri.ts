export function sparqlIri(iri: string): string {
    // Preserve existing percent escapes and IRI delimiters while encoding characters forbidden in SPARQL IRI references.
    const encoded = iri.replace(/[\x00-\x20\x7f<>"{}|^`\\]/g, (character) => encodeURIComponent(character))
    return `<${encoded}>`
}
