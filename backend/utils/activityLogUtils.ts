import { Request } from 'express';

import prisma from '../prismaClient';

interface CreateActivityLogParams {
  userId: number;
  action: string;
  entityType?: string;
  entityId?: number;
  description?: string;
  metadata?: any;
  req?: Request;
}

export const LOGIN_ACTIVITY_ACTIONS = ['LOGIN', 'LOGIN_GOOGLE', 'USER_LOGIN'];

export const createActivityLog = async (params: CreateActivityLogParams) => {
  try {
    if (!LOGIN_ACTIVITY_ACTIONS.includes(params.action)) {
      return;
    }

    await prisma.activityLog.create({
      data: {
        userId: params.userId,
        action: 'LOGIN',
        entityType: 'User',
        entityId: params.userId,
        description: params.description || 'Logged in',
        metadata: null,
        ipAddress: null,
        userAgent: null,
      },
    });
  } catch (error) {
    console.error('Error creating activity log:', error);
  }
};
