import express from "express";

import receiveEmail from "../controllers/webhook.controller.js";

const router = express.Router();

router.post("/resend", express.raw({ type: "application/json" }), receiveEmail);

export default router;
