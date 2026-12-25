import JSZip from 'jszip'

export interface WordInspection {
    status: 'candidate' | 'import-only' | 'invalid'
    reasons: string[]
    paragraphs: number
    illustrations: number
}

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'

const blockedElements: Record<string, string> = {
    tbl: 'Tables',
    hyperlink: 'Hyperlinks',
    sdt: 'Content controls',
    ins: 'Tracked insertions',
    del: 'Tracked deletions',
    moveFrom: 'Tracked moves',
    moveTo: 'Tracked moves',
    commentRangeStart: 'Comments',
    commentReference: 'Comments',
    footnoteReference: 'Footnotes',
    endnoteReference: 'Endnotes',
    fldSimple: 'Word fields',
    fldChar: 'Word fields',
    instrText: 'Field instructions',
    object: 'Embedded objects',
    pict: 'Legacy illustrations',
    numPr: 'Numbered or bulleted lists',
    txbxContent: 'Text boxes',
    altChunk: 'External document content',
    bookmarkStart: 'Bookmarks',
    headerReference: 'Headers',
    footerReference: 'Footers',
    pPrChange: 'Tracked paragraph formatting',
    rPrChange: 'Tracked text formatting',
    sectPrChange: 'Tracked section formatting'
}

export async function inspectWord(
    bytes: Uint8Array
): Promise<WordInspection> {
    const reasons = new Set<string>()

    let paragraphs = 0
    let illustrations = 0

    try {
        if (!bytes.byteLength) {
            throw new Error('Empty document')
        }

        if (bytes.byteLength > 50 * 1024 * 1024) {
            return {
                status: 'import-only',
                reasons: ['Document exceeds inspection size limit'],
                paragraphs,
                illustrations
            }
        }

        const zip = await JSZip.loadAsync(bytes)

        for (const part of [
            '[Content_Types].xml',
            '_rels/.rels',
            'word/document.xml'
        ]) {
            if (!zip.file(part)) {
                throw new Error(`Missing package part: ${part}`)
            }
        }

        for (const name of Object.keys(zip.files)) {
            if (zip.files[name].dir) continue

            if (/^word\/(?:header|footer|comments)/i.test(name)) {
                reasons.add(`Additional Word content: ${name}`)
            }

            if (/^word\/(?:footnotes|endnotes)\.xml$/i.test(name)) {
                const noteXml = await zip.file(name)!.async('string')
                const notes = new DOMParser().parseFromString(
                    noteXml, 'application/xml'
                )

                if (notes.querySelector('parsererror')) {
                    throw new Error(`Invalid note package: ${name}`)
                }

                const kind = /footnotes/i.test(name)
                    ? 'footnote'
                    : 'endnote'

                for (const note of Array.from(
                    notes.getElementsByTagNameNS(W, kind)
                )) {
                    const type = note.getAttributeNS(W, 'type')

                    if (
                        type !== 'separator' &&
                        type !== 'continuationSeparator'
                    ) {
                        reasons.add(`Additional Word content: ${name}`)
                    }

                    if (note.textContent?.trim()) {
                        reasons.add(`Note text present: ${name}`)
                    }
                }
            }

            if (/^(?:customXml|word\/embeddings|word\/charts|word\/activeX|_xmlsignatures)\//i.test(name)) {
                reasons.add(`Unsupported package part: ${name}`)
            }

            if (/vbaProject/i.test(name)) {
                reasons.add('Macro content')
            }

            if (name.endsWith('.rels')) {
                const xml = await zip.file(name)!.async('string')
                const rels = new DOMParser().parseFromString(
                    xml, 'application/xml'
                )

                if (rels.querySelector('parsererror')) {
                    throw new Error(`Invalid relationships: ${name}`)
                }

                for (const rel of Array.from(
                    rels.getElementsByTagNameNS('*', 'Relationship')
                )) {
                    if (rel.getAttribute('TargetMode') === 'External') {
                        reasons.add('External relationships')
                    }
                }
            }
        }

        const xml = await zip.file(
            'word/document.xml'
        )!.async('string')

        const document = new DOMParser().parseFromString(
            xml, 'application/xml'
        )

        if (document.querySelector('parsererror')) {
            throw new Error('Invalid document XML')
        }

        const body = document.getElementsByTagNameNS(W, 'body')[0]

        if (!body) {
            throw new Error('Missing Word document body')
        }

        paragraphs = body.getElementsByTagNameNS(W, 'p').length
        illustrations = body.getElementsByTagNameNS(W, 'drawing').length

        for (const [element, description] of Object.entries(
            blockedElements
        )) {
            if (body.getElementsByTagNameNS(W, element).length) {
                reasons.add(description)
            }
        }

        if (body.getElementsByTagNameNS(W, 'sectPr').length > 1) {
            reasons.add('Multiple document sections')
        }

        const supportedRunProperties = new Set([
            'b', 'i', 'u', 'strike'
        ])

        for (const properties of Array.from(
            body.getElementsByTagNameNS(W, 'rPr')
        )) {
            for (const property of Array.from(properties.children)) {
                if (
                    property.namespaceURI === W &&
                    ['bCs', 'iCs'].includes(property.localName)
                ) {
                    const ordinary = property.localName === 'bCs'
                        ? 'b'
                        : 'i'

                    const counterpart = Array.from(
                        properties.children
                    ).find(element =>
                        element.namespaceURI === W &&
                        element.localName === ordinary
                    )

                    const enabled = (element: Element) =>
                        !['0', 'false', 'off'].includes(
                            element.getAttributeNS(W, 'val') || '1'
                        )

                    if (
                        !counterpart ||
                        enabled(counterpart) !== enabled(property)
                    ) {
                        reasons.add(
                            `Independent complex-script formatting: ${property.localName}`
                        )
                    }

                    continue
                }

                if (
                    property.namespaceURI !== W ||
                    !supportedRunProperties.has(property.localName)
                ) {
                    reasons.add(
                        `Unsupported text formatting: ${property.localName}`
                    )
                }
            }
        }

        for (const properties of Array.from(
            body.getElementsByTagNameNS(W, 'pPr')
        )) {
            for (const property of Array.from(properties.children)) {
                if (
                    property.namespaceURI !== W ||
                    property.localName !== 'pStyle'
                ) {
                    reasons.add(
                        `Unsupported paragraph formatting: ${property.localName}`
                    )
                    continue
                }

                const style = property.getAttributeNS(W, 'val') || ''

                if (!/^(Normal|Heading[1-6])$/.test(style)) {
                    reasons.add(`Unsupported paragraph style: ${style}`)
                }
            }
        }

        if (zip.file('word/settings.xml')) {
            const settings = new DOMParser().parseFromString(
                await zip.file('word/settings.xml')!.async('string'),
                'application/xml'
            )

            if (settings.querySelector('parsererror')) {
                throw new Error('Invalid Word settings')
            }

            if (settings.getElementsByTagNameNS(W, 'documentProtection').length) {
                reasons.add('Document protection')
            }
        }

        return {
            status: reasons.size ? 'import-only' : 'candidate',
            reasons: Array.from(reasons),
            paragraphs,
            illustrations
        }

    } catch (error) {
        return {
            status: 'invalid',
            reasons: [String(error)],
            paragraphs,
            illustrations
        }
    }
}