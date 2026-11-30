# Speak-to-Fill (बोलकर फॉर्म भरें) 🎙️📋

> **Voice-guided Hindi & Hinglish government form filling assistant powered by Google Gemini Live API.**

**Speak-to-Fill** empowers citizens, students, and first-time digital applicants to complete government scholarship and benefit forms effortlessly through natural conversation. Instead of struggling with complex bureaucratic language and digital interfaces, applicants speak naturally with **सहायक (Sahayak)**—a warm, patient voice assistant who asks questions aloud, explains unfamiliar terms in simple Hindi, verifies every detail, and produces a print-ready application form.

---

## ✨ Features

- **🗣️ Natural Hindi & Hinglish Voice Interaction**: Speaks and listens in conversational Hindi. Seamlessly understands colloquial terms, mixed Hinglish phrases, Indian names, course abbreviations (BA, B.Com, MBA, etc.), and Indian number expressions (*हज़ार*, *लाख*, *डेढ़*, *ढाई*).
- **⚡ Real-Time Duplex Audio Streaming**: Built with the Gemini Multimodal Live API (`@google/genai`) over WebSockets for low-latency, bidirectional voice conversations with natural interruption handling.
- **🤝 Empathetic Persona ("सहायक")**: Speaks like a helpful elder sister or neighbour—never robotic. Explains confusing official terms with relatable everyday examples whenever the user hesitates or asks questions like *"ये क्या होता है?"*.
- **✅ Verification-First & Safe**: Repeats back every answer and asks for explicit confirmation before committing any value via function calling (`save_field`). Never guesses unclear input and supports immediate corrections.
- **📝 Live Synchronized Form View**: Side-by-side split screen showing voice transcripts and real-time form progress with visual focus cues and optional manual input override.
- **🖨️ Print & PDF Ready**: Instantly formats completed applications into a clean, printable official application form with applicant declaration and signature blocks.
- **🎙️ Customizable Voice**: Choose from multiple prebuilt Gemini voices (*Kore, Aoede, Puck, Charon, Fenrir*).

---

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                       Browser Client                        │
│                                                             │
│   React 19 + Tailwind CSS + Web Audio Engine (16kHz PCM)   │
│   • Captures user microphone audio chunks                   │
│   • Plays back 24kHz PCM audio from Gemini                  │
│   • Renders live transcripts, form fields, and print view   │
└──────────────────────────────▲──────────────────────────────┘
                               │ WebSocket
┌──────────────────────────────▼──────────────────────────────┐
│                    Express Backend Server                   │
│                                                             │
│   Node.js + Express + 'ws' (`server.ts`)                    │
│   • Manages WebSocket connection & audio streaming buffers  │
│   • Serves Vite frontend in dev mode or static dist in prod │
│   • Bridges client audio directly to Gemini Live Session    │
└──────────────────────────────▲──────────────────────────────┘
                               │ Gemini Live API
┌──────────────────────────────▼──────────────────────────────┐
│                      Google Gemini Live                     │
│                                                             │
│   `gemini-2.0-flash-exp` (Multimodal Live Service)          │
│   • Real-time speech recognition and audio synthesis        │
│   • System instructions enforce Hindi conversation rules    │
│   • Executes tool declarations: `save_field`, `finish_form` │
└─────────────────────────────────────────────────────────────┘
```

---

## 📋 Form Fields Supported

The assistant guides applicants through standard scholarship and welfare eligibility details:

| Field | Hindi Label | Description / Validation |
| :--- | :--- | :--- |
| **Full Name** | पूरा नाम | As listed on Aadhaar or school records. |
| **Father's Name** | पिताजी का नाम | Father's name or guardian's name. |
| **Age** | उम्र | Completed age in years (1–120). |
| **Category** | श्रेणी | Social category (*General, OBC, SC, ST*). |
| **Family Members** | परिवार के सदस्य | Number of members sharing the same household/kitchen. |
| **Family Income** | सालाना पारिवारिक आय | Combined annual household income (supports Hindi number phrases). |
| **Course / Class** | कक्षा या कोर्स | Current class or degree program (e.g., 10th, 12th, BA, B.Sc, MBA). |
| **Last Exam Marks** | पिछली परीक्षा के अंक | Aggregate percentage scored in the most recent qualifying exam. |

---

## 🚀 Getting Started

### Prerequisites

- **Node.js** (v18.0.0 or higher; v20+ recommended)
- **Gemini API Key**: Obtain a key from [Google AI Studio](https://aistudio.google.com/) with access to the Multimodal Live API.
- A functional microphone and speakers/headphones.

### Installation

1. **Clone the repository:**
   ```bash
   git clone https://github.com/your-username/speak-to-fill.git
   cd speak-to-fill
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Configure environment variables:**
   Create a `.env` file in the project root (or copy from `.env.example`):
   ```bash
   cp .env.example .env
   ```
   Add your Gemini API key:
   ```env
   GEMINI_API_KEY="your-gemini-api-key-here"
   PORT=3000
   ```

