"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.logout = exports.logoutAll = exports.getMe = exports.updateMyProfile = exports.googleAuth = exports.executePasswordReset = exports.requestPasswordReset = exports.changePassword = exports.setup = exports.login = void 0;
const crypto_1 = __importDefault(require("crypto"));
const authMiddleware_1 = require("../middleware/authMiddleware");
const notificationUtils_1 = require("../utils/notificationUtils");
const bcrypt_1 = __importDefault(require("bcrypt"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const zod_1 = require("zod");
const activityLogUtils_1 = require("../utils/activityLogUtils");
const cache_1 = require("../utils/cache");
const contactUtils_1 = require("../utils/contactUtils");
const prismaClient_1 = __importDefault(require("../prismaClient"));
const loginSchema = zod_1.z.object({
    username: zod_1.z.string().trim().min(1).optional(),
    email: zod_1.z.string().trim().min(1).optional(),
    password: zod_1.z.string().min(1, 'Password is required'),
}).refine(data => Boolean(data.username || data.email), {
    message: 'Username is required',
});
const changePasswordSchema = zod_1.z.object({
    oldPassword: zod_1.z.string().min(1, 'Old password is required'),
    newPassword: zod_1.z.string().min(6, 'New password must be at least 6 characters'),
    email: zod_1.z.string().trim().optional(),
    whatsappNumber: zod_1.z.string().trim().optional(),
});
const updateProfileSchema = zod_1.z.object({
    email: zod_1.z.string().trim().min(1, 'Working Gmail / email is required'),
    whatsappNumber: zod_1.z.string().trim().min(1, 'Working WhatsApp number is required'),
    phone: zod_1.z.string().trim().optional(),
});
const emailSchema = zod_1.z.object({
    email: zod_1.z.string().trim().min(1).optional(),
    username: zod_1.z.string().trim().min(1).optional(),
}).refine(data => Boolean(data.email || data.username), {
    message: 'Valid email or username is required',
});
const executeResetSchema = zod_1.z.object({
    email: zod_1.z.string().trim().min(1).optional(),
    username: zod_1.z.string().trim().min(1).optional(),
    resetCode: zod_1.z.string().min(4, 'Reset code is required'),
    newPassword: zod_1.z.string().min(6, 'New password must be at least 6 characters'),
}).refine(data => Boolean(data.email || data.username), {
    message: 'Valid email or username is required',
});
const googleAuthSchema = zod_1.z.object({
    idToken: zod_1.z.string().min(10, 'Google ID token is required'),
});
const hashResetCode = (code) => crypto_1.default.createHash('sha256').update(code.trim().toUpperCase()).digest('hex');
const generateToken = (id, tokenVersion = 0) => {
    return jsonwebtoken_1.default.sign({ id, tv: tokenVersion }, (0, authMiddleware_1.getJwtSecret)(), {
        expiresIn: '30d',
    });
};
const login = async (req, res) => {
    try {
        const parsed = loginSchema.safeParse(req.body);
        if (!parsed.success) {
            return res.status(400).json({ message: parsed.error.issues[0]?.message || 'Invalid input' });
        }
        const identifier = (parsed.data.username || parsed.data.email || '').trim();
        const { password } = parsed.data;
        const user = await prismaClient_1.default.user.findFirst({
            where: {
                OR: [
                    { username: { equals: identifier, mode: 'insensitive' } },
                    { email: { equals: identifier, mode: 'insensitive' } },
                ],
            },
            select: {
                id: true,
                name: true,
                username: true,
                email: true,
                phone: true,
                whatsappNumber: true,
                password: true,
                role: true,
                departmentId: true,
                organizationId: true,
                designation: true,
                isActive: true,
                mustChangePassword: true,
                tokenVersion: true,
            },
        });
        if (user && (await bcrypt_1.default.compare(password, user.password))) {
            if (!user.isActive) {
                return res.status(401).json({ message: 'Your account is inactive. Please contact admin.' });
            }
            (0, cache_1.setCachedAuthUser)(user.id, {
                id: user.id,
                name: user.name,
                email: user.email,
                role: user.role,
                designation: user.designation,
                departmentId: user.departmentId,
                organizationId: user.organizationId,
                isActive: user.isActive,
                mustChangePassword: user.mustChangePassword,
                tokenVersion: user.tokenVersion ?? 0,
            });
            (0, activityLogUtils_1.createActivityLog)({
                userId: user.id,
                action: 'LOGIN',
                entityType: 'User',
                entityId: user.id,
                description: `${user.name} logged in`,
            }).catch(err => console.error('Failed to create activity log:', err));
            const token = generateToken(user.id, user.tokenVersion ?? 0);
            const isProduction = process.env.NODE_ENV === 'production';
            res.cookie('token', token, {
                httpOnly: true,
                secure: isProduction,
                sameSite: isProduction ? 'none' : 'lax',
                maxAge: 30 * 24 * 60 * 60 * 1000 // 30 days
            });
            res.json({
                id: user.id,
                name: user.name,
                username: user.username,
                email: user.email,
                phone: user.phone,
                whatsappNumber: user.whatsappNumber,
                role: user.role,
                departmentId: user.departmentId,
                designation: user.designation,
                status: user.isActive ? 'Active' : 'Inactive',
                mustChangePassword: user.mustChangePassword,
                token: token,
            });
        }
        else {
            res.status(401).json({ message: 'Invalid username or password' });
        }
    }
    catch (error) {
        console.error('[AUTH_LOGIN_ERROR]', {
            message: error?.message,
            code: error?.code,
            stack: error?.stack,
        });
        res.status(500).json({
            message: 'Server error',
            error: process.env.NODE_ENV === 'production' ? undefined : error?.message
        });
    }
};
exports.login = login;
// Setup initial admin if no users exist
const setup = async (req, res) => {
    try {
        const setupSecret = req.headers['x-setup-secret'];
        if (!setupSecret || setupSecret !== process.env.SETUP_SECRET) {
            return res.status(401).json({ message: 'Unauthorized setup request' });
        }
        const superAdminCount = await prismaClient_1.default.user.count({ where: { role: 'SuperAdmin' } });
        if (superAdminCount > 0) {
            return res.status(400).json({ message: 'SuperAdmin already exists' });
        }
        const { name, email, password } = req.body;
        const salt = await bcrypt_1.default.genSalt(10);
        const hashedPassword = await bcrypt_1.default.hash(password, salt);
        const organization = await prismaClient_1.default.organization.upsert({
            where: { name: 'Initial Organization' },
            update: {},
            create: { name: 'Initial Organization' }
        });
        const user = await prismaClient_1.default.user.create({
            data: {
                name,
                email,
                password: hashedPassword,
                role: 'SuperAdmin',
                organizationId: organization.id,
            },
        });
        const token = generateToken(user.id, user.tokenVersion ?? 0);
        const isProduction = process.env.NODE_ENV === 'production';
        res.cookie('token', token, {
            httpOnly: true,
            secure: isProduction,
            sameSite: isProduction ? 'none' : 'lax',
            maxAge: 30 * 24 * 60 * 60 * 1000 // 30 days
        });
        res.status(201).json({
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role,
            token: token,
        });
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server error' });
    }
};
exports.setup = setup;
const changePassword = async (req, res) => {
    try {
        const parsed = changePasswordSchema.safeParse(req.body);
        if (!parsed.success) {
            return res.status(400).json({ message: parsed.error.issues[0]?.message || 'Invalid input' });
        }
        const { oldPassword, newPassword, email, whatsappNumber } = parsed.data;
        const userId = req.user?.id;
        if (!userId) {
            return res.status(401).json({ message: 'Not authenticated' });
        }
        const user = await prismaClient_1.default.user.findUnique({ where: { id: userId } });
        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }
        const isMatch = await bcrypt_1.default.compare(oldPassword, user.password);
        if (!isMatch) {
            return res.status(400).json({ message: 'Incorrect old password' });
        }
        const submittedEmail = typeof email === 'string' && email.trim() ? email.trim().toLowerCase() : null;
        const finalEmail = submittedEmail ?? user.email ?? null;
        const submittedWa = typeof whatsappNumber === 'string' && whatsappNumber.trim() ? whatsappNumber.trim() : null;
        const normalizedWa = submittedWa ? (0, contactUtils_1.normalizeWhatsAppNumber)(submittedWa) : null;
        const isAdminOrSuper = ['SuperAdmin', 'Admin', 'OperationsManager'].includes(user.role);
        if (user.mustChangePassword === true && !isAdminOrSuper) {
            if (!finalEmail || !(0, contactUtils_1.isValidEmailAddress)(finalEmail)) {
                return res.status(400).json({ message: 'Please enter a valid working Gmail / email address.' });
            }
            if (!normalizedWa || !(0, contactUtils_1.isValidWhatsAppNumber)(normalizedWa)) {
                return res.status(400).json({ message: 'Please enter a valid 10-15 digit WhatsApp number (with or without 91).' });
            }
        }
        else {
            if (submittedEmail && !(0, contactUtils_1.isValidEmailAddress)(submittedEmail)) {
                return res.status(400).json({ message: 'Please enter a valid email address.' });
            }
            if (submittedWa && (!normalizedWa || !(0, contactUtils_1.isValidWhatsAppNumber)(normalizedWa))) {
                return res.status(400).json({ message: 'Please enter a valid 10-15 digit WhatsApp number.' });
            }
        }
        if (submittedEmail) {
            const emailTaken = await prismaClient_1.default.user.findFirst({
                where: { email: { equals: submittedEmail, mode: 'insensitive' }, id: { not: userId } },
                select: { id: true },
            });
            if (emailTaken) {
                return res.status(400).json({ message: 'This email is already associated with another account.' });
            }
        }
        const salt = await bcrypt_1.default.genSalt(10);
        const hashedPassword = await bcrypt_1.default.hash(newPassword, salt);
        const updatedUser = await prismaClient_1.default.user.update({
            where: { id: userId },
            data: {
                password: hashedPassword,
                mustChangePassword: false,
                tokenVersion: { increment: 1 },
                ...(submittedEmail ? { email: submittedEmail } : {}),
                ...(normalizedWa ? { whatsappNumber: normalizedWa, phone: user.phone || normalizedWa } : {}),
            },
            select: {
                id: true,
                name: true,
                username: true,
                email: true,
                phone: true,
                whatsappNumber: true,
                role: true,
                designation: true,
                departmentId: true,
                organizationId: true,
                isActive: true,
                mustChangePassword: true,
                tokenVersion: true,
            },
        });
        (0, cache_1.invalidateAuthUserCache)(userId);
        (0, cache_1.invalidateDashboardCache)(updatedUser.organizationId);
        (0, cache_1.setCachedAuthUser)(updatedUser.id, {
            id: updatedUser.id,
            name: updatedUser.name,
            email: updatedUser.email,
            role: updatedUser.role,
            designation: updatedUser.designation,
            departmentId: updatedUser.departmentId,
            organizationId: updatedUser.organizationId,
            isActive: updatedUser.isActive,
            mustChangePassword: updatedUser.mustChangePassword,
            tokenVersion: updatedUser.tokenVersion ?? 0,
        });
        await (0, activityLogUtils_1.createActivityLog)({
            userId,
            action: 'PASSWORD_CHANGED',
            entityType: 'User',
            entityId: userId,
            description: 'User changed password',
            req
        });
        const token = generateToken(updatedUser.id, updatedUser.tokenVersion ?? 0);
        const isProduction = process.env.NODE_ENV === 'production';
        res.cookie('token', token, {
            httpOnly: true,
            secure: isProduction,
            sameSite: isProduction ? 'none' : 'lax',
            maxAge: 30 * 24 * 60 * 60 * 1000,
        });
        res.json({
            message: 'Password changed successfully',
            token,
            mustChangePassword: false,
            role: updatedUser.role,
            email: updatedUser.email,
            phone: updatedUser.phone,
            whatsappNumber: updatedUser.whatsappNumber,
        });
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server error' });
    }
};
exports.changePassword = changePassword;
const requestPasswordReset = async (req, res) => {
    try {
        const parsed = emailSchema.safeParse(req.body);
        if (!parsed.success) {
            return res.status(400).json({ message: parsed.error.issues[0]?.message || 'Invalid email' });
        }
        const identifier = (parsed.data.email || parsed.data.username || '').trim();
        const user = identifier.includes('@')
            ? await prismaClient_1.default.user.findUnique({ where: { email: identifier } })
            : await prismaClient_1.default.user.findFirst({ where: { username: { equals: identifier, mode: 'insensitive' } } });
        if (!user) {
            return res.json({ message: 'If an account with that username or email exists, a password reset request has been sent to the administrator.' });
        }
        if (user.canResetPassword) {
            return res.json({ alreadyGranted: true, message: 'You already have permission to reset your password. Please set your new password.' });
        }
        await prismaClient_1.default.user.update({
            where: { id: user.id },
            data: { resetPasswordRequested: true }
        });
        const admins = await prismaClient_1.default.user.findMany({
            where: { role: 'SuperAdmin', isActive: true }
        });
        for (const admin of admins) {
            await (0, notificationUtils_1.createNotification)({
                userId: admin.id,
                title: 'Password Reset Request',
                message: `${user.name} (${user.email}) requested a password reset.`,
                type: 'system_alert',
                entityType: 'User',
                entityId: user.id
            });
        }
        res.json({ message: 'Password reset request sent to admin.' });
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server error' });
    }
};
exports.requestPasswordReset = requestPasswordReset;
const executePasswordReset = async (req, res) => {
    try {
        const parsed = executeResetSchema.safeParse(req.body);
        if (!parsed.success) {
            return res.status(400).json({ message: parsed.error.issues[0]?.message || 'Invalid input' });
        }
        const { resetCode, newPassword } = parsed.data;
        const identifier = (parsed.data.email || parsed.data.username || '').trim();
        const user = identifier.includes('@')
            ? await prismaClient_1.default.user.findUnique({ where: { email: identifier } })
            : await prismaClient_1.default.user.findFirst({ where: { username: { equals: identifier, mode: 'insensitive' } } });
        if (!user || !user.canResetPassword || !user.resetTokenHash || !user.resetTokenExpiresAt) {
            return res.status(403).json({ message: 'Invalid or unapproved password reset request.' });
        }
        if (user.resetTokenExpiresAt.getTime() < Date.now()) {
            return res.status(403).json({ message: 'Password reset code has expired. Please request a new one.' });
        }
        const providedHash = Buffer.from(hashResetCode(resetCode), 'hex');
        const storedHash = Buffer.from(user.resetTokenHash, 'hex');
        if (providedHash.length !== storedHash.length || !crypto_1.default.timingSafeEqual(providedHash, storedHash)) {
            return res.status(403).json({ message: 'Invalid password reset code.' });
        }
        const hashedPassword = await bcrypt_1.default.hash(newPassword, 10);
        await prismaClient_1.default.user.update({
            where: { id: user.id },
            data: {
                password: hashedPassword,
                canResetPassword: false,
                resetPasswordRequested: false,
                resetTokenHash: null,
                resetTokenExpiresAt: null,
                mustChangePassword: false,
                tokenVersion: { increment: 1 }
            }
        });
        (0, cache_1.invalidateAuthUserCache)(user.id);
        await (0, activityLogUtils_1.createActivityLog)({
            userId: user.id,
            action: 'PASSWORD_RESET',
            entityType: 'User',
            entityId: user.id,
            description: 'User completed admin-approved password reset',
            req
        });
        res.json({ message: 'Password updated successfully.' });
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server error' });
    }
};
exports.executePasswordReset = executePasswordReset;
const googleAuth = async (req, res) => {
    try {
        const parsed = googleAuthSchema.safeParse(req.body);
        if (!parsed.success) {
            return res.status(400).json({ message: parsed.error.issues[0]?.message || 'Invalid Google token' });
        }
        const { idToken } = parsed.data;
        const verifyRes = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`);
        if (!verifyRes.ok) {
            return res.status(401).json({ message: 'Invalid Google ID token' });
        }
        const payload = await verifyRes.json();
        const expectedClientId = process.env.GOOGLE_CLIENT_ID;
        if (expectedClientId && payload.aud !== expectedClientId) {
            return res.status(401).json({ message: 'Google token audience mismatch' });
        }
        if (payload.email_verified !== 'true' && payload.email_verified !== true) {
            return res.status(401).json({ message: 'Google email is not verified' });
        }
        const user = await prismaClient_1.default.user.findUnique({ where: { email: payload.email } });
        if (!user) {
            return res.status(401).json({ message: 'No BizTask account found for this Google email' });
        }
        if (!user.isActive) {
            return res.status(401).json({ message: 'Your account is inactive. Please contact admin.' });
        }
        if (!user.googleId || (!user.avatarUrl && payload.picture)) {
            await prismaClient_1.default.user.update({
                where: { id: user.id },
                data: {
                    googleId: user.googleId || payload.sub,
                    avatarUrl: user.avatarUrl || payload.picture || null,
                },
            });
        }
        (0, activityLogUtils_1.createActivityLog)({
            userId: user.id,
            action: 'LOGIN_GOOGLE',
            entityType: 'User',
            entityId: user.id,
            description: `${user.name} logged in`,
        }).catch(err => console.error('Failed to create activity log:', err));
        const token = generateToken(user.id, user.tokenVersion ?? 0);
        const isProduction = process.env.NODE_ENV === 'production';
        res.cookie('token', token, {
            httpOnly: true,
            secure: isProduction,
            sameSite: isProduction ? 'none' : 'lax',
            maxAge: 30 * 24 * 60 * 60 * 1000,
        });
        res.json({
            id: user.id,
            name: user.name,
            username: user.username,
            email: user.email,
            role: user.role,
            departmentId: user.departmentId,
            designation: user.designation,
            status: user.isActive ? 'Active' : 'Inactive',
            mustChangePassword: user.mustChangePassword,
            token,
        });
    }
    catch (error) {
        console.error('Google Auth Error:', error);
        res.status(500).json({ message: 'Server error' });
    }
};
exports.googleAuth = googleAuth;
const updateMyProfile = async (req, res) => {
    try {
        const parsed = updateProfileSchema.safeParse(req.body);
        if (!parsed.success) {
            return res.status(400).json({ message: parsed.error.issues[0]?.message || 'Invalid profile input' });
        }
        const userId = req.user?.id;
        if (!userId) {
            return res.status(401).json({ message: 'Not authenticated' });
        }
        const cleanEmail = parsed.data.email.trim().toLowerCase();
        if (!(0, contactUtils_1.isValidEmailAddress)(cleanEmail)) {
            return res.status(400).json({ message: 'Please enter a valid working Gmail / email address.' });
        }
        const normalizedWa = (0, contactUtils_1.normalizeWhatsAppNumber)(parsed.data.whatsappNumber);
        if (!normalizedWa || !(0, contactUtils_1.isValidWhatsAppNumber)(normalizedWa)) {
            return res.status(400).json({ message: 'Please enter a valid 10-15 digit WhatsApp number.' });
        }
        const normalizedPhone = parsed.data.phone?.trim()
            ? (0, contactUtils_1.normalizeWhatsAppNumber)(parsed.data.phone) || normalizedWa
            : normalizedWa;
        const emailTaken = await prismaClient_1.default.user.findFirst({
            where: { email: { equals: cleanEmail, mode: 'insensitive' }, id: { not: userId } },
            select: { id: true },
        });
        if (emailTaken) {
            return res.status(400).json({ message: 'This email is already in use by another user.' });
        }
        const updatedUser = await prismaClient_1.default.user.update({
            where: { id: userId },
            data: {
                email: cleanEmail,
                whatsappNumber: normalizedWa,
                phone: normalizedPhone,
            },
            select: {
                id: true,
                name: true,
                username: true,
                email: true,
                phone: true,
                whatsappNumber: true,
                role: true,
                designation: true,
                departmentId: true,
                organizationId: true,
                isActive: true,
                mustChangePassword: true,
                tokenVersion: true,
            },
        });
        (0, cache_1.invalidateAuthUserCache)(userId);
        (0, cache_1.invalidateDashboardCache)(updatedUser.organizationId);
        (0, cache_1.setCachedAuthUser)(updatedUser.id, {
            id: updatedUser.id,
            name: updatedUser.name,
            email: updatedUser.email,
            role: updatedUser.role,
            designation: updatedUser.designation,
            departmentId: updatedUser.departmentId,
            organizationId: updatedUser.organizationId,
            isActive: updatedUser.isActive,
            mustChangePassword: updatedUser.mustChangePassword,
            tokenVersion: updatedUser.tokenVersion ?? 0,
        });
        res.json({
            id: updatedUser.id,
            name: updatedUser.name,
            username: updatedUser.username,
            email: updatedUser.email,
            phone: updatedUser.phone,
            whatsappNumber: updatedUser.whatsappNumber,
            role: updatedUser.role,
            designation: updatedUser.designation,
        });
    }
    catch (error) {
        console.error('Update My Profile Error:', error);
        res.status(500).json({ message: 'Failed to update contact details' });
    }
};
exports.updateMyProfile = updateMyProfile;
const getMe = async (req, res) => {
    try {
        const user = await prismaClient_1.default.user.findUnique({
            where: { id: req.user.id },
            select: {
                id: true,
                name: true,
                username: true,
                email: true,
                role: true,
                departmentId: true,
                designation: true,
                phone: true,
                whatsappNumber: true,
                avatarUrl: true,
                isActive: true,
                mustChangePassword: true,
                department: { select: { id: true, name: true } },
                teamMemberships: {
                    include: { team: { select: { id: true, name: true, departmentId: true } } },
                },
                clientMemberships: {
                    where: { isRevoked: false },
                    include: { client: { select: { id: true, name: true, companyName: true } } },
                },
            },
        });
        if (!user)
            return res.status(404).json({ message: 'User not found' });
        res.json(user);
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server error' });
    }
};
exports.getMe = getMe;
const logoutAll = async (req, res) => {
    try {
        await prismaClient_1.default.user.update({
            where: { id: req.user.id },
            data: { tokenVersion: { increment: 1 } },
        });
        (0, cache_1.invalidateAuthUserCache)(req.user.id);
        res.clearCookie('token', {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'strict',
        });
        res.json({ message: 'All sessions have been invalidated' });
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server error' });
    }
};
exports.logoutAll = logoutAll;
const logout = (req, res) => {
    res.clearCookie('token', {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict',
    });
    res.json({ message: 'Logged out successfully' });
};
exports.logout = logout;
