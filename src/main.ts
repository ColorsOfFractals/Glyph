import { appendWord, appendedNodes } from './wordAppend'
import { invoke } from '@tauri-apps/api/core'
import { patchWord } from './wordPatch'

import Image from '@tiptap/extension-image'
import { EditorState } from '@tiptap/pm/state'
import {
    chooseScroll,
    chooseSavePath,
    readGlyph,
    writeGlyph,
    importWord,
    scrollName
} from './documents'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { Editor } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import './styles.css'

const app = document.querySelector<HTMLDivElement>('#app')!

app.innerHTML = `
    <div class="glyph-shell">

        <header class="crown" id="glyph-crown">

    <div class="crown-engraving"></div>

    <button class="crown-rosette left file-seal"
        id="file-seal"
        title="File menu"
        aria-label="File menu"
        aria-expanded="false"
        aria-controls="file-menu">
        ${createRosette()}
    </button>

    <div class="crown-line left"></div>

    <div class="crown-center">
        <div class="brand">
            <span class="brand-symbol">&#10023;</span>
            GLYPH
            <span class="brand-symbol">&#10023;</span>
        </div>
        <div class="crown-subtitle">
            The Enchanted Scriptorium
        </div>
    </div>

    <div class="crown-line right"></div>

    <div class="crown-rosette right">
        ${createRosette()}
    </div>

    <div class="window-controls">
        <button id="win-min" title="Minimize" aria-label="Minimize">
            <svg viewBox="0 0 20 20">
                <path d="M5 13 H15"/>
            </svg>
        </button>

        <button id="win-max" title="Maximize or restore" aria-label="Maximize or restore">
            <svg viewBox="0 0 20 20">
                <rect x="5" y="5" width="10" height="10"/>
            </svg>
        </button>

        <button id="win-close" title="Close" aria-label="Close">
            <svg viewBox="0 0 20 20">
                <path d="M5 5 L15 15 M15 5 L5 15"/>
            </svg>
        </button>
    </div>

</header>

        <div id="file-menu" class="file-menu" hidden>
            <div class="file-menu-heading">
                <span>&#10023;</span>
                The Scriptorium
                <span>&#10023;</span>
            </div>

            <button data-file="new">
                <span class="file-icon">+</span>
                <span>New Scroll</span>
                <kbd>Ctrl+N</kbd>
            </button>

            <button data-file="open">
                <span class="file-icon">&#9671;</span>
                <span>Open Scroll</span>
                <kbd>Ctrl+O</kbd>
            </button>

            <div class="file-divider"></div>

            <button data-file="save">
                <span class="file-icon">&#9635;</span>
                <span>Save Scroll</span>
                <kbd>Ctrl+S</kbd>
            </button>

            <button data-file="save-as">
                <span class="file-icon">&#9636;</span>
                <span>Save As</span>
            </button>

            <div class="file-divider"></div>

            <button data-file="recent" disabled>
                <span class="file-icon">&#9687;</span>
                <span>Recent Scrolls</span>
                <kbd>&#8250;</kbd>
            </button>

            <button data-file="export" disabled>
                <span class="file-icon">&#8599;</span>
                <span>Export</span>
            </button>

            <div class="file-divider"></div>

            <button data-file="exit">
                <span class="file-icon">&times;</span>
                <span>Exit Glyph</span>
            </button>
        </div>


        <nav class="menu-bar">
            <span class="menu-label">The Scriptorium</span>
            <span class="menu-divider"></span>
            <span class="document-name">The First Scroll</span>
        </nav>

        <div class="toolbar" role="toolbar" aria-label="Formatting">
            <button data-cmd="undo" title="Undo">↶</button>
            <button data-cmd="redo" title="Redo">↷</button>

            <div class="separator"></div>

            <button data-cmd="paragraph" title="Paragraph">¶</button>
            <button data-cmd="h1" title="Heading 1">H1</button>
            <button data-cmd="h2" title="Heading 2">H2</button>

            <div class="separator"></div>

            <button data-cmd="bold" title="Bold"><b>B</b></button>
            <button data-cmd="italic" title="Italic"><i>I</i></button>
            <button data-cmd="underline" title="Underline"><u>U</u></button>
            <button data-cmd="strike" title="Strikethrough"><s>S</s></button>

            <div class="separator"></div>

            <button data-cmd="bulletList" title="Bullet list">• List</button>
            <button data-cmd="orderedList" title="Numbered list">1. List</button>
            <button data-cmd="blockquote" title="Quotation">❝</button>
            <button data-cmd="horizontalRule" title="Divider">―</button>
        </div>

        <main class="workspace">
            <canvas id="arcane-field" aria-hidden="true"></canvas>

            <aside class="side-panel">
                <div class="panel-heading">Archive</div>
                <div class="archive-item selected">◇ The First Scroll</div>
                <div class="side-ornament">✧</div>
            </aside>

            <section class="scroll-area">
                <div class="scroll">
                    <div class="scroll-roll top">${createSpindle("top")}</div>

                    <div class="parchment">
                        <div class="paper-border"></div>
                        <div class="corner tl">❦</div>
                        <div class="corner tr">❦</div>
                        <div class="corner bl">❦</div>
                        <div class="corner br">❦</div>

                        <div id="editor"></div>
                    </div>

                    <div class="scroll-roll bottom">${createSpindle("bottom")}</div>
                </div>
            </section>

            <aside class="side-panel properties">
                <div class="panel-heading">Inscription</div>

                <div class="property">
                    <span>Words</span>
                    <strong id="side-words">0</strong>
                </div>

                <div class="property">
                    <span>Characters</span>
                    <strong id="side-chars">0</strong>
                </div>

                <div class="side-ornament">✧</div>
            </aside>
        </main>

        <footer class="status-bar">
            <span>◇ The First Scroll</span>
            <span id="word-count">0 words</span>
            <span>GLYPH &middot; 0.1.1</span>
        </footer>
    </div>
`

