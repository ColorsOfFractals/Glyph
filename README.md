<p align="center">
  <img src="assets/Glyph_Icon.png" width="128" alt="Glyph">
</p>

<h1 align="center">Glyph</h1>

<p align="center">
  <em>Every great story begins with a single glyph.</em>
</p>

## The Scriptorium

Glyph is a fantasy-inspired desktop word processor
that transforms everyday writing into an illuminated
scriptorium.

Featuring ornate scrollwork, engraved brass fittings,
parchment, gemstones and procedural geometric ornamentation,
Glyph brings a little magic to document creation.

## Features

- Rich text editing
- Native .glyph document format
- Microsoft Word (.docx) import
- Embedded illustrations
- Interactive image resizing
- Clipboard image insertion
- Native file dialogs
- Word counting
- Undo and redo
- Unsaved document protection
- Custom medieval-inspired interface

## Technology

- Rust
- Tauri 2
- TypeScript
- TipTap
- Vite
- SVG and CSS

The interface is constructed using code-rendered geometry,
gradients and ornamental patterns.

## Installation

Windows builds will be available through GitHub Releases.

Microsoft Edge WebView2 Runtime is required.

## Development

Prerequisites:

- Node.js
- Rust
- Microsoft C++ Build Tools
- WebView2 Runtime

Install dependencies:

    npm ci

Launch the development application:

    npm run tauri dev

Build the production application:

    npm run tauri build

## Document Format

Glyph documents use the .glyph extension and store
structured document content in a versioned JSON format.

Illustrations are embedded within the document.

## Release Status

Glyph v0.1.0 is an early release.

Microsoft Word import is intended for content conversion,
not pixel-perfect reproduction of Word layouts.

Keep backups of important documents.

## Created by

ColorsOfFractals

## License

MIT License. See [LICENSE](LICENSE).
