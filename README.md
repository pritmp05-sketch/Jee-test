# JEE AI Test — Android-friendly PWA MVP

## What this build does
- Installable web app shell for Android 13/14 (via Chrome "Add to Home screen").
- Maths, Physics and Chemistry sections.
- Multiple PDF upload.
- Gemini PDF document understanding for text PDFs and scanned/image PDFs.
- Extracted question bank preview.
- AI solves questions, creates answer keys and filters low-confidence/unclear questions before a test.
- Configurable question count, duration, difficulty, focus and marking.
- MCQ, question-only/self-check and mixed tests.
- Timer, navigation, mark-for-review, auto-scoring for MCQs.
- Local test history and AI-generated performance analysis.

## Run it
A PWA service worker requires HTTPS or localhost. Easiest options:
1. Put the files on a private HTTPS static host (for example, a private GitHub Pages/Cloudflare Pages deployment).
2. Or run a local static server on a computer and open it from the phone on the same network. HTTPS is preferable for installation.
3. Open the HTTPS URL in Chrome on Android and use menu → "Add to Home screen" / "Install app".

You can also test the files on a computer using:
`python -m http.server 8000`
Then open `http://localhost:8000`.

## Gemini setup
1. Create a Gemini API key in Google AI Studio: https://aistudio.google.com/apikey
2. Open the app → AI settings.
3. Paste your key and save.
4. Default model is `gemini-3.8-flash`. If that model is not enabled for your key/region, change the model field to a currently available Flash model in Google AI Studio.

Free-tier availability, quotas, supported models and terms can change. PDF uploads are sent to Google Gemini for processing. Do not upload confidential/private documents.

## Important limitations of this MVP
- This is a browser-based MVP, not a native APK.
- The API key is stored in localStorage and calls go directly from the browser to Gemini. This is suitable only for personal use on your own device. Do not publish it as a public multi-user service; a secure backend proxy is required for that.
- Large PDFs may exceed browser/API limits. Split large books into chapter PDFs. Current app limit is 18 MB per PDF.
- OCR/document interpretation can make mistakes. Review extracted questions before test generation. AI answer keys can also be wrong; verify important questions against trusted solutions.
- MCQs are auto-marked. Question-only responses are recorded for self-check; this MVP does not yet grade handwritten answers or automatically award marks for typed answers.
- LocalStorage can be cleared by browser/device cleanup. Export/backup, image diagrams in the question UI, multi-select/numerical-answer JEE formats, and robust PDF cropping are future improvements.

## Privacy
PDFs and question text are sent to the configured Gemini API. Your API key and test history remain in this browser's local storage. Avoid shared devices and clear app data if needed.