const editor = new Editor({
    element: document.querySelector('#editor')!,
    extensions: [
        StarterKit,
        Image.configure({
            inline: false,
            allowBase64: true,
            resize: {
                enabled: true,
                directions: [
                    'top-left',
                    'top-right',
                    'bottom-left',
                    'bottom-right'
                ],
                minWidth: 80,
                minHeight: 40,
                alwaysPreserveAspectRatio: true
            }
        })
    ],
    content: `
        <h1>The First Scroll</h1>
        <hr>
        <p>Every great story begins with a single glyph.</p>
        <p>Let your imagination take shape...</p>
        <p></p>
    `,
    onUpdate: () => refresh(),
    onSelectionUpdate: () => refresh(),
})

const commands: Record<string, () => unknown> = {
    undo: () => editor.chain().focus().undo().run(),
    redo: () => editor.chain().focus().redo().run(),
    paragraph: () => editor.chain().focus().setParagraph().run(),
    h1: () => editor.chain().focus().toggleHeading({ level: 1 }).run(),
    h2: () => editor.chain().focus().toggleHeading({ level: 2 }).run(),
    bold: () => editor.chain().focus().toggleBold().run(),
    italic: () => editor.chain().focus().toggleItalic().run(),
    underline: () => editor.chain().focus().toggleUnderline().run(),
    strike: () => editor.chain().focus().toggleStrike().run(),
    bulletList: () => editor.chain().focus().toggleBulletList().run(),
    orderedList: () => editor.chain().focus().toggleOrderedList().run(),
    blockquote: () => editor.chain().focus().toggleBlockquote().run(),
    horizontalRule: () => editor.chain().focus().setHorizontalRule().run(),
}

const buttons = document.querySelectorAll<HTMLButtonElement>('[data-cmd]')

buttons.forEach(button => {
    button.addEventListener('mousedown', event => event.preventDefault())
    button.addEventListener('click', () => {
        commands[button.dataset.cmd!]?.()
        refresh()
    })
})

