# AI PDF Reader

AI-powered PDF reader Chrome extension with chat, notes, flashcards, quiz generation, and cloud sync.

## Features

- **📖 PDF Viewer** — View PDFs with text layer, thumbnails, zoom, and continuous scrolling
- **💬 AI Chat** — Chat with your PDF content using Gemini or OpenAI-compatible APIs
- **📝 Smart Notes** — AI-generated and manual notes from PDF content
- **🗂️ Flashcards** — Auto-generate flashcards from PDF content for review
- **❓ Quiz Generation** — Create quiz questions with answer explanations
- **🧠 Knowledge Graph** — Generate structured infographics/mind maps
- **🌐 Web Page Reading** — Read and extract content from web pages
- **🔤 Translation & Summarization** — Translate and summarize selected text
- **📁 File Management** — Organize PDFs with folders, rename, move
- **☁️ Cloud Sync** — Backup and restore PDFs via the companion server
- **🌍 WebDAV Support** — Connect to WebDAV servers for file storage
- **🤖 Multi-Provider AI** — Supports Google Gemini API and OpenAI-compatible endpoints
- **📂 WebDav** —  save PDF files to other WebDAV server

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | React 18 + TypeScript |
| Build | Vite 5 + CRXJS (Chrome Extension) |
| Styling | Tailwind CSS 3 |
| State | Zustand |
| PDF Engine | pdfjs-dist |
| AI | Google Gemini / OpenAI-compatible APIs |
| Icons | Lucide React |

### Companion Server

| Layer | Technology |
|-------|-----------|
| Runtime | Node.js |
| Framework | Express 4 |
| Database | SQLite (better-sqlite3) |
| Auth | JWT + bcrypt |
| Upload | Multer |

## Project Structure

```
├── src/
│   ├── components/       # React components (PdfViewer, AiPanel, ChatTab, etc.)
│   ├── services/         # AI, API, PDF, storage services
│   ├── store/            # Zustand state management
│   ├── types/            # TypeScript type definitions
│   ├── utils/            # Utility functions
│   ├── App.tsx           # Main app component
│   ├── background.ts     # Chrome extension service worker
│   ├── content.ts        # Content script for web page reading
│   └── main.tsx          # Entry point
├── server/               # Companion backend server
│   ├── routes/           # Auth and file routes
│   ├── db.js             # SQLite database setup
│   ├── auth.js           # JWT authentication
│   └── index.js          # Express server entry
├── public/               # Static assets & icons
├── manifest.json         # Chrome extension manifest (v3)
├── vite.config.ts        # Vite + CRXJS configuration
└── tailwind.config.js    # Tailwind CSS configuration
```

## Getting Started

### Prerequisites

- Node.js >= 18
- npm or pnpm

### Install Dependencies

```bash
# Frontend (Chrome extension)
npm install

# Backend server
cd server && npm install
```

### Development

```bash
# Start Vite dev server (with HMR for Chrome extension)
npm run dev
```

Then load the `dist/` directory as an unpacked Chrome extension:
1. Open `chrome://extensions/`
2. Enable "Developer mode"
3. Click "Load unpacked" and select the `dist/` folder

### Build

```bash
npm run build
```

### Start Companion Server

```bash
cd server
npm start
```

The server runs on `http://localhost:3000` by default. Configure the server URL in the extension settings.

## Configuration

### AI Providers

Configure at least one AI provider in the extension settings:

**Google Gemini**
- API Key: Get from [Google AI Studio](https://aistudio.google.com/apikey)
- API Endpoint: `https://generativelanguage.googleapis.com/v1beta`

**OpenAI-Compatible**
- API Key: Your API key
- API Endpoint: Your provider's endpoint (e.g., `https://api.openai.com/v1`)

### Cloud Sync Server

1. Start the companion server (`cd server && npm start`)
2. Register an account in the extension
3. Use "Backup to Cloud" / "Restore from Cloud" to sync PDFs

## License

MIT
