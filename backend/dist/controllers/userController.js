"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.grantPasswordReset = exports.deleteUser = exports.activateUser = exports.deactivateUser = exports.updateUser = exports.createUser = exports.getUserById = exports.getUsers = exports.getAssignableUsers = exports.deleteDepartment = exports.updateDepartment = exports.createDepartment = exports.getDepartments = void 0;
const crypto_1 = __importDefault(require("crypto"));
const bcrypt_1 = __importDefault(require("bcrypt"));
const activityLogUtils_1 = require("../utils/activityLogUtils");
const notificationUtils_1 = require("../utils/notificationUtils");
const rbac_1 = require("../utils/rbac");
const cache_1 = require("../utils/cache");
const contactUtils_1 = require("../utils/contactUtils");
const prismaClient_1 = __importDefault(require("../prismaClient"));
// @desc    Get all users
// @route   GET /api/users
// @access  Private/SuperAdmin, Manager
const getDepartments = async (req, res) => {
    try {
        const departments = await prismaClient_1.default.department.findMany({
            where: { organizationId: req.user.organizationId }
        });
        res.json(departments);
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server error' });
    }
};
exports.getDepartments = getDepartments;
const createDepartment = async (req, res) => {
    try {
        const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
        if (name.length < 2)
            return res.status(400).json({ message: 'Department name is required' });
        const existing = await prismaClient_1.default.department.findFirst({
            where: { name, organizationId: req.user.organizationId }
        });
        if (existing)
            return res.status(409).json({ message: 'Department already exists' });
        const department = await prismaClient_1.default.department.create({
            data: { name, organizationId: req.user.organizationId }
        });
        await (0, activityLogUtils_1.createActivityLog)({
            userId: req.user.id,
            action: 'DEPARTMENT_CREATED',
            entityType: 'Department',
            entityId: department.id,
            description: `Created department: ${department.name}`,
            req
        });
        res.status(201).json(department);
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server error' });
    }
};
exports.createDepartment = createDepartment;
const updateDepartment = async (req, res) => {
    try {
        const id = Number(req.params.id);
        const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
        if (!Number.isInteger(id) || name.length < 2)
            return res.status(400).json({ message: 'Valid department ID and name are required' });
        const existing = await prismaClient_1.default.department.findFirst({
            where: { id, organizationId: req.user.organizationId }
        });
        if (!existing)
            return res.status(404).json({ message: 'Department not found' });
        const duplicate = await prismaClient_1.default.department.findFirst({
            where: { name, organizationId: req.user.organizationId }
        });
        if (duplicate && duplicate.id !== id)
            return res.status(409).json({ message: 'Department name already exists' });
        const department = await prismaClient_1.default.department.update({
            where: { id, organizationId: req.user.organizationId },
            data: { name }
        });
        await (0, activityLogUtils_1.createActivityLog)({
            userId: req.user.id,
            action: 'DEPARTMENT_UPDATED',
            entityType: 'Department',
            entityId: id,
            description: `Updated department: ${department.name}`,
            req
        });
        res.json(department);
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server error' });
    }
};
exports.updateDepartment = updateDepartment;
const deleteDepartment = async (req, res) => {
    try {
        const id = Number(req.params.id);
        const department = await prismaClient_1.default.department.findFirst({
            where: { id, organizationId: req.user.organizationId },
            select: { id: true }
        });
        if (!department)
            return res.status(404).json({ message: 'Department not found' });
        const [userCount, teamCount, taskCount, projectCount] = await Promise.all([
            prismaClient_1.default.user.count({ where: { departmentId: id } }),
            prismaClient_1.default.team.count({ where: { departmentId: id } }),
            prismaClient_1.default.task.count({ where: { departmentId: id, isDeleted: false } }),
            prismaClient_1.default.project.count({ where: { departmentId: id } })
        ]);
        if (userCount || teamCount || taskCount || projectCount) {
            return res.status(409).json({ message: 'Department has linked users, teams, tasks or projects and cannot be deleted' });
        }
        await prismaClient_1.default.department.delete({ where: { id, organizationId: req.user.organizationId } });
        await (0, activityLogUtils_1.createActivityLog)({
            userId: req.user.id,
            action: 'DEPARTMENT_DELETED',
            entityType: 'Department',
            entityId: id,
            description: `Deleted department ID ${id}`,
            req
        });
        res.json({ message: 'Department deleted successfully' });
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server error' });
    }
};
exports.deleteDepartment = deleteDepartment;
const getAssignableUsers = async (req, res) => {
    try {
        const employeeOnly = (0, rbac_1.isEmployeeLevelRole)(req.user.role);
        const users = await prismaClient_1.default.user.findMany({
            where: {
                organizationId: req.user.organizationId,
                isActive: true,
                role: employeeOnly
                    ? { in: ['Employee', 'DevEmployee', 'MediaEmployee', 'SocialMediaManager'] }
                    : { notIn: ['SuperAdmin', 'ClientUser', 'Viewer'] }
            },
            select: {
                id: true,
                name: true,
                role: true,
                departmentId: true,
                department: { select: { id: true, name: true } },
                designation: true,
                isActive: true,
            },
            orderBy: { name: 'asc' }
        });
        res.status(200).json(users);
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server error' });
    }
};
exports.getAssignableUsers = getAssignableUsers;
// @desc    Get all users
const getUsers = async (req, res) => {
    try {
        const isAdminOrManager = (0, rbac_1.roleMatches)(req.user?.role || '', ['SuperAdmin', 'Admin', 'OperationsManager']);
        const canViewContactInfo = isAdminOrManager || req.user?.role === 'TeamLead';
        const whereClause = {
            role: { not: 'SuperAdmin' },
            organizationId: req.user.organizationId
        };
        if (req.user?.role === 'Employee' || req.user?.role === 'DevEmployee' || req.user?.role === 'MediaEmployee' || req.user?.role === 'SocialMediaManager') {
            whereClause.id = req.user.id;
        }
        else if (req.user?.role === 'TeamLead') {
            whereClause.teamMemberships = {
                some: {
                    team: {
                        isActive: true,
                        OR: [
                            { leadId: req.user.id },
                            { members: { some: { userId: req.user.id } } },
                        ],
                    }
                }
            };
        }
        else if (req.user?.role === 'ProjectManager') {
            whereClause.projectMemberships = {
                some: {
                    project: {
                        memberships: { some: { userId: req.user.id, role: 'Manager' } }
                    }
                }
            };
        }
        const users = await prismaClient_1.default.user.findMany({
            where: whereClause,
            select: {
                id: true,
                name: true,
                username: canViewContactInfo,
                email: canViewContactInfo,
                phone: canViewContactInfo,
                whatsappNumber: canViewContactInfo,
                role: true,
                departmentId: true,
                department: { select: { id: true, name: true } },
                designation: true,
                isActive: true,
                mustChangePassword: isAdminOrManager,
                createdAt: isAdminOrManager,
                resetPasswordRequested: isAdminOrManager,
                canResetPassword: isAdminOrManager,
            },
        });
        res.status(200).json(users);
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server error' });
    }
};
exports.getUsers = getUsers;
// @desc    Get user by ID
// @route   GET /api/users/:id
// @access  Private/SuperAdmin, Manager (or self)
const getUserById = async (req, res) => {
    try {
        const user = await prismaClient_1.default.user.findFirst({
            where: { id: Number(req.params.id) },
            select: {
                id: true,
                name: true,
                username: true,
                email: true,
                phone: true,
                whatsappNumber: true,
                role: true,
                organizationId: true,
                departmentId: true,
                department: { select: { id: true, name: true } },
                designation: true,
                isActive: true,
                createdAt: true,
                mustChangePassword: true,
                resetPasswordRequested: true,
                canResetPassword: true,
            },
        });
        if (user) {
            if (user.organizationId !== req.user.organizationId) {
                return res.status(404).json({ message: 'User not found' });
            }
            // Employees can only view their own profile
            let canView = (0, rbac_1.roleMatches)(req.user?.role || '', ['SuperAdmin', 'Admin', 'OperationsManager']) ||
                req.user?.id === user.id;
            if (!canView && req.user?.role === 'TeamLead') {
                const membership = await prismaClient_1.default.teamMembership.findFirst({
                    where: {
                        userId: user.id,
                        team: { isActive: true, leadId: req.user.id }
                    },
                    select: { id: true }
                });
                canView = Boolean(membership);
            }
            if (!canView && req.user?.role === 'ProjectManager') {
                const membership = await prismaClient_1.default.projectMembership.findFirst({
                    where: {
                        userId: user.id,
                        project: {
                            memberships: { some: { userId: req.user.id, role: 'Manager' } }
                        }
                    },
                    select: { id: true }
                });
                canView = Boolean(membership);
            }
            if (!canView) {
                return res.status(403).json({ message: 'Forbidden' });
            }
            const { organizationId: _organizationId, ...userProfile } = user;
            res.json(userProfile);
        }
        else {
            res.status(404).json({ message: 'User not found' });
        }
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server error' });
    }
};
exports.getUserById = getUserById;
// @desc    Create a user
// @route   POST /api/users
// @access  Private/SuperAdmin, Manager
const createUser = async (req, res) => {
    try {
        const { name, username: rawUsername, email, phone, whatsappNumber, password, role, departmentId, designation } = req.body;
        const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
        const cleanName = typeof name === 'string' ? name.trim() : '';
        const normalizedWa = (0, contactUtils_1.normalizeWhatsAppNumber)(whatsappNumber || phone);
        const normalizedPhone = (0, contactUtils_1.normalizeWhatsAppNumber)(phone) || normalizedWa;
        const toSlug = (val) => val
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9._-]+/g, '.')
            .replace(/^\.+|\.+$/g, '');
        let username = typeof rawUsername === 'string' && rawUsername.trim() ? toSlug(rawUsername) : '';
        if (rawUsername !== undefined && rawUsername !== '' && username.length < 3) {
            return res.status(400).json({ message: 'Username must be at least 3 characters (letters, numbers, ., _, -)' });
        }
        if (!username) {
            const base = toSlug(cleanName || (cleanEmail ? cleanEmail.split('@')[0] : '') || 'user') || 'user';
            username = base;
            let suffix = 2;
            while (await prismaClient_1.default.user.findFirst({ where: { username: { equals: username, mode: 'insensitive' } }, select: { id: true } })) {
                username = `${base}${suffix}`;
                suffix++;
            }
        }
        else {
            const usernameExists = await prismaClient_1.default.user.findFirst({
                where: { username: { equals: username, mode: 'insensitive' } },
                select: { id: true },
            });
            if (usernameExists) {
                return res.status(400).json({ message: 'Username is already taken' });
            }
        }
        if (cleanEmail) {
            const userExists = await prismaClient_1.default.user.findFirst({
                where: { email: { equals: cleanEmail, mode: 'insensitive' } },
                select: { id: true },
            });
            if (userExists) {
                return res.status(400).json({ message: 'A user with this email already exists' });
            }
        }
        if (!(0, rbac_1.canGrantRole)(req.user.role, role)) {
            return res.status(403).json({ message: `Role '${req.user.role}' is not permitted to create '${role}' accounts` });
        }
        const salt = await bcrypt_1.default.genSalt(10);
        const hashedPassword = await bcrypt_1.default.hash(password, salt);
        let assignedDepartmentId = departmentId ? Number(departmentId) : null;
        if (!assignedDepartmentId) {
            const deptName = role === 'DevEmployee' ? 'Development' : (role === 'MediaEmployee' || role === 'SocialMediaManager') ? 'Media' : null;
            if (deptName) {
                const dept = await prismaClient_1.default.department.findFirst({
                    where: { name: deptName, organizationId: req.user.organizationId }
                });
                assignedDepartmentId = dept?.id ?? null;
            }
        }
        if (assignedDepartmentId) {
            const department = await prismaClient_1.default.department.findFirst({
                where: { id: assignedDepartmentId, organizationId: req.user.organizationId },
                select: { id: true }
            });
            if (!department)
                return res.status(400).json({ message: 'Department must belong to your organization' });
        }
        const user = await prismaClient_1.default.user.create({
            data: {
                name: cleanName || name,
                username,
                email: cleanEmail || null,
                phone: normalizedPhone,
                whatsappNumber: normalizedWa,
                password: hashedPassword,
                role,
                organizationId: req.user.organizationId,
                departmentId: assignedDepartmentId,
                designation,
                mustChangePassword: true,
                isActive: true,
            },
        });
        (0, cache_1.invalidateDashboardCache)(req.user.organizationId);
        const notifPromise = (0, notificationUtils_1.createNotification)({
            userId: user.id,
            title: 'Account Created',
            message: 'Your BizLeap account has been created.',
            type: 'employee_created',
            entityType: 'User',
            entityId: user.id
        });
        if (process.env.NODE_ENV === 'test') {
            await notifPromise;
        }
        else {
            void notifPromise;
        }
        res.status(201).json({
            id: user.id,
            name: user.name,
            username: user.username,
            email: user.email,
            phone: user.phone,
            whatsappNumber: user.whatsappNumber,
            role: user.role,
            designation: user.designation,
            isActive: user.isActive,
        });
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server error' });
    }
};
exports.createUser = createUser;
// @desc    Update a user
// @route   PUT /api/users/:id
// @access  Private/SuperAdmin, Manager
const updateUser = async (req, res) => {
    try {
        const targetId = Number(req.params.id);
        if (isNaN(targetId)) {
            return res.status(400).json({ message: 'Invalid user ID' });
        }
        const user = await prismaClient_1.default.user.findFirst({
            where: { id: targetId, organizationId: req.user.organizationId }
        });
        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }
        if (user.role === 'SuperAdmin' && req.user?.role !== 'SuperAdmin') {
            return res.status(403).json({ message: 'Only SuperAdmin can modify SuperAdmin accounts' });
        }
        const { name, username: rawUsername, email, phone, whatsappNumber, role, departmentId, designation, isActive } = req.body;
        let nextEmail = user.email;
        if (typeof email === 'string') {
            const candidateEmail = email.trim().toLowerCase();
            if (candidateEmail && candidateEmail !== (user.email || '').toLowerCase()) {
                const duplicateEmail = await prismaClient_1.default.user.findFirst({
                    where: { email: { equals: candidateEmail, mode: 'insensitive' }, id: { not: targetId } },
                    select: { id: true },
                });
                if (duplicateEmail) {
                    return res.status(400).json({ message: 'A user with this email already exists' });
                }
            }
            nextEmail = candidateEmail || null;
        }
        const nextWa = whatsappNumber !== undefined ? (0, contactUtils_1.normalizeWhatsAppNumber)(whatsappNumber) : user.whatsappNumber;
        const nextPhone = phone !== undefined ? ((0, contactUtils_1.normalizeWhatsAppNumber)(phone) || nextWa) : (user.phone || nextWa);
        let nextUsername = user.username;
        if (typeof rawUsername === 'string' && rawUsername.trim()) {
            const candidate = rawUsername.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '.').replace(/^\.+|\.+$/g, '');
            if (candidate.length < 3) {
                return res.status(400).json({ message: 'Username must be at least 3 characters' });
            }
            if (candidate !== (user.username || '').toLowerCase()) {
                const duplicate = await prismaClient_1.default.user.findFirst({
                    where: { username: { equals: candidate, mode: 'insensitive' }, id: { not: targetId } },
                    select: { id: true },
                });
                if (duplicate) {
                    return res.status(400).json({ message: 'Username is already taken' });
                }
            }
            nextUsername = candidate;
        }
        if (role !== undefined && role !== user.role) {
            if (!(0, rbac_1.canGrantRole)(req.user.role, role)) {
                return res.status(403).json({ message: 'You are not permitted to assign this role' });
            }
            if (req.user?.id === targetId) {
                return res.status(400).json({ message: 'You cannot change your own role' });
            }
        }
        if (isActive !== undefined && isActive !== user.isActive &&
            !(0, rbac_1.roleMatches)(req.user?.role || '', ['SuperAdmin', 'Admin'])) {
            return res.status(403).json({ message: 'Only organization admins can activate or deactivate accounts' });
        }
        let assignedDepartmentId = departmentId !== undefined ? (departmentId ? Number(departmentId) : null) : user.departmentId;
        // Auto-update department if role changed and no department explicitly passed
        if (departmentId === undefined && role && role !== user.role) {
            const deptName = role === 'DevEmployee' ? 'Development' : (role === 'MediaEmployee' || role === 'SocialMediaManager') ? 'Media' : null;
            if (deptName) {
                const dept = await prismaClient_1.default.department.findFirst({
                    where: { name: deptName, organizationId: req.user.organizationId }
                });
                if (dept)
                    assignedDepartmentId = dept.id;
            }
        }
        if (assignedDepartmentId) {
            const department = await prismaClient_1.default.department.findFirst({
                where: { id: assignedDepartmentId, organizationId: req.user.organizationId },
                select: { id: true }
            });
            if (!department)
                return res.status(400).json({ message: 'Department must belong to your organization' });
        }
        const updatedUser = await prismaClient_1.default.user.update({
            where: { id: targetId, organizationId: req.user.organizationId },
            data: {
                name: name || user.name,
                username: nextUsername,
                email: nextEmail,
                whatsappNumber: nextWa,
                phone: nextPhone,
                role: role || user.role,
                departmentId: assignedDepartmentId,
                designation: designation !== undefined ? designation : user.designation,
                isActive: isActive !== undefined ? isActive : user.isActive,
            },
            select: {
                id: true,
                name: true,
                username: true,
                email: true,
                phone: true,
                whatsappNumber: true,
                role: true,
                departmentId: true,
                department: { select: { id: true, name: true } },
                designation: true,
                isActive: true,
            }
        });
        (0, cache_1.invalidateAuthUserCache)(updatedUser.id);
        (0, cache_1.invalidateDashboardCache)(req.user.organizationId);
        await (0, activityLogUtils_1.createActivityLog)({
            userId: req.user.id,
            action: 'EMPLOYEE_UPDATED',
            entityType: 'User',
            entityId: updatedUser.id,
            description: `Updated employee: ${updatedUser.name}`,
            req
        });
        res.json(updatedUser);
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server error' });
    }
};
exports.updateUser = updateUser;
// @desc    Deactivate a user
// @route   PATCH /api/users/:id/deactivate
// @access  Private/SuperAdmin
const deactivateUser = async (req, res) => {
    try {
        const userId = Number(req.params.id);
        if (req.user?.id === userId) {
            return res.status(400).json({ message: 'You cannot deactivate your own account' });
        }
        const userToDeactivate = await prismaClient_1.default.user.findFirst({
            where: { id: userId, organizationId: req.user.organizationId }
        });
        if (!userToDeactivate) {
            return res.status(404).json({ message: 'User not found' });
        }
        if (userToDeactivate.role === 'SuperAdmin' && req.user?.role !== 'SuperAdmin') {
            return res.status(403).json({ message: 'Only SuperAdmin can deactivate SuperAdmin accounts' });
        }
        if (userToDeactivate.role === 'SuperAdmin') {
            const superAdminCount = await prismaClient_1.default.user.count({ where: { role: 'SuperAdmin', isActive: true } });
            if (superAdminCount <= 1) {
                return res.status(400).json({ message: 'Cannot deactivate the last active SuperAdmin' });
            }
        }
        const updatedUser = await prismaClient_1.default.user.update({
            where: { id: userId, organizationId: req.user.organizationId },
            data: { isActive: false, tokenVersion: { increment: 1 } },
        });
        (0, cache_1.invalidateAuthUserCache)(updatedUser.id);
        (0, cache_1.invalidateDashboardCache)(req.user.organizationId);
        await (0, activityLogUtils_1.createActivityLog)({
            userId: req.user.id,
            action: 'EMPLOYEE_DEACTIVATED',
            entityType: 'User',
            entityId: updatedUser.id,
            description: `Deactivated employee ID ${updatedUser.id}`,
            req
        });
        await (0, notificationUtils_1.createNotification)({
            userId: updatedUser.id,
            title: 'Account Deactivated',
            message: 'Your BizLeap account has been deactivated.',
            type: 'employee_deactivated',
            entityType: 'User',
            entityId: updatedUser.id
        });
        res.json({ message: 'User deactivated successfully' });
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server error' });
    }
};
exports.deactivateUser = deactivateUser;
// @desc    Activate a user
// @route   PATCH /api/users/:id/activate
// @access  Private/SuperAdmin
const activateUser = async (req, res) => {
    try {
        const userId = Number(req.params.id);
        if (!Number.isInteger(userId))
            return res.status(400).json({ message: 'Invalid user ID' });
        const target = await prismaClient_1.default.user.findFirst({
            where: { id: userId, organizationId: req.user.organizationId }
        });
        if (!target)
            return res.status(404).json({ message: 'User not found' });
        if (target.role === 'SuperAdmin' && req.user?.role !== 'SuperAdmin') {
            return res.status(403).json({ message: 'Only SuperAdmin can activate SuperAdmin accounts' });
        }
        await prismaClient_1.default.user.update({
            where: { id: userId, organizationId: req.user.organizationId },
            data: { isActive: true },
        });
        (0, cache_1.invalidateAuthUserCache)(userId);
        (0, cache_1.invalidateDashboardCache)(req.user.organizationId);
        res.json({ message: 'User activated successfully' });
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server error' });
    }
};
exports.activateUser = activateUser;
// @desc    Delete a user
// @route   DELETE /api/users/:id
// @access  Private/SuperAdmin
const deleteUser = async (req, res) => {
    try {
        const userId = Number(req.params.id);
        if (req.user?.id === userId) {
            return res.status(400).json({ message: 'You cannot delete your own account' });
        }
        const userToDelete = await prismaClient_1.default.user.findFirst({
            where: { id: userId, organizationId: req.user.organizationId }
        });
        if (!userToDelete) {
            return res.status(404).json({ message: 'User not found' });
        }
        if (userToDelete.role === 'SuperAdmin') {
            if (req.user?.role !== 'SuperAdmin') {
                return res.status(403).json({ message: 'Only SuperAdmin can delete SuperAdmin accounts' });
            }
            const superAdminCount = await prismaClient_1.default.user.count({ where: { role: 'SuperAdmin', isActive: true } });
            if (superAdminCount <= 1) {
                return res.status(400).json({ message: 'Cannot delete the last active SuperAdmin' });
            }
        }
        // Manual cascade delete inside transaction for safety
        await prismaClient_1.default.$transaction(async (tx) => {
            await tx.taskSubmission.deleteMany({ where: { userId } });
            await tx.taskSubmission.deleteMany({ where: { reviewedById: userId } });
            await tx.comment.deleteMany({ where: { userId } });
            await tx.notification.deleteMany({ where: { userId } });
            await tx.activityLog.deleteMany({ where: { userId } });
            await tx.dailyReport.deleteMany({ where: { userId } });
            await tx.dailyReport.updateMany({ where: { reviewedById: userId }, data: { reviewedById: null } });
            await tx.teamMembership.deleteMany({ where: { userId } });
            await tx.clientMembership.deleteMany({ where: { userId } });
            await tx.team.updateMany({ where: { leadId: userId }, data: { leadId: null } });
            // Update tasks assigned TO this user to be Unassigned
            await tx.task.updateMany({
                where: { assignedToId: userId },
                data: { assignedToId: null, status: 'Pending' }
            });
            // Delete tasks assigned BY this user and their dependent comments/submissions
            const tasksAssignedBy = await tx.task.findMany({ where: { assignedById: userId }, select: { id: true } });
            const taskIds = tasksAssignedBy.map(t => t.id);
            if (taskIds.length > 0) {
                await tx.comment.deleteMany({ where: { taskId: { in: taskIds } } });
                await tx.taskSubmission.deleteMany({ where: { taskId: { in: taskIds } } });
                await tx.task.deleteMany({ where: { id: { in: taskIds } } });
            }
            await tx.user.delete({
                where: { id: userId }
            });
        });
        (0, cache_1.invalidateAuthUserCache)(userId);
        (0, cache_1.invalidateDashboardCache)(req.user.organizationId);
        await (0, activityLogUtils_1.createActivityLog)({
            userId: req.user.id,
            action: 'EMPLOYEE_REMOVED',
            entityType: 'User',
            entityId: userId,
            description: `Removed employee ID ${userId}`,
            req
        });
        res.json({ message: 'User deleted successfully' });
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server error' });
    }
};
exports.deleteUser = deleteUser;
const grantPasswordReset = async (req, res) => {
    try {
        const userId = Number(req.params.id);
        if (isNaN(userId))
            return res.status(400).json({ message: 'Invalid user ID' });
        const user = await prismaClient_1.default.user.findFirst({
            where: { id: userId, organizationId: req.user.organizationId }
        });
        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }
        if (user.role === 'SuperAdmin' && req.user?.role !== 'SuperAdmin') {
            return res.status(403).json({ message: 'Only SuperAdmin can reset SuperAdmin passwords' });
        }
        const resetCode = crypto_1.default.randomBytes(4).toString('hex').toUpperCase();
        const resetTokenHash = crypto_1.default.createHash('sha256').update(resetCode).digest('hex');
        const resetTokenExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
        await prismaClient_1.default.user.update({
            where: { id: userId },
            data: {
                canResetPassword: true,
                resetPasswordRequested: false,
                resetTokenHash,
                resetTokenExpiresAt
            }
        });
        await (0, activityLogUtils_1.createActivityLog)({
            userId: req.user.id,
            action: 'PASSWORD_RESET_GRANTED',
            entityType: 'User',
            entityId: userId,
            description: `Approved password reset for user ID ${userId}`,
            req
        });
        await (0, notificationUtils_1.createNotification)({
            userId,
            title: 'Password Reset Approved',
            message: 'Admin has approved your password reset request. Use the reset code provided by your admin.',
            type: 'system_alert',
            entityType: 'User',
            entityId: userId
        });
        res.json({
            message: 'Password reset granted successfully',
            resetCode,
            expiresAt: resetTokenExpiresAt
        });
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server error' });
    }
};
exports.grantPasswordReset = grantPasswordReset;
