import dotenv from "dotenv";
dotenv.config();

import app from "./app";
import { prisma } from "./config/database";
import { donorService } from "./services/donorService";

const PORT = process.env.PORT || 5001;
const INVITATION_EXPIRY_INTERVAL_MS = 5 * 60 * 1000;

let expiryJobRunning = false;
let expiryInterval: ReturnType<typeof setInterval> | undefined;

// Expire overdue donor invitations.
const expirePendingInvitations = async () => {
  // Prevent overlapping executions.
  if (expiryJobRunning) return;

  expiryJobRunning = true;

  try {
    const result = await donorService.expirePendingInvitations();

    if (result.expiredCount > 0) {
      console.log(
        `Invitation expiry job: ${result.expiredCount} invitation(s) expired.`,
      );
    }
  } catch (error) {
    console.error("Invitation expiry job failed:", error);
  } finally {
    expiryJobRunning = false;
  }
};

const server = app.listen(PORT, () => {
  console.log(`BloodLink API running on port ${PORT}`);
  console.log(`Environment: ${process.env.NODE_ENV || "development"}`);

  // Run once when the server starts.
  void expirePendingInvitations();

  // Run again every five minutes.
  expiryInterval = setInterval(() => {
    void expirePendingInvitations();
  }, INVITATION_EXPIRY_INTERVAL_MS);
});

// Graceful shutdown
const gracefulShutdown = async (signal: string) => {
  console.log(`\n${signal} received. Starting graceful shutdown...`);

  // Stop the scheduled job.
  if (expiryInterval) {
    clearInterval(expiryInterval);
  }

  server.close(async () => {
    console.log("HTTP server closed");

    try {
      await prisma.$disconnect();
      console.log("Prisma disconnected");
      process.exit(0);
    } catch (error) {
      console.error("Error during shutdown:", error);
      process.exit(1);
    }
  });

  // Force exit after 10 seconds.
  setTimeout(() => {
    console.error("Forced shutdown after timeout");
    process.exit(1);
  }, 10000);
};

process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
process.on("SIGINT", () => gracefulShutdown("SIGINT"));

// Handle uncaught errors.
process.on("unhandledRejection", (reason: Error) => {
  console.error("Unhandled Rejection:", reason);
  process.exit(1);
});

process.on("uncaughtException", (error: Error) => {
  console.error("Uncaught Exception:", error);
  process.exit(1);
});
