# StoryForge Studio

A browser-based studio for writing, illustrating, laying out, and publishing accessible storybooks and illustrated documents. Everything runs locally in your browser with automatic device storage and offline-friendly export options.

**Live site:** [https://prezzy636.github.io/storyforge-studio/](https://prezzy636.github.io/storyforge-studio/)

## Key Features

- **Visual Page Canvas**: Drag, resize, rotate, snap to guides/grid, and layer text, images, panels, vector shapes, 2.5D solids, and freehand brush strokes.
- **Responsive Portrait & Landscape Studio**: Adapts automatically to desktop, tablet, phone portrait, and compact phone landscape viewports, with a manual **Auto / Port / Land** layout toggle and a keyboard-safe docked text editor for touch devices.
- **22 Ready-Made Templates**: Start from curated storybook, zine, journal, graphic novel, and educational layouts, or save any project as a reusable custom template.
- **Proportional Content Scaling**: Corner handles scale text sizes proportionally and preserve image aspect ratios (hold `Shift` on desktop to unlock free resizing).
- **Accessibility & Validation**: Built-in checks for missing book title, language metadata, image alt text, small body font sizes, and low text-to-background contrast.
- **Preview & Export**: Read pages in a clean book preview mode, print or save as PDF, export standalone EPUB 3 files, or save/load JSON project backups.
- **Custom Assets & Fonts**: Import local PNG, JPEG, or WebP artwork and `.ttf`, `.otf`, `.woff`, or `.woff2` fonts directly into your book.

## Local Development

### Prerequisites
- Node.js 18 or newer

### Commands

```bash
# Install dependencies
npm install

# Start the development server
npm run dev

# Run core geometry, layout, validation, and template unit tests
npx tsx --test src/core/core.test.ts

# Type-check the codebase
npm run lint

# Build for production
npm run build
```

## Project Structure

```text
src/
  components/   Studio UI (top bar, tool drawers, canvas stage, inspector, preview, templates, export modal)
  core/         Pure TypeScript document model, geometry/scaling helpers, viewport profiles, validation, shapes, templates, and export
  hooks/        Live visual viewport metrics hook for mobile soft-keyboard resilience
  assets/       Bundled studio illustrations
public/         Web manifest and app icons
```

## Data & Privacy

Projects and custom templates are stored locally in your browser via `localStorage` and are not uploaded to any server. You can download a JSON backup at any time from the **Export** dialog to move projects between devices.

## License

MIT License — see the repository for details.
