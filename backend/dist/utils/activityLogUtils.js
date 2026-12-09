"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createActivityLog = exports.LOGIN_ACTIVITY_ACTIONS = void 0;
const prismaClient_1 = __importDefault(require("../prismaClient"));
exports.LOGIN_ACTIVITY_ACTIONS = ['LOGIN', 'LOGIN_GOOGLE', 'USER_LOGIN'];
const createActivityLog = async (params) => {
    try {
        if (!exports.LOGIN_ACTIVITY_ACTIONS.includes(params.action)) {
            return;
        }
        await prismaClient_1.default.activityLog.create({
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
    }
    catch (error) {
        console.error('Error creating activity log:', error);
    }
};
exports.createActivityLog = createActivityLog;
