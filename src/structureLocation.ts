type Reference = { iri: string; name: string }

export type ExaminationSelection = {
    subject?: string
    programme?: Reference
    regulation?: Reference
}

export type StructuresLocation = {
    tab: 'institutions' | 'regulations'
    selection: ExaminationSelection
}

export function readStructuresLocation(params: URLSearchParams): StructuresLocation {
    const subject = params.get('subject') || undefined
    const programmeIri = subject && params.get('programme')
    const regulationIri = programmeIri && params.get('regulation')
    return {
        tab: params.get('tab') === 'regulations' ? 'regulations' : 'institutions',
        selection: {
            subject,
            programme: programmeIri ? { iri: programmeIri, name: params.get('programmeTitle') || programmeIri } : undefined,
            regulation: regulationIri ? { iri: regulationIri, name: params.get('regulationCode') || regulationIri } : undefined,
        },
    }
}

export function writeStructuresLocation(url: URL, { tab, selection }: StructuresLocation) {
    const values = {
        tab: tab === 'regulations' ? tab : undefined,
        subject: selection.subject,
        programme: selection.programme?.iri,
        programmeTitle: selection.programme?.name,
        regulation: selection.regulation?.iri,
        regulationCode: selection.regulation?.name,
    }
    for (const [key, value] of Object.entries(values)) {
        if (value) url.searchParams.set(key, value)
        else url.searchParams.delete(key)
    }
}
