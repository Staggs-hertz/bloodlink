import { prisma } from "../config/database";
import { NotFoundError, BadRequestError } from "../utils/error";
import { BloodType } from "../generated/prisma/client";

export class DonorService {
  async getAllDonors(page = 1, limit = 20) {
    const skip = (page - 1) * limit;

    const [donors, total] = await Promise.all([
      prisma.donorProfile.findMany({
        skip,
        take: limit,
        include: {
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              isActive: true,
              createdAt: true,
            },
          },
        },
        orderBy: {
          user: {
            createdAt: "desc",
          },
        },
      }),
      prisma.donorProfile.count(),
    ]);

    return { donors, total, page, limit };
  }

  async getMyProfile(userId: string) {
    const profile = await prisma.donorProfile.findUnique({
      where: { userId },
      include: {
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            isEmailVerified: true,
          },
        },
      },
    });

    if (!profile) {
      throw new NotFoundError("Donor profile not found");
    }

    return profile;
  }

  async updateAvailability(userId: string, isAvailable: boolean) {
    const profile = await prisma.donorProfile.findUnique({
      where: { userId },
    });

    if (!profile) {
      throw new NotFoundError("Donor profile not found");
    }

    return prisma.donorProfile.update({
      where: { userId },
      data: { isAvailable },
    });
  }

  async updateBloodType(userId: string, bloodType: BloodType) {
    const profile = await prisma.donorProfile.findUnique({
      where: { userId },
    });

    if (!profile) {
      throw new NotFoundError("Donor profile not found");
    }

    return prisma.donorProfile.update({
      where: { userId },
      data: { bloodType },
    });
  }

  async updateProfile(
    userId: string,
    data: {
      gender?: "MALE" | "FEMALE";
      dateOfBirth?: string | Date;
      phone?: string;
      city?: string;
      state?: string;
      country?: string;
      smsOptIn?: boolean;
    },
  ) {
    const profile = await prisma.donorProfile.findUnique({
      where: { userId },
    });

    if (!profile) {
      throw new NotFoundError("Donor profile not found");
    }

    return prisma.donorProfile.update({
      where: { userId },
      data: {
        gender: data.gender,
        dateOfBirth: data.dateOfBirth ? new Date(data.dateOfBirth) : undefined,
        phone: data.phone,
        city: data.city,
        state: data.state,
        country: data.country,
        smsOptIn: data.smsOptIn,
      },
    });
  }

  async getMyInvitations(userId: string, page = 1, limit = 20) {
    const skip = (page - 1) * limit;

    const [invitations, total] = await Promise.all([
      prisma.donorInvitation.findMany({
        where: { donorId: userId },
        skip,
        take: limit,
        include: {
          bloodRequest: {
            select: {
              id: true,
              bloodType: true,
              urgency: true,
              unitsNeeded: true,
              hospitalName: true,
              notes: true,
              status: true,
            },
          },
        },
        orderBy: {
          invitedAt: "desc",
        },
      }),
      prisma.donorInvitation.count({
        where: { donorId: userId },
      }),
    ]);

    return { invitations, total, page, limit };
  }

  async expirePendingInvitations() {
    const now = new Date();

    const result = await prisma.donorInvitation.updateMany({
      where: {
        status: "PENDING",
        expiresAt: {
          not: null,
          lte: now,
        },
      },
      data: {
        status: "EXPIRED",
      },
    });

    return {
      expiredCount: result.count,
    };
  }

  async respondToInvitation(
    userId: string,
    invitationId: string,
    response: "ACCEPTED" | "DECLINED",
  ) {
    const result = await prisma.$transaction(async (tx) => {
      const invitation = await tx.donorInvitation.findFirst({
        where: {
          id: invitationId,
          donorId: userId,
        },
        include: {
          donor: {
            select: {
              firstName: true,
              lastName: true,
              donorProfile: {
                select: {
                  bloodType: true,
                },
              },
            },
          },
          bloodRequest: {
            select: {
              id: true,
              bloodType: true,
              hospitalName: true,
              status: true,
            },
          },
        },
      });

      if (!invitation) {
        throw new NotFoundError("Invitation not found");
      }

      if (invitation.status !== "PENDING") {
        throw new BadRequestError(
          "This invitation has already been responded to or is no longer active",
        );
      }

      const now = new Date();

      if (invitation.expiresAt && invitation.expiresAt <= now) {
        await tx.donorInvitation.update({
          where: { id: invitation.id },
          data: { status: "EXPIRED" },
        });

        return { expired: true as const };
      }

      // Update only if the invitation is still pending
      // and has not expired.
      // Invitations without an expiry date are also valid.

      const updated = await tx.donorInvitation.updateMany({
        where: {
          id: invitation.id,
          donorId: userId,
          status: "PENDING",
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
        data: {
          status: response,
          respondedAt: now,
        },
      });

      if (updated.count !== 1) {
        throw new BadRequestError(
          "This invitation is no longer available for a response",
        );
      }

      // Retrieve all active administrators.
      // Both ADMIN and SUPER_ADMIN receive donor responses.

      const administrators = await tx.user.findMany({
        where: {
          role: {
            in: ["ADMIN", "SUPER_ADMIN"],
          },
          isActive: true,
        },
        select: {
          id: true,
        },
      });

      // Notify every active administrator.

      if (administrators.length > 0) {
        const donorName = `${invitation.donor.firstName} ${invitation.donor.lastName}`;

        const donorBloodType =
          invitation.donor.donorProfile?.bloodType?.replace("_", " ") ||
          "Not specified";

        const requestBloodType = invitation.bloodRequest.bloodType.replace(
          "_",
          " ",
        );

        const action = response === "ACCEPTED" ? "accepted" : "declined";

        const message =
          `${donorName} (${donorBloodType}) has ${action} ` +
          `an invitation for a ${requestBloodType} blood request ` +
          `from ${invitation.bloodRequest.hospitalName}. ` +
          `Request ID: ${invitation.bloodRequest.id}.`;

        await tx.notification.createMany({
          data: administrators.map((admin) => ({
            userId: admin.id,
            message,
            status: "SENT" as const,
          })),
        });
      }

      const updatedInvitation = await tx.donorInvitation.findUnique({
        where: { id: invitation.id },
        include: {
          bloodRequest: {
            select: {
              id: true,
              bloodType: true,
              urgency: true,
              unitsNeeded: true,
              hospitalName: true,
              notes: true,
              status: true,
            },
          },
        },
      });

      if (!updatedInvitation) {
        throw new NotFoundError("Invitation not found");
      }

      return {
        expired: false as const,
        invitation: updatedInvitation,
      };
    });

    // Throw outside the transaction so the EXPIRED update is preserved.

    if (result.expired) {
      throw new BadRequestError("This invitation has expired");
    }

    return result.invitation;
  }
}

export const donorService = new DonorService();
