import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { ComplaintStatus } from '../generated/prisma/enums.js';
import { ActivityService } from '../activity/activity.service.js';
import type { CreateComplaintDto } from './dto/complaint.dto.js';

@Injectable()
export class ComplaintService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
  ) {}

  // --- Customer: submit a complaint against a business ---------------------
  async create(customerId: string, dto: CreateComplaintDto) {
    const business = await this.prisma.business.findUnique({
      where: { id: dto.businessId },
      select: { id: true },
    });
    if (!business) throw new BadRequestException('Business not found');

    const branchId = await this.prisma.resolveBranchId(dto.businessId);
    const created = await this.prisma.complaint.create({
      data: {
        businessId: dto.businessId,
        branchId,
        customerId,
        subject: dto.subject,
        message: dto.message,
        status: ComplaintStatus.OPEN,
      },
    });
    void this.activity.record(
      dto.businessId,
      'COMPLAINT_SUBMITTED',
      `New complaint: "${dto.subject}"`,
      'Customer',
    );
    return created;
  }

  // --- Customer: own complaints --------------------------------------------
  listForCustomer(customerId: string) {
    return this.prisma.complaint.findMany({
      where: { customerId },
      orderBy: { createdAt: 'desc' },
      include: { business: { select: { id: true, name: true } } },
    });
  }

  // --- Owner: complaints for their business --------------------------------
  listForBusiness(businessId: string) {
    return this.prisma.complaint.findMany({
      where: { businessId },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      include: {
        customer: { select: { id: true, name: true, phone: true } },
      },
    });
  }

  // --- Owner: reply to a complaint -----------------------------------------
  async reply(complaintId: string, businessId: string, text: string) {
    const trimmed = text.trim();
    if (!trimmed) throw new BadRequestException('Reply cannot be empty');
    const complaint = await this.prisma.complaint.findUnique({
      where: { id: complaintId },
      select: { businessId: true, subject: true },
    });
    if (!complaint) throw new NotFoundException('Complaint not found');
    if (complaint.businessId !== businessId) {
      throw new ForbiddenException('This complaint is not for your business');
    }
    const updated = await this.prisma.complaint.update({
      where: { id: complaintId },
      data: { reply: trimmed, repliedAt: new Date() },
      include: {
        customer: { select: { id: true, name: true, phone: true } },
      },
    });
    void this.activity.record(
      businessId,
      'COMPLAINT_REPLIED',
      `Replied to complaint: "${complaint.subject}"`,
      'Staff',
    );
    return updated;
  }

  // --- Owner: mark a complaint resolved ------------------------------------
  async resolve(complaintId: string, businessId: string) {
    const complaint = await this.prisma.complaint.findUnique({
      where: { id: complaintId },
      select: { businessId: true, status: true },
    });
    if (!complaint) throw new NotFoundException('Complaint not found');
    if (complaint.businessId !== businessId) {
      throw new ForbiddenException('This complaint is not for your business');
    }
    if (complaint.status === ComplaintStatus.RESOLVED) {
      throw new BadRequestException('Complaint is already resolved');
    }
    const resolved = await this.prisma.complaint.update({
      where: { id: complaintId },
      data: { status: ComplaintStatus.RESOLVED, resolvedAt: new Date() },
    });
    void this.activity.record(
      businessId,
      'COMPLAINT_RESOLVED',
      'A complaint was marked resolved',
      'Staff',
    );
    return resolved;
  }
}