4. **Run the development server:**
   ```bash
   npm run dev
   ```

5. **Open the application:**
   Navigate to [http://localhost:3000](http://localhost:3000) in Google Chrome or any Chromium-based browser (for optimal Web Audio & microphone streaming support).

---

## 🐳 Docker Setup

You can run the application containerized with **Docker** or **Docker Compose** without needing Node.js installed on your host machine.

### Method 1: Using Docker Compose (Recommended)

1. Make sure your `.env` file exists and has your `GEMINI_API_KEY`:
   ```bash
   cp .env.example .env
   # Edit .env and paste your GEMINI_API_KEY
   ```

2. Build and start the container:
   ```bash
   docker compose up --build
   ```

3. Open [http://localhost:3000](http://localhost:3000) in your browser.

To stop the container:
```bash
docker compose down
```

---

### Method 2: Using the Docker CLI

1. Build the production Docker image:
   ```bash
   docker build -t speak-to-fill .
   ```

2. Run the container:
   ```bash
   docker run -d \
     --name speak-to-fill \
     -p 3000:3000 \
     --env-file .env \
     speak-to-fill
   ```

3. Open [http://localhost:3000](http://localhost:3000).

To view logs or stop the container:
```bash
docker logs -f speak-to-fill
docker stop speak-to-fill && docker rm speak-to-fill
```

---

## 🛠️ Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Starts the Express server and Vite in development middleware mode (`tsx server.ts`). |
| `npm run build` | Compiles frontend assets for production into the `dist/` directory. |
| `npm start` | Runs the server in production mode (`tsx server.ts`). |
| `npm run preview` | Previews the production build locally via Vite. |
| `npm run lint` | Runs TypeScript compiler checks without emitting files (`tsc --noEmit`). |
| `npm run clean` | Cleans previous build artifacts (`dist`). |

---

## 📁 Project Structure

```text
speak-to-fill/
├── Dockerfile              # Multi-stage production Docker build
├── docker-compose.yml      # Docker Compose configuration
├── .dockerignore           # Files excluded from Docker builds
├── server.ts               # Express & WebSocket server, Gemini Live session manager
├── index.html              # HTML entry point
├── package.json            # Node.js project configuration and dependencies
├── tsconfig.json           # TypeScript configuration
├── vite.config.ts          # Vite bundler configuration with Tailwind CSS v4
├── .env.example            # Sample environment variables
├── src/
│   ├── App.tsx             # Main React application & conversation state machine
│   ├── main.tsx            # React application mount
│   ├── index.css           # Global Tailwind CSS styles
│   ├── data/
│   │   └── fields.ts       # Form schema, Hindi questions, hints, and validators
│   ├── utils/
│   │   └── audioEngine.ts  # Web Audio API engine (16kHz PCM recorder, 24kHz player)
│   └── components/
│       ├── VoicePanel.tsx  # Interactive assistant voice interface & waveform visualizer
│       ├── FormPanel.tsx   # Live form status, field progress, and manual edit forms
│       └── PrintFormView.tsx # Printable A4-format application sheet with signature area
```

---

## 🔒 Privacy & Safety Notes

- **Zero Credential Requests**: The assistant strictly never asks for Aadhaar numbers, bank account numbers, passwords, or OTPs.
- **Local Audio Processing**: Audio is converted to raw PCM in the browser and transmitted over a secure WebSocket directly to your server and Gemini Live API session.
- **Verification Guarantee**: No data is committed to the application state without verbal or manual user confirmation.

---

## 📄 License

This project is licensed under the MIT License.
