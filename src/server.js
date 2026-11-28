import express from "express";
import dotenv from "dotenv";
import cors from "cors";
import connectDB from "./config/bd.js";
import webhookRoutes from "./routes/webhook.routes.js";
import dns from "node:dns";
// this ---------------------
dotenv.config();
const app = express();
dns.setServers(["8.8.8.8", "8.8.4.4"]);

app.use(cors());

app.get("/", (req, res) => {
  res.send("Resend Email Server Running");
});

// Webhook route JSON parser-এর আগে রাখতে হবে
app.use("/api/webhooks", webhookRoutes);

app.use(express.json());

const PORT = process.env.PORT || 5000;

connectDB().then(() => {
  app.listen(PORT, () => {
    console.log(`Server is running on port http://localhost:${PORT}`);
  });
});