function refresh() {
    const text = editor.getText({ blockSeparator: '\n' })
    const words = text.trim() ? text.trim().split(/\s+/).length : 0

    document.querySelector('#word-count')!.textContent = `${words} words`
    document.querySelector('#side-words')!.textContent = String(words)
    document.querySelector('#side-chars')!.textContent = String(text.length)

    buttons.forEach(button => {
        const cmd = button.dataset.cmd!
        const active = cmd === 'h1'
            ? editor.isActive('heading', { level: 1 })
            : cmd === 'h2'
            ? editor.isActive('heading', { level: 2 })
            : editor.isActive(cmd)

        button.classList.toggle('active', active)
    })
}

refresh()

// Procedural recursive ornamentation
const canvas = document.querySelector<HTMLCanvasElement>('#arcane-field')!
const ctx = canvas.getContext('2d')!

function drawSigil(x: number, y: number, radius: number, depth: number) {
    if (depth <= 0 || radius < 4) return

    ctx.beginPath()
    ctx.arc(x, y, radius, 0, Math.PI * 2)
    ctx.stroke()

    for (let i = 0; i < 6; i++) {
        const angle = i * Math.PI / 3

        drawSigil(
            x + Math.cos(angle) * radius * 0.62,
            y + Math.sin(angle) * radius * 0.62,
            radius * 0.36,
            depth - 1
        )
    }
}

function drawField() {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    const dpr = window.devicePixelRatio || 1

    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, w, h)

    ctx.lineWidth = 0.8
    ctx.strokeStyle = 'rgba(255, 130, 43, 0.25)'
    ctx.shadowColor = '#ff6529'
    ctx.shadowBlur = 8

    drawSigil(0, 0, 240, 4)
    drawSigil(w, 0, 240, 4)
    drawSigil(0, h, 240, 4)
    drawSigil(w, h, 240, 4)

    ctx.strokeStyle = 'rgba(196, 66, 255, 0.16)'
    ctx.shadowColor = '#b63cff'

    drawSigil(w / 2, h / 2, Math.min(w, h) * 0.75, 4)
}

new ResizeObserver(drawField).observe(canvas)
drawField()

// Crown ornament generator
function createRosette(): string {
    let petals = ''

    for (let i = 0; i < 12; i++) {
        petals += `
            <ellipse
                cx="50" cy="50"
                rx="38" ry="13"
                transform="rotate(${i * 30} 50 50)"
                fill="none"
                stroke="currentColor"
                stroke-width="0.65"
            />
        `
    }

    return `
        <svg viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="46"
                fill="none" stroke="currentColor"
                stroke-width="0.8"/>
            <circle cx="50" cy="50" r="42"
                fill="none" stroke="currentColor"
                stroke-width="0.5"/>
            ${petals}
            <circle cx="50" cy="50" r="10"
                fill="#53162e" stroke="#ffd48a"/>
            <path d="M50 40 L57 50 L50 60 L43 50 Z"
                fill="#ffbd61" stroke="#fff0b5"/>
        </svg>
    `
}

// Native window controls
const glyphWindow = getCurrentWindow()

function windowAction(action: Promise<unknown>) {
    action.catch(error => {
        console.error('Glyph window operation failed:', error)
    })
}

document.querySelector('#win-min')!
    .addEventListener('click', () => {
        windowAction(glyphWindow.minimize())
    })

document.querySelector('#win-max')!
    .addEventListener('click', () => {
        windowAction(glyphWindow.toggleMaximize())
    })

document.querySelector('#win-close')!
    .addEventListener('click', () => {
        void runFileAction('exit')
    })

document.querySelector('#glyph-crown')!
    .addEventListener('mousedown', event => {
        const mouse = event as MouseEvent
        const target = mouse.target as Element

        if (mouse.button !== 0) return
        if (target.closest('.window-controls, .file-seal')) return

        if (mouse.detail === 2) {
            windowAction(glyphWindow.toggleMaximize())
        } else {
            windowAction(glyphWindow.startDragging())
        }
    })

