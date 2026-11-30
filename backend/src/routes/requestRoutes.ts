import { Router } from "express";
import { requestController } from "../controllers/requestController";
import { authenticate } from "../middlewares/authenticate";
import { authorize } from "../middlewares/authorize";
import { requireVerified } from "../middlewares/requireVerified";
import { validate } from "../middlewares/validate";
import {
  createRequestSchema,
  approveRequestSchema,
  rejectRequestSchema,
  createInvitationsSchema,
  requestIdSchema,
} from "../validators/requestValidator";

const router = Router();
router.use(authenticate, requireVerified);

// HOSPITAL routes

router.post(
  "/",
  authorize("HOSPITAL"),
  validate(createRequestSchema),
  requestController.create,
);

router.get("/mine", authorize("HOSPITAL"), requestController.getMine);

router.get("/summary", authorize("HOSPITAL"), requestController.getSummary);

// ADMIN and SUPER_ADMIN routes

router.get("/", authorize("ADMIN", "SUPER_ADMIN"), requestController.getAll);

router.get(
  "/:id/matching-donors",
  authorize("ADMIN", "SUPER_ADMIN"),
  requestController.getMatchingDonors,
);

router.patch(
  "/:id/approve",
  authorize("ADMIN", "SUPER_ADMIN"),
  validate(approveRequestSchema),
  requestController.approve,
);

router.post(
  "/:id/invitations",
  authorize("ADMIN", "SUPER_ADMIN"),
  validate(createInvitationsSchema),
  requestController.createInvitations,
);

router.get(
  "/:id/invitations",
  authorize("ADMIN", "SUPER_ADMIN"),
  validate(requestIdSchema),
  requestController.getInvitations,
);

router.patch(
  "/:id/reject",
  authorize("ADMIN", "SUPER_ADMIN"),
  validate(rejectRequestSchema),
  requestController.reject,
);

// HOSPITAL and administrators can access a specific request.
// Ownership is enforced inside the service for HOSPITAL users.

router.get(
  "/:id",
  authorize("HOSPITAL", "ADMIN", "SUPER_ADMIN"),
  requestController.getById,
);

export default router;
