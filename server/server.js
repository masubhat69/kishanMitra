require("dotenv").config();

const path = require("path");
const fs = require("fs");
const http = require("http");
const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");

const { Server } = require("socket.io");
const connectDB = require("./config/db");
const market = require("./services/market");

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  console.error("JWT_SECRET must be at least 32 characters.");
  process.exit(1);
}

const PORT = process.env.PORT || 5000;
const CLIENT_URL = (process.env.CLIENT_URL || "http://localhost:5173").split(",");

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: { origin: CLIENT_URL },
});

app.use(cors({ origin: CLIENT_URL }));
app.use(express.json({ limit: "1mb" }));
app.use("/uploads", express.static(path.join(__dirname, "uploads")));

app.set("io", io);

// Basic routes
app.get("/", (req, res) => {
  res.json({
    message: "KishanMitra API is running",
    status: "success",
  });
});

app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    name: "KishanMitra API",
    database: mongoose.connection.readyState === 1 ? "connected" : "not connected",
    time: new Date().toISOString(),
  });
});

// API routes
app.use("/api/auth", require("./routes/auth"));
app.use("/api/listings", require("./routes/listings"));
app.use("/api/products", require("./routes/products"));
app.use("/api/orders", require("./routes/orders"));
app.use("/api/market", require("./routes/market"));
app.use("/api/demands", require("./routes/demands"));
app.use("/api/agent", require("./routes/agent"));
app.use("/api/voice", require("./routes/voice"));

// Impact statistics
app.get("/api/impact", async (req, res) => {
  try {
    const Listing = require("./models/Listing");
    const Order = require("./models/Order");

    const [listings, orders] = await Promise.all([
      Listing.countDocuments(),
      Order.find({ paymentStatus: { $in: ["paid", "mock-paid"] } }),
    ]);

    const kg = orders.reduce((sum, order) => sum + order.quantityKg, 0);

    res.json({
      listings,
      orders: orders.length,
      kgTraded: kg,
      estimatedExtraNpr: Math.round(kg * 15),
      assumption: "Illustrative comparison, not a measured outcome.",
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Socket connections
io.on("connection", (socket) => {
  socket.on("join", (userId) => {
    if (typeof userId === "string" && userId.length < 64) {
      socket.join("user:" + userId);
    }
  });
});

// Serve built React frontend from the same HTTPS origin when client/dist exists.
// Lets a single HTTPS tunnel expose frontend + /api + /uploads + /socket.io securely.
const clientDistPath = path.join(__dirname, "../client/dist");
if (fs.existsSync(clientDistPath)) {
  app.use(express.static(clientDistPath));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api") || req.path.startsWith("/uploads") || req.path.startsWith("/socket.io")) {
      return next();
    }
    res.sendFile(path.join(clientDistPath, "index.html"));
  });
}

// Error handling
app.use((err, req, res, next) => {
  console.error(err);

  if (err.code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({
      message: "Crop photo must be 5 MB or smaller.",
    });
  }

  if (err.name === "MulterError") {
    return res.status(400).json({ message: err.message });
  }

  res.status(500).json({ message: "Unexpected server error" });
});

// Start server
(async () => {
  await connectDB();

  await market.refresh();

  setInterval(() => {
    market.refresh().catch(console.error);
  }, 6 * 60 * 60 * 1000);

  setInterval(async () => {
    try {
      const Order = require("./models/Order");
      const Listing = require("./models/Listing");

      const expired = await Order.find({
        paymentStatus: "pending",
        paymentExpiresAt: { $lt: new Date() },
      });

      for (const order of expired) {
        order.paymentStatus = "failed";
        order.status = "cancelled";

        await order.save();

        await Listing.updateOne(
          { _id: order.listing, status: "reserved" },
          { $set: { status: "active" } }
        );
      }
    } catch (error) {
      console.error("[reservation expiry]", error.message);
    }
  }, 60 * 1000);

  server.listen(PORT, () => {
    console.log(`KishanMitra API running on http://localhost:${PORT}`);
  });
})();