// Scriptorium file menu
const fileSeal = document.querySelector<HTMLButtonElement>('#file-seal')!
const fileMenu = document.querySelector<HTMLDivElement>('#file-menu')!

function setFileMenu(open: boolean) {
    fileMenu.hidden = !open
    fileSeal.classList.toggle('seal-active', open)
    fileSeal.setAttribute('aria-expanded', String(open))

    if (open) {
        const bounds = fileSeal.getBoundingClientRect()

        fileMenu.style.top = `${bounds.bottom + 8}px`
        fileMenu.style.left = `${bounds.left}px`

        fileMenu.querySelector<HTMLButtonElement>(
            'button:not(:disabled)'
        )?.focus()
    }
}

fileSeal.addEventListener('click', event => {
    event.stopPropagation()
    setFileMenu(Boolean(fileMenu.hidden))
})

document.addEventListener('mousedown', event => {
    const target = event.target as Element

    if (!target.closest('#file-menu, #file-seal')) {
        setFileMenu(false)
    }
})

// Scriptorium document state
let activeWordBytes: Uint8Array | null = null
let activeScrollPath: string | null = null
let activeScrollTitle = 'The First Scroll'
let scrollCreatedAt = new Date().toISOString()
let savedSnapshot = JSON.stringify(editor.getJSON())
let requiresSave = false
let fileBusy = false

function isScrollDirty(): boolean {
    return requiresSave ||
        JSON.stringify(editor.getJSON()) !== savedSnapshot
}

function refreshScrollIdentity() {
    const dirty = isScrollDirty()
    const label = activeScrollTitle + (dirty ? ' *' : '')

    document.querySelector('.document-name')!.textContent = label

    document.querySelector('.archive-item.selected')!.textContent =
        '\u25C7 ' + label

    document.querySelector('.status-bar span')!.textContent =
        '\u25C7 ' + label

    document.title = label + ' - Glyph'
}

function canDiscardScroll(): boolean {
    return !isScrollDirty() || window.confirm(
        'This scroll contains unsaved changes. Discard them?'
    )
}

function resetScrollHistory() {
    // Reconfigure the editor state to clear cross-document undo history.
    const state = editor.state

    editor.view.updateState(
        EditorState.create({
            schema: state.schema,
            doc: state.doc,
            plugins: state.plugins
        })
    )
}

function newScroll() {
    if (!canDiscardScroll()) return

    editor.commands.clearContent(false)
    resetScrollHistory()

    activeWordBytes = null
    activeScrollPath = null
    activeScrollTitle = 'Untitled Scroll'
    scrollCreatedAt = new Date().toISOString()
    requiresSave = false
    savedSnapshot = JSON.stringify(editor.getJSON())

    refresh()
    refreshScrollIdentity()
    editor.commands.focus('start')
}

async function openScroll() {
    if (!canDiscardScroll()) return

    const path = await chooseScroll()

    if (typeof path !== 'string') return

    if (/\.glyph$/i.test(path)) {
        const scroll = await readGlyph(path)

        editor.commands.setContent(scroll.content, {
            emitUpdate: false,
            errorOnInvalidContent: true
        })

        activeWordBytes = null
        activeScrollPath = path
        activeScrollTitle = scroll.title
        scrollCreatedAt = scroll.createdAt
        requiresSave = false

    } else if (/\.docx$/i.test(path)) {
        const scroll = await importWord(path)

        editor.commands.setContent(scroll.html, {
            emitUpdate: false
        })

        activeWordBytes = scroll.bytes
        activeScrollPath = path
        activeScrollTitle = scroll.title
        scrollCreatedAt = new Date().toISOString()
        requiresSave = false

        if (scroll.messages.length) {
            console.warn('Word import messages:', scroll.messages)
        }

    } else {
        throw new Error('Unsupported scroll format.')
    }

    resetScrollHistory()
    savedSnapshot = JSON.stringify(editor.getJSON())

    refresh()
    refreshScrollIdentity()
    editor.commands.focus('start')
}

