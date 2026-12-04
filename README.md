# Snapstack

A device-only school notebook built with React, TypeScript, and Vite.

## Run locally

1. Install dependencies with `npm ci`.
2. Run `npm run dev` to work on the interface.
3. For installation and offline tests, run `npm run build` and `npm run preview`, then open the printed localhost URL. Wait for **Ready offline** before disconnecting. Use the same origin and port to reopen the same local notebook.

The production `dist/` directory can be served by any static HTTPS host if you want to use the installation flow on a phone. From the browser, use **Install** or **Add to Home Screen**, depending on your device.

Notes and scans are files stored in the browser's private file system. Export important notes as PDFs before clearing site data or changing browsers. Use **Scan to text** to turn photos into editable text in the current note. Use **Add picture** to attach the image itself. The scanner, English OCR, and PDF exporter run in the browser with bundled assets.


## Advanced Scan

Offline OCR runs in the browser. To enable the optional online scan on Vercel, configure
`AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT` and `AZURE_DOCUMENT_INTELLIGENCE_KEY`
as server-side environment variables for the Vercel project, then redeploy.
Use an Azure AI Document Intelligence resource with access to the
`prebuilt-layout` model. Keep the key out of the browser bundle and Git.
The deployed `GET /api/advanced-scan` route returns `{"available":true}` when configured.
Then open the scan review with a test photo, choose **Try Advanced Scan**, and confirm the upload.
The review should display an **Advanced Scan result** without replacing the current draft.
Azure processes the selected photo only after confirmation. Azure usage can count toward the resource quota.
