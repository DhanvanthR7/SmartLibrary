// Vercel detects this Express export and serves the API as a serverless function.
import express from "express";
import app from "./server/src/app.js";

void express;
export default app;