async function saveScroll(saveAs = false) {
    if (!saveAs && activeWordBytes && activeScrollPath) {
        if (!isScrollDirty()) return

        const content = editor.getJSON()
        const baseline = JSON.parse(savedSnapshot)
        const additions = appendedNodes(baseline, content)

        const replacement = additions
            ? await appendWord(activeWordBytes, additions)
            : await patchWord(activeWordBytes, baseline, content)

        const backup = await invoke<string>('replace_word', {
            path: activeScrollPath,
            expected: Array.from(activeWordBytes),
            replacement: Array.from(replacement)
        })

        activeWordBytes = replacement
        savedSnapshot = JSON.stringify(content)
        requiresSave = false

        console.info('Word recovery copy:', backup)
        refreshScrollIdentity()
        return
    }

    let path = activeScrollPath

    if (!path || saveAs) {
        path = await chooseSavePath(activeScrollTitle)
    }

    if (!path) return

    if (!/\.glyph$/i.test(path)) {
        throw new Error('Please save using the .glyph extension.')
    }

    const title = scrollName(path)
    const content = editor.getJSON()
    const snapshot = JSON.stringify(content)

    const saved = await writeGlyph(
        path,
        title,
        content,
        scrollCreatedAt
    )

    activeWordBytes = null
    activeScrollPath = path
    activeScrollTitle = saved.title
    scrollCreatedAt = saved.createdAt
    savedSnapshot = snapshot
    requiresSave = false

    refreshScrollIdentity()
}

async function runFileAction(action: string) {
    if (fileBusy) return

    fileBusy = true
    editor.setEditable(false)

    try {
        switch (action) {
            case 'new':
                newScroll()
                break

            case 'open':
                await openScroll()
                break

            case 'save':
                await saveScroll()
                break

            case 'save-as':
                await saveScroll(true)
                break

            case 'exit':
                if (canDiscardScroll()) {
                    await glyphWindow.destroy()
                }
                break
        }
    } catch (error) {
        console.error('Scriptorium operation failed:', error)

        window.alert(
            'Scroll operation failed:\n' + String(error)
        )
    } finally {
        editor.setEditable(true)
        fileBusy = false
        refreshScrollIdentity()
    }
}

editor.on('update', refreshScrollIdentity)

fileMenu.querySelectorAll<HTMLButtonElement>('[data-file]')
    .forEach(button => {
        button.addEventListener('click', () => {
            setFileMenu(false)
            void runFileAction(button.dataset.file || '')
        })
    })

document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !fileMenu.hidden) {
        event.preventDefault()
        setFileMenu(false)
        fileSeal.focus()
        return
    }

    if (!event.ctrlKey || event.altKey) return

    const key = event.key.toLowerCase()

    const action =
        key === 'n' ? 'new' :
        key === 'o' ? 'open' :
        key === 's' ? (event.shiftKey ? 'save-as' : 'save') :
        null

    if (action) {
        event.preventDefault()
        setFileMenu(false)
        void runFileAction(action)
    }
}, true)

void glyphWindow.onCloseRequested(event => {
    event.preventDefault()
    void runFileAction('exit')
}).catch(error => {
    console.error('Close protection registration failed:', error)
})

refreshScrollIdentity()

