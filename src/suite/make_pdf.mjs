// Prints the sample course page as a real PDF, so people can try the PDF reader. Needs Chrome. No Sign-Speak call.
import { chromium } from "playwright-core"; import { readFileSync } from "node:fs";
const s = JSON.parse(readFileSync("app/public/suite/sample.json")), b = await chromium.launch({ channel: "chrome" }), p = await b.newPage();
await p.setContent(`<title>${s.title}</title><style>body{font:14pt/1.5 Georgia;margin:2cm}</style><h1>Introduction to Computing</h1>${s.sections.map(x => `<p>${x.text}</p>`).join("")}<p><small>Made-up example for SignFlow.</small></p>`); await p.pdf({ path: "app/public/suite/course-page.pdf", format: "A4" }); await b.close();
