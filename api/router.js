import app from "../server/src/app.js";

// Vercel's rewrite sends every API request here and stores the original path
// in __path, so Express can keep using its regular /api/... routes.
export default function handler(req, res) {
    const requestUrl = new URL(req.url, "https://smartlib.local");
    const path = String(req.query?.__path || "").replace(/^\/+|\/+$/g, "");

    if (!path) {
        req.url = "/api";
    } else {
        requestUrl.searchParams.delete("__path");
        const query = requestUrl.searchParams.toString();
        req.url = `/api/${path}${query ? `?${query}` : ""}`;
    }

    return app(req, res);
}