// Arcane spindle geometry
function createSpindle(position: string): string {
    return `
        <div class="spindle-shaft">
            <div class="spindle-lacquer"></div>
            <div class="spindle-engraving"></div>
            <div class="spindle-rail upper"></div>
            <div class="spindle-rail lower"></div>
        </div>

        <div class="spindle-collar left"></div>
        <div class="spindle-collar right"></div>

        ${['left', 'center', 'right'].map(part => `
            <div class="spindle-fitting ${part}">
                <div class="fitting-inset">
                    <svg viewBox="0 0 40 40"
                         aria-hidden="true">
                        <defs>
                            <radialGradient
                                id="gem-${position}-${part}">
                                <stop offset="0%"
                                      stop-color="#fff4bd"/>
                                <stop offset="30%"
                                      stop-color="#ffb93f"/>
                                <stop offset="65%"
                                      stop-color="#e35a28"/>
                                <stop offset="100%"
                                      stop-color="#751a38"/>
                            </radialGradient>
                        </defs>

                        <circle cx="20" cy="20" r="17"
                            fill="#401226"
                            stroke="#d9a158"/>

                        <circle cx="20" cy="20" r="14"
                            fill="none"
                            stroke="#ad6d39"
                            stroke-width="0.7"/>

                        <path d="M20 6 L31 20 L20 34 L9 20 Z"
                            fill="url(#gem-${position}-${part})"
                            stroke="#ffe2a0"/>

                        <path d="M20 6 L24 20 L20 34 L16 20 Z"
                            fill="#ffcf7544"
                            stroke="#ffe2a077"
                            stroke-width="0.5"/>

                        <path d="M9 20 H31 M20 6 V34"
                            stroke="#ffe2a088"
                            stroke-width="0.6"/>

                        <path d="M20 9 L23 18 L17 18 Z"
                            fill="#fff2b5aa"/>
                    </svg>
                </div>
            </div>
        `).join('')}
    `
}

// Glyph clipboard illustrations
document.querySelector('#editor')!.addEventListener(
    'paste',
    (event: Event) => {
        const paste = event as ClipboardEvent

        if (!editor.isEditable || !paste.clipboardData) return

        const image = Array.from(paste.clipboardData.files)
            .find(file =>
                /^image\/(png|jpeg|gif|webp)$/i.test(file.type)
            )

        if (!image) return

        paste.preventDefault()
        paste.stopImmediatePropagation()

        if (image.size > 20 * 1024 * 1024) {
            window.alert('Illustration exceeds the 20 MB limit.')
            return
        }

        const originalDoc = editor.state.doc
        const reader = new FileReader()

        reader.onload = () => {
            if (
                typeof reader.result !== 'string' ||
                !editor.isEditable ||
                editor.state.doc !== originalDoc
            ) {
                return
            }

            editor.chain()
                .focus()
                .setImage({
                    src: reader.result,
                    alt: image.name || 'Illustration'
                })
                .run()
        }

        reader.onerror = () => {
            window.alert('Unable to read clipboard illustration.')
        }

        reader.readAsDataURL(image)
    },
    true
)

// Glyph sapphire drag lock
let sapphireHandle: HTMLElement | null = null

function releaseSapphireDrag() {
    sapphireHandle?.classList.remove('sapphire-active')
    sapphireHandle = null

    document.body.classList.remove('sapphire-dragging')
    document.body.style.removeProperty('--sapphire-drag-cursor')
}

document.addEventListener('pointerdown', event => {
    if (event.button !== 0) return

    const target = event.target

    if (!(target instanceof Element)) return

    const handle = target.closest<HTMLElement>(
        '#editor [data-resize-handle]'
    )

    if (!handle) return

    releaseSapphireDrag()

    sapphireHandle = handle

    const cursor = getComputedStyle(handle).cursor

    document.body.style.setProperty(
        '--sapphire-drag-cursor',
        cursor
    )

    handle.classList.add('sapphire-active')
    document.body.classList.add('sapphire-dragging')
}, true)

window.addEventListener('pointerup', releaseSapphireDrag, true)
window.addEventListener('mouseup', releaseSapphireDrag, true)
window.addEventListener('pointercancel', releaseSapphireDrag, true)
window.addEventListener('blur', releaseSapphireDrag)

window.addEventListener('pointermove', event => {
    if (sapphireHandle && !(event.buttons & 1)) {
        releaseSapphireDrag()
    }
}, true)
