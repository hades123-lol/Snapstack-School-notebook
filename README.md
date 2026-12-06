# Snapstack

A device-only school notebook built with React, TypeScript, and Vite.

## Run locally

1. Install dependencies with `npm ci`.
2. Run `npm run dev` to work on the interface.
3. For installation and offline tests, run `npm run build` and `npm run preview`, then open the printed localhost URL. Wait for **Ready offline** before disconnecting. Use the same origin and port to reopen the same local notebook.

The production `dist/` directory can be served by any static HTTPS host if you want to use the installation flow on a phone. From the browser, use **Install** or **Add to Home Screen**, depending on your device.

Notes and scans are files stored in the browser's private file system. Export important notes as PDFs before clearing site data or changing browsers. Use **Scan to text** to turn photos into editable text in the current note. Use **Add picture** to attach the image itself. The scanner, English OCR, and PDF exporter run in the browser with bundled assets.


## Advanced Scan

From scan review, choose **Download & scan** to download the optional PaddleOCR files.
Then use **Try Advanced Scan** to read the photo again, either online or offline.
Results appear beside the current text so you can check them before replacing it.

The browser runs PaddleOCR.js and ONNX Runtime Web in a worker. Photos stay on-device.
The build downloads pinned, checksum-verified model and runtime assets, which the PWA
serves from its own origin and stores on demand for offline use.

## Production deployment

Vercel serves the prebuilt site in `release/`. To publish a new build, replace the contents of that directory with the complete new build, including its service worker, manifest, and OCR assets.
