# Swindle — StoryForge Studio

A browser-based creative studio for writing, illustrating, laying out, and publishing accessible storybooks and illustrated documents. Everything runs locally in your browser with automatic device storage and offline-friendly export options.

- **Live site:** [https://prezzy636.github.io/Swindle/](https://prezzy636.github.io/Swindle/)
- **Source repository:** [https://github.com/prezzy636/Swindle](https://github.com/prezzy636/Swindle)

## Key Features

- **Visual Page Canvas**: Drag, resize, rotate, snap to guides/grid, and layer text, images, panels, vector shapes, 2.5D solids, and freehand brush strokes.
- **Responsive Portrait & Landscape Studio**: Adapts automatically to desktop, tablet, phone portrait, and compact phone landscape viewports, with a manual **Auto / Port / Land** layout toggle and a keyboard-safe docked text editor for touch devices.
- **22 Ready-Made Templates**: Start from curated storybook, zine, journal, graphic novel, and educational layouts, or save any project as a reusable custom template.
- **Rich Book Typography & Custom Fonts**: Choose from 23 curated book, sans, display, handwriting, and typewriter fonts, or import your own `.ttf`, `.otf`, `.woff`, or `.woff2` files directly into your browser.
- **Proportional Content Scaling**: Corner handles scale text sizes proportionally and preserve image aspect ratios (hold `Shift` on desktop to unlock free resizing).
- **Accessibility & Validation**: Built-in checks for missing book title, language metadata, image alt text, small body font sizes, and low text-to-background contrast.
- **Preview & Export**: Read pages in a clean book preview mode, print or save as PDF, export standalone EPUB 3 files, or save/load JSON project backups.

## Local Development

### Prerequisites
- Node.js 22 or newer

### Commands

```bash
# Install dependencies
npm install --legacy-peer-deps

# Start the development server
npm run dev

# Run core geometry, layout, validation, and template unit tests
npx tsx --test src/core/core.test.ts

# Type-check the codebase
npm run lint

# Build for production
npm run build
```

## Deploying on GitHub Pages

This repository includes a GitHub Actions workflow (`.github/workflows/deploy.yml`) that builds the Vite production bundle and publishes `./dist` to GitHub Pages on every push to `main`.

To enable it:
1. Open your repository **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **GitHub Actions**.
3. Push to `main` (or trigger **Deploy to GitHub Pages** manually from the **Actions** tab).

## Building the Android APK (GitHub Releases)

This repository includes a GitHub Actions workflow (`.github/workflows/release.yml`) that wraps the built web app with **Capacitor 7**, compiles an installable **Android debug APK** (`Swindle-<version>.apk`), packages the web app archives (`.zip` / `.tar.gz`), generates `SHA256SUMS.txt`, and publishes everything to **GitHub Releases**.

To publish a release:
1. Open the **Actions** tab in GitHub and select **Build & Publish Release**.
2. Click **Run workflow**, enter a version tag (for example `v1.0.0`), and start the run.
   *(Pushing a Git tag matching `v*.*.*` also triggers it automatically.)*
3. Once finished, download `Swindle-<version>.apk` from the **Releases** page on your Android device (allow *Install unknown apps* if prompted).

## Project Structure

```text
.github/
  workflows/         GitHub Pages deploy and Android APK release workflows
capacitor.config.json  Capacitor wrapper configuration for Android builds
src/
  components/        Studio UI (top bar, tool drawers, canvas stage, inspector, preview, templates, export modal)
  core/              Pure TypeScript document model, geometry/scaling helpers, viewport profiles, validation, shapes, templates, and export
  hooks/             Live visual viewport metrics hook for mobile soft-keyboard resilience
  assets/            Bundled studio illustrations
public/              Web manifest and app icons
```

## Data & Privacy

Projects, custom templates, and imported fonts are stored locally in your browser via `localStorage` and are not uploaded to any server. You can download a JSON backup at any time from the **Export** dialog to move projects between devices.

## License

MIT License — see the repository for details.